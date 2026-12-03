// app/api/v1/studios/[studioId]/appointments/[appointmentId]/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyApiSession } from "@/lib/dal";
import { PermissionDeniedError } from "@/lib/auth/authorization";
import {
  rescheduleAppointment,
  AppointmentNotFoundError,
  AppointmentNotReschedulableError,
} from "@/lib/scheduling/appointments";
import {
  InstructorConflictError,
  RoomConflictError,
  InstructorUnavailableError,
} from "@/lib/scheduling/conflicts";
import { rescheduleAppointmentSchema } from "@/lib/validation/scheduling";

// Time-only reschedule — instructor, room, and location are unchanged
// (see rescheduleAppointmentSchema). Permission check lives in
// rescheduleAppointment itself (same manage_self/manage_all split as
// createAppointment and transitionAppointmentStatus), applied against the
// TARGET appointment's own instructorUserId.
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ studioId: string; appointmentId: string }> }
) {
  const { studioId, appointmentId } = await params;
  if (!z.uuid().safeParse(studioId).success) {
    return NextResponse.json({ error: "Invalid studioId" }, { status: 400 });
  }
  if (!z.uuid().safeParse(appointmentId).success) {
    return NextResponse.json({ error: "Invalid appointmentId" }, { status: 400 });
  }
  const session = await verifyApiSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { userId } = session;
  const body = rescheduleAppointmentSchema.safeParse(await request.json());
  if (!body.success) {
    return NextResponse.json({ error: body.error.flatten() }, { status: 400 });
  }

  try {
    const appointment = await rescheduleAppointment(
      userId,
      studioId,
      appointmentId,
      body.data.startAt,
      body.data.endAt
    );
    return NextResponse.json(appointment);
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (err instanceof AppointmentNotFoundError) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (err instanceof AppointmentNotReschedulableError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (
      err instanceof InstructorConflictError ||
      err instanceof RoomConflictError ||
      err instanceof InstructorUnavailableError
    ) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
