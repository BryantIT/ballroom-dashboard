// components/schedule/appointment-status-control.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  LEGAL_TRANSITIONS,
  TRANSITION_TARGET_LABELS,
  type AppointmentTransitionTarget,
} from "@/lib/scheduling/status-transitions";

type AppointmentStatusControlProps = {
  studioId: string;
  appointmentId: string;
  status: string;
  // Whether THIS viewer may transition THIS appointment — computed by the
  // caller (DayView) from canManageAll / canManageSelf against the
  // appointment's own instructorUserId, never re-derived here. A viewer
  // without it sees the plain status text below, never the control.
  canManage: boolean;
};

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null);
  if (body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string") {
    return (body as { error: string }).error;
  }
  return fallback;
}

export function AppointmentStatusControl({
  studioId,
  appointmentId,
  status: initialStatus,
  canManage,
}: AppointmentStatusControlProps) {
  const router = useRouter();
  // Tracked locally so a successful transition is reflected immediately,
  // rather than waiting on router.refresh()'s round trip.
  const [status, setStatus] = useState(initialStatus);
  const [target, setTarget] = useState<AppointmentTransitionTarget | "">("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const legalNextStatuses = LEGAL_TRANSITIONS[status] ?? [];

  if (!canManage || legalNextStatuses.length === 0) {
    return <p className="text-xs opacity-80">{status}</p>;
  }

  async function handleTransition() {
    if (!target) {
      return;
    }
    setSaving(true);
    setError("");

    try {
      const response = await fetch(`/api/v1/studios/${studioId}/appointments/${appointmentId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: target }),
      });
      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "Failed to update status"));
      }

      setStatus(target);
      setTarget("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs opacity-80">{status}</p>
      <div className="flex items-center gap-1">
        <select
          aria-label="Change status"
          value={target}
          onChange={(event) => setTarget(event.target.value as AppointmentTransitionTarget | "")}
          className="h-7 flex-1 rounded-md border border-border bg-background px-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <option value="">Change status...</option>
          {legalNextStatuses.map((option) => (
            <option key={option} value={option}>
              {TRANSITION_TARGET_LABELS[option]}
            </option>
          ))}
        </select>
        <Button
          type="button"
          size="sm"
          onClick={handleTransition}
          disabled={!target || saving}
          className="h-7 px-2 text-xs"
        >
          {saving ? "..." : "Go"}
        </Button>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
