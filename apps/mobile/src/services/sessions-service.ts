import { authenticatedRequest } from "./api";

/** Sesión activa de la cuenta (app_auth.sessions), tal como la devuelve GET /auth/sessions. */
export type ActiveSession = {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
};

export async function listActiveSessions(): Promise<ActiveSession[]> {
  const data = await authenticatedRequest<{ sessions: ActiveSession[] }>("/auth/sessions");
  return data.sessions;
}

export async function revokeSession(sessionId: string): Promise<void> {
  await authenticatedRequest("/auth/sessions/revoke", {
    method: "POST",
    body: JSON.stringify({ sessionId }),
  });
}

export async function revokeOtherSessions(): Promise<void> {
  await authenticatedRequest("/auth/sessions/revoke-all", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

/** Resume el user agent en algo legible («Android», «iPhone», «Chrome en Windows»…). */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return "Dispositivo desconocido";
  const agent = userAgent.toLowerCase();
  if (agent.includes("okhttp") || agent.includes("android")) return "Android";
  if (agent.includes("iphone") || agent.includes("ios") || agent.includes("cfnetwork")) return "iPhone o iPad";
  const system = agent.includes("windows")
    ? "Windows"
    : agent.includes("mac os") || agent.includes("macintosh")
      ? "Mac"
      : agent.includes("linux")
        ? "Linux"
        : null;
  const browser = agent.includes("edg/")
    ? "Edge"
    : agent.includes("chrome")
      ? "Chrome"
      : agent.includes("firefox")
        ? "Firefox"
        : agent.includes("safari")
          ? "Safari"
          : null;
  if (browser && system) return `${browser} en ${system}`;
  return browser ?? system ?? "Dispositivo desconocido";
}
