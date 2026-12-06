import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authed: vi.fn(), pub: vi.fn() }));
vi.mock("../api", () => ({ authenticatedRequest: mocks.authed, publicRequest: mocks.pub }));

import {
  describePlanAccess,
  formatPlanPrice,
  getMembership,
  listMembershipPlans,
  startMembershipTrial,
} from "../membership-service";

describe("membership-service", () => {
  beforeEach(() => {
    mocks.authed.mockReset();
    mocks.pub.mockReset();
  });

  it("lee el catálogo público de planes", async () => {
    mocks.pub.mockResolvedValue({ currency: "USD", plans: [{ id: "free" }] });
    expect(await listMembershipPlans()).toEqual([{ id: "free" }]);
    expect(mocks.pub).toHaveBeenCalledWith("/membership/plans");
  });

  it("consulta el estado de la membresía", async () => {
    mocks.authed.mockResolvedValue({ plan: "free", canStartTrial: true, trial: null });
    expect((await getMembership()).canStartTrial).toBe(true);
    expect(mocks.authed).toHaveBeenCalledWith("/membership");
  });

  it("activa la prueba con POST", async () => {
    mocks.authed.mockResolvedValue({ plan: "trial", canStartTrial: false, trial: null });
    await startMembershipTrial();
    expect(mocks.authed).toHaveBeenCalledWith("/membership/trial", { method: "POST", body: "{}" });
  });

  it("formatea precios y descripciones", () => {
    expect(formatPlanPrice(0)).toBe("Gratis");
    expect(formatPlanPrice(1299)).toBe("$12.99");
    expect(formatPlanPrice(9900)).toBe("$99.00");
    expect(describePlanAccess({ access: "calculators", includedUsers: 1 })).toBe("Calculadoras");
    expect(describePlanAccess({ access: "full", includedUsers: 1 })).toBe("Todas las funciones · 1 usuario");
    expect(describePlanAccess({ access: "full", includedUsers: 5 })).toBe("Todas las funciones · 5 usuarios");
  });
});
