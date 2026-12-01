// lib/scheduling/appointment-status.ts
import "server-only";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { withTenantContext } from "../db/with-tenant-context";
import { appointments } from "../db/schema";
import * as schema from "../db/schema";
import { requireAppointmentPermission } from "./appointments";
import { LEGAL_TRANSITIONS, type AppointmentTransitionTarget } from "./status-transitions";

type Db = NodePgDatabase<typeof schema>;

export type Appointment = typeof appointments.$inferSelect;

// Re-exported unchanged for existing callers — the type and the legal-
// transition map themselves now live in status-transitions.ts, a
// dependency-free module a "use client" component can import too. See
// that file's header comment for why.
export type { AppointmentTransitionTarget };

export class IllegalStatusTransitionError extends Error {
  constructor(appointmentId: string, fromStatus: string, toStatus: string) {
    super(`Appointment ${appointmentId} cannot transition from "${fromStatus}" to "${toStatus}"`);
    this.name = "IllegalStatusTransitionError";
  }
}

export class AppointmentNotFoundError extends Error {
  constructor(appointmentId: string, studioId: string) {
    super(`Appointment ${appointmentId} not found in studio ${studioId}`);
    this.name = "AppointmentNotFoundError";
  }
}

// Transitions one appointment occurrence's status. Every occurrence
// (whether booked one-off or materialized from a series by
// createAppointmentSeries) is its own independent row with its own
// `status` column — there is no series-level status to keep in sync — so
// this always updates exactly the one row named by `appointmentId`, scoped
// by both id and studioId, and never touches any other row. In particular,
// canceling one occurrence of a recurring series can never alter any
// sibling occurrence's status (see
// lib/scheduling/appointment-status.test.ts's series test, the Review
// Focus item this task owns).
//
// The permission check (same manage_all/manage_self split as
// createAppointment, reused via requireAppointmentPermission from
// lib/scheduling/appointments.ts) is against the TARGET appointment's own
// instructorUserId — which we don't know until we've read the row — so the
// read happens first, same as how createAppointment already knows its
// instructorUserId from its input before checking permission.
export async function transitionAppointmentStatus(
  userId: string,
  studioId: string,
  appointmentId: string,
  newStatus: AppointmentTransitionTarget,
  database?: Db
): Promise<Appointment> {
  const [appointment] = await withTenantContext(
    { userId, tenantId: studioId },
    (tx) =>
      tx
        .select()
        .from(appointments)
        .where(and(eq(appointments.id, appointmentId), eq(appointments.studioId, studioId)))
        .limit(1),
    database
  );

  if (!appointment) {
    throw new AppointmentNotFoundError(appointmentId, studioId);
  }

  await requireAppointmentPermission(userId, studioId, appointment.instructorUserId, database);

  const legalNextStatuses = LEGAL_TRANSITIONS[appointment.status] ?? [];
  if (!legalNextStatuses.includes(newStatus)) {
    throw new IllegalStatusTransitionError(appointmentId, appointment.status, newStatus);
  }

  // The WHERE clause re-asserts the status read above, as a cheap
  // optimistic-concurrency guard against a second transition racing in
  // between the read and this update: if the row's status already moved
  // on, this matches zero rows rather than silently overwriting whatever
  // the concurrent caller just set.
  const [updated] = await withTenantContext(
    { userId, tenantId: studioId },
    (tx) =>
      tx
        .update(appointments)
        .set({ status: newStatus })
        .where(
          and(
            eq(appointments.id, appointmentId),
            eq(appointments.studioId, studioId),
            eq(appointments.status, appointment.status)
          )
        )
        .returning(),
    database
  );

  if (!updated) {
    throw new IllegalStatusTransitionError(appointmentId, appointment.status, newStatus);
  }

  return updated;
}
