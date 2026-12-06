import { authenticatedRequest, publicRequest } from "./api";

export type MembershipPlan = {
  id: string;
  name: string;
  monthlyPriceCents: number;
  includedUsers: number;
  /** «calculators» = solo calculadoras; «full» = todas las funciones. */
  access: string;
};

export type MembershipStatus = {
  /** «trial» mientras haya una prueba activa; si no, «free». */
  plan: "trial" | "free";
  canStartTrial: boolean;
  trial: { kind: "standard" | "founder"; endsAt: string; active: boolean } | null;
};

export async function listMembershipPlans(): Promise<MembershipPlan[]> {
  const data = await publicRequest<{ currency: string; plans: MembershipPlan[] }>("/membership/plans");
  return data.plans;
}

export function getMembership(): Promise<MembershipStatus> {
  return authenticatedRequest<MembershipStatus>("/membership");
}

export function startMembershipTrial(): Promise<MembershipStatus> {
  return authenticatedRequest<MembershipStatus>("/membership/trial", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

/** 1299 → «$12.99»; 0 → «Gratis». */
export function formatPlanPrice(cents: number): string {
  if (cents <= 0) return "Gratis";
  return `$${(cents / 100).toFixed(2)}`;
}

/** Texto corto de lo que incluye cada plan. */
export function describePlanAccess(plan: Pick<MembershipPlan, "access" | "includedUsers">): string {
  if (plan.access === "calculators") return "Calculadoras";
  return plan.includedUsers === 1
    ? "Todas las funciones · 1 usuario"
    : `Todas las funciones · ${plan.includedUsers} usuarios`;
}
