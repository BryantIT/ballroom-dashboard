// components/schedule/appointment-status-control.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { render, fireEvent, screen, waitFor, cleanup } from "@testing-library/react";
import { AppointmentStatusControl } from "./appointment-status-control";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

afterEach(() => {
  cleanup();
  refreshMock.mockClear();
  vi.unstubAllGlobals();
});

describe("AppointmentStatusControl", () => {
  test("a manager can transition a scheduled appointment and sees it reflected immediately", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AppointmentStatusControl studioId="studio-1" appointmentId="appt-1" status="scheduled" canManage={true} />
    );

    fireEvent.change(screen.getByLabelText(/change status/i), { target: { value: "checked_in" } });
    fireEvent.click(screen.getByRole("button", { name: /go/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/studios/studio-1/appointments/appt-1/status",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "checked_in" }),
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText("checked_in")).not.toBeNull();
    });
    expect(refreshMock).toHaveBeenCalled();
  });

  test("offers only the legal next statuses for a checked_in appointment (no no_show)", () => {
    render(
      <AppointmentStatusControl studioId="studio-1" appointmentId="appt-1" status="checked_in" canManage={true} />
    );
    const select = screen.getByLabelText(/change status/i) as HTMLSelectElement;
    const optionLabels = Array.from(select.options).map((option) => option.textContent);
    expect(optionLabels).toContain("Complete");
    expect(optionLabels).toContain("Cancel");
    expect(optionLabels).toContain("Late cancel");
    expect(optionLabels).not.toContain("No-show");
  });

  test("renders plain status text, no control, when the viewer cannot manage this appointment", () => {
    render(
      <AppointmentStatusControl studioId="studio-1" appointmentId="appt-1" status="scheduled" canManage={false} />
    );
    expect(screen.queryByLabelText(/change status/i)).toBeNull();
    expect(screen.getByText("scheduled")).not.toBeNull();
  });

  test("renders plain status text, no control, for a terminal status even when the viewer can manage", () => {
    render(
      <AppointmentStatusControl studioId="studio-1" appointmentId="appt-1" status="completed" canManage={true} />
    );
    expect(screen.queryByLabelText(/change status/i)).toBeNull();
    expect(screen.getByText("completed")).not.toBeNull();
  });

  test("surfaces the error message from a failed transition", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: false, json: async () => ({ error: "Appointment already canceled" }) });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AppointmentStatusControl studioId="studio-1" appointmentId="appt-1" status="scheduled" canManage={true} />
    );

    fireEvent.change(screen.getByLabelText(/change status/i), { target: { value: "canceled" } });
    fireEvent.click(screen.getByRole("button", { name: /go/i }));

    await waitFor(() => {
      expect(screen.getByText("Appointment already canceled")).not.toBeNull();
    });
    // Unchanged on failure.
    expect(screen.getByText("scheduled")).not.toBeNull();
  });

  test("the Go button stays disabled until a target status is chosen", () => {
    render(
      <AppointmentStatusControl studioId="studio-1" appointmentId="appt-1" status="scheduled" canManage={true} />
    );
    const goButton = screen.getByRole("button", { name: /go/i }) as HTMLButtonElement;
    expect(goButton.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/change status/i), { target: { value: "canceled" } });
    expect(goButton.disabled).toBe(false);
  });
});
