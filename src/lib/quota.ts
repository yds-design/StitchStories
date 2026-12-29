import type { AppSettings } from "./appSettings";

/**
 * Phase 3 Quota & Entitlement interface (ready for Firebase Auth + Firestore).
 * Strictly enforced server-side once Firebase Auth is connected.
 */
export interface QuotaCheckResult {
  allowed: boolean;
  isOwnerUnlimited: boolean;
  plan: "local_dev" | "free" | "pro" | "owner";
  weeklyUsed: number;
  weeklyLimit: number | null; // null = unlimited
  nextResetAt: string | null;
  reason?: string;
}

export function isOwnerEmail(email: string | null | undefined, settings: AppSettings): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return settings.ownerUnlimitedEmails.some((e) => e.trim().toLowerCase() === normalized);
}

/**
 * Phase 1 local-first mode allows rendering directly on the user's own PC.
 * Phase 3 replaces this lookup with Firebase Admin ID token + Firestore weekly ledger.
 */
export function evaluateQuotaStub(
  verifiedUserEmail: string | null,
  emailVerified: boolean,
  weeklyUsed: number,
  settings: AppSettings
): QuotaCheckResult {
  if (verifiedUserEmail && emailVerified && isOwnerEmail(verifiedUserEmail, settings)) {
    return {
      allowed: true,
      isOwnerUnlimited: true,
      plan: "owner",
      weeklyUsed,
      weeklyLimit: null,
      nextResetAt: null,
    };
  }

  // Local dev (no Firebase account wired yet)
  if (!verifiedUserEmail) {
    return {
      allowed: true,
      isOwnerUnlimited: false,
      plan: "local_dev",
      weeklyUsed,
      weeklyLimit: settings.weeklyFreeLimit,
      nextResetAt: null,
    };
  }

  const allowed = weeklyUsed < settings.weeklyFreeLimit;
  const nextReset = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  return {
    allowed,
    isOwnerUnlimited: false,
    plan: "free",
    weeklyUsed,
    weeklyLimit: settings.weeklyFreeLimit,
    nextResetAt: nextReset,
    reason: allowed
      ? undefined
      : `Weekly free limit reached (${weeklyUsed}/${settings.weeklyFreeLimit}). Upgrade to a paid plan or wait until reset.`,
  };
}
