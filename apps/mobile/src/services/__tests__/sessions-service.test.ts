import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("../api", () => ({ authenticatedRequest: request }));

import { describeDevice, listActiveSessions, revokeOtherSessions, revokeSession } from "../sessions-service";

describe("sessions-service", () => {
  beforeEach(() => request.mockReset());

  it("lista las sesiones activas", async () => {
    request.mockResolvedValue({ sessions: [{ id: "s1", isCurrent: true }] });
    const sessions = await listActiveSessions();
    expect(request).toHaveBeenCalledWith("/auth/sessions");
    expect(sessions).toEqual([{ id: "s1", isCurrent: true }]);
  });

  it("cierra una sesión por id", async () => {
    request.mockResolvedValue({ success: true });
    await revokeSession("s2");
    expect(request).toHaveBeenCalledWith("/auth/sessions/revoke", {
      method: "POST",
      body: JSON.stringify({ sessionId: "s2" }),
    });
  });

  it("cierra las demás sesiones", async () => {
    request.mockResolvedValue({ success: true });
    await revokeOtherSessions();
    expect(request).toHaveBeenCalledWith("/auth/sessions/revoke-all", { method: "POST", body: "{}" });
  });

  it("describe el dispositivo de forma legible", () => {
    expect(describeDevice(null)).toBe("Dispositivo desconocido");
    expect(describeDevice("okhttp/4.12.0")).toBe("Android");
    expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64) AppleWebKit Chrome/120 Safari/537")).toBe("Chrome en Windows");
    expect(describeDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit Version/17 Safari/605")).toBe("Safari en Mac");
  });
});
