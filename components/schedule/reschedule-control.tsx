// components/schedule/reschedule-control.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { localDateTimeToUtc, getLocalDateTimeInTimezone } from "@/lib/scheduling/timezone";

// Same terminal set as lib/scheduling/appointments.ts's
// TERMINAL_APPOINTMENT_STATUSES — duplicated rather than imported for the
// same reason that module doesn't import AppointmentNotFoundError back
// from appointment-status.ts: no shared dependency-free module for it,
// and it's small enough that duplication is cheaper than inventing one.
const TERMINAL_STATUSES = ["completed", "canceled", "late_canceled", "no_show"];

type RescheduleControlProps = {
  studioId: string;
  appointmentId: string;
  status: string;
  startAt: Date;
  endAt: Date;
  // IANA timezone of the location being viewed — the form's date/time
  // inputs are pre-filled with, and submitted as, this location's own
  // wall-clock time, never the browser's local offset.
  timeZone: string;
  // Same canManage flag DayView already computes for
  // AppointmentStatusControl (canManageAll, or canManageSelf against this
  // appointment's own instructor) — never re-derived here.
  canManage: boolean;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function toDateInputValue(parts: { year: number; month: number; day: number }): string {
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

function toTimeInputValue(parts: { hour: number; minute: number }): string {
  return `${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null);
  if (body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string") {
    return (body as { error: string }).error;
  }
  return fallback;
}

export function RescheduleControl({
  studioId,
  appointmentId,
  status,
  startAt: initialStartAt,
  endAt: initialEndAt,
  timeZone,
  canManage,
}: RescheduleControlProps) {
  const router = useRouter();
  // Tracked locally so a successful reschedule is reflected immediately,
  // rather than waiting on router.refresh()'s round trip.
  const [startAt, setStartAt] = useState(initialStartAt);
  const [endAt, setEndAt] = useState(initialEndAt);
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!canManage || TERMINAL_STATUSES.includes(status)) {
    return null;
  }

  function startEditing() {
    const startParts = getLocalDateTimeInTimezone(startAt, timeZone);
    const endParts = getLocalDateTimeInTimezone(endAt, timeZone);
    setDate(toDateInputValue(startParts));
    setStartTime(toTimeInputValue(startParts));
    setEndTime(toTimeInputValue(endParts));
    setError("");
    setEditing(true);
  }

  async function handleSave() {
    if (!date || !startTime || !endTime || startTime >= endTime) {
      setError("Enter a date and a start time before the end time");
      return;
    }

    const [year, month, day] = date.split("-").map(Number);
    const [startHour, startMinute] = startTime.split(":").map(Number);
    const [endHour, endMinute] = endTime.split(":").map(Number);
    const newStartAt = localDateTimeToUtc(year, month, day, startHour, startMinute, timeZone);
    const newEndAt = localDateTimeToUtc(year, month, day, endHour, endMinute, timeZone);

    setSaving(true);
    setError("");

    try {
      const response = await fetch(`/api/v1/studios/${studioId}/appointments/${appointmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startAt: newStartAt.toISOString(), endAt: newEndAt.toISOString() }),
      });
      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "Failed to reschedule"));
      }

      setStartAt(newStartAt);
      setEndAt(newEndAt);
      setEditing(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <Button type="button" size="sm" variant="ghost" onClick={startEditing} className="h-6 px-1 text-xs">
        Reschedule
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-1 rounded-md bg-background p-1.5 text-foreground">
      <Input
        aria-label="Reschedule date"
        type="date"
        value={date}
        onChange={(event) => setDate(event.target.value)}
        className="h-7 text-xs"
      />
      <div className="flex items-center gap-1">
        <Input
          aria-label="Reschedule start time"
          type="time"
          value={startTime}
          onChange={(event) => setStartTime(event.target.value)}
          className="h-7 text-xs"
        />
        <Input
          aria-label="Reschedule end time"
          type="time"
          value={endTime}
          onChange={(event) => setEndTime(event.target.value)}
          className="h-7 text-xs"
        />
      </div>
      <div className="flex items-center gap-1">
        <Button type="button" size="sm" onClick={handleSave} disabled={saving} className="h-7 px-2 text-xs">
          {saving ? "..." : "Save"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setEditing(false)}
          disabled={saving}
          className="h-7 px-2 text-xs"
        >
          Cancel
        </Button>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
