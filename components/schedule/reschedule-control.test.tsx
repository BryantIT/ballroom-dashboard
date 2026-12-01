// components/schedule/reschedule-control.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { render, fireEvent, screen, waitFor, cleanup } from "@testing-library/react";
import { RescheduleControl } from "./reschedule-control";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

afterEach(() => {
  cleanup();
  refreshMock.mockClear();
  vi.unstubAllGlobals();
});

const baseProps = {
  studioId: "studio-1",
  appointmentId: "appt-1",
  status: "scheduled",
  startAt: new Date("2026-03-04T15:00:00Z"),
  endAt: new Date("2026-03-04T16:00:00Z"),
  timeZone: "America/Chicago",
  canManage: true,
};

describe("RescheduleControl", () => {
  test("renders nothing when the viewer cannot manage this appointment", () => {
    render(<RescheduleControl {...baseProps} canManage={false} />);
    expect(screen.queryByText(/reschedule/i)).toBeNull();
  });

  test("renders nothing for a terminal status even when the viewer can manage", () => {
    render(<RescheduleControl {...baseProps} status="completed" />);
    expect(screen.queryByText(/reschedule/i)).toBeNull();
  });

  test("clicking Reschedule opens a form pre-filled with the appointment's current time in the GIVEN timezone", () => {
    render(<RescheduleControl {...baseProps} />);
    fireEvent.click(screen.getByText("Reschedule"));

    // 2026-03-04T15:00Z is 09:00 CST (UTC-6) in America/Chicago.
    expect((screen.getByLabelText(/reschedule date/i) as HTMLInputElement).value).toBe("2026-03-04");
    expect((screen.getByLabelText(/reschedule start time/i) as HTMLInputElement).value).toBe("09:00");
    expect((screen.getByLabelText(/reschedule end time/i) as HTMLInputElement).value).toBe("10:00");
  });

  test("saves a new time and reflects it immediately", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetchMock);

    render(<RescheduleControl {...baseProps} />);
    fireEvent.click(screen.getByText("Reschedule"));
    fireEvent.change(screen.getByLabelText(/reschedule start time/i), { target: { value: "11:00" } });
    fireEvent.change(screen.getByLabelText(/reschedule end time/i), { target: { value: "12:00" } });
    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/studios/studio-1/appointments/appt-1",
        expect.objectContaining({ method: "PATCH" })
      );
    });
    const [, options] = fetchMock.mock.calls[0];
    const body = JSON.parse(options.body as string);
    // 11:00/12:00 CST (UTC-6) on 2026-03-04 is 17:00/18:00 UTC.
    expect(body.startAt).toBe("2026-03-04T17:00:00.000Z");
    expect(body.endAt).toBe("2026-03-04T18:00:00.000Z");

    // Collapses back to the toggle button on success.
    await waitFor(() => {
      expect(screen.getByText("Reschedule")).not.toBeNull();
    });
    expect(refreshMock).toHaveBeenCalled();
  });

  test("surfaces the error message from a failed reschedule and keeps the form open", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: false, json: async () => ({ error: "Room already booked" }) });
    vi.stubGlobal("fetch", fetchMock);

    render(<RescheduleControl {...baseProps} />);
    fireEvent.click(screen.getByText("Reschedule"));
    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => {
      expect(screen.getByText("Room already booked")).not.toBeNull();
    });
    // Still open, not collapsed.
    expect(screen.getByLabelText(/reschedule date/i)).not.toBeNull();
  });

  test("Cancel closes the form without saving", () => {
    render(<RescheduleControl {...baseProps} />);
    fireEvent.click(screen.getByText("Reschedule"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByLabelText(/reschedule date/i)).toBeNull();
    expect(screen.getByText("Reschedule")).not.toBeNull();
  });
});
