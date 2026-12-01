// lib/scheduling/status-transitions.ts
//
// Pure, dependency-free (no "server-only", no DB import) so it can be
// imported from a "use client" component as well as from
// lib/scheduling/appointment-status.ts — same split as
// lib/scheduling/timezone.ts's extraction out of blocks.ts, and for the
// same reason: appointment-status.ts transitively pulls in a real
// Postgres pool via with-tenant-context.ts, which throws without
// DATABASE_RUNTIME_URL if ever imported into a client bundle.

// The statuses a caller may ever ask to transition an appointment INTO.
// "scheduled" is deliberately excluded — it's only ever the row's initial
// value (set by createAppointment/createAppointmentSeries), never a
// destination of a transition.
export type AppointmentTransitionTarget =
  | "checked_in"
  | "completed"
  | "canceled"
  | "late_canceled"
  | "no_show";

// Legal transition map, per BR-04 (references/ballroom_dash_spec_v0_3.md):
// "scheduled -> checked_in -> completed (check-in optional); alternative
// terminal outcomes canceled, late_canceled, no_show." Read literally:
//   - scheduled can reach any of the five outcomes below. canceled/
//     late_canceled/no_show are alternatives to living out the
//     scheduled -> checked_in -> completed pipeline.
//   - checked_in can reach completed (the pipeline's own next step), or
//     canceled/late_canceled — staff need a way to correct a checked-in
//     appointment that didn't actually happen (e.g. the lesson was called
//     off right after check-in). checked_in canNOT reach no_show: no-show
//     means the student never showed up, which directly contradicts
//     having already been checked in — definitionally impossible, not
//     merely discouraged.
//   - completed, canceled, late_canceled, and no_show are all terminal:
//     nothing may be transitioned out of them.
export const LEGAL_TRANSITIONS: Readonly<Record<string, readonly AppointmentTransitionTarget[]>> = {
  scheduled: ["checked_in", "completed", "canceled", "late_canceled", "no_show"],
  checked_in: ["completed", "canceled", "late_canceled"],
  completed: [],
  canceled: [],
  late_canceled: [],
  no_show: [],
};

export const TRANSITION_TARGET_LABELS: Readonly<Record<AppointmentTransitionTarget, string>> = {
  checked_in: "Check in",
  completed: "Complete",
  canceled: "Cancel",
  late_canceled: "Late cancel",
  no_show: "No-show",
};
