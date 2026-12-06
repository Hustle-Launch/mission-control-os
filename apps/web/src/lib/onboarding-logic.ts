/**
 * Pure onboarding state, URL validation, and step transition planning helpers.
 * Zero React/Convex imports — directly unit-testable.
 */

export const ONBOARDING_STEP_COUNT = 8; // Steps 0..7
export const ONBOARDING_DONE_STEP = 8;

export function clampOnboardingStep(step: number | undefined | null): number {
  if (typeof step !== "number" || !Number.isFinite(step)) return 0;
  return Math.max(0, Math.min(Math.floor(step), ONBOARDING_STEP_COUNT - 1));
}

export function resolveAgencyNameDraft(opts: {
  dirty: boolean;
  current: string;
  agencyName?: string | null;
  orgName?: string | null;
}): string {
  if (opts.dirty) return opts.current;
  return opts.agencyName?.trim() || opts.orgName?.trim() || "My Agency";
}

function isValidFqdn(hostname: string): boolean {
  const cleaned = hostname.replace(/\.$/, "");
  if (!cleaned || cleaned.length > 253) return false;
  const labels = cleaned.split(".");
  if (labels.length < 2) return false;
  const allLabelsValid = labels.every(
    (lbl) =>
      lbl.length >= 1 &&
      lbl.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(lbl),
  );
  if (!allLabelsValid) return false;
  return /[a-z]/i.test(labels[labels.length - 1]!);
}

export function validateSendingDomain(
  raw: string,
): { ok: true; domain: string } | { ok: false; error: string } {
  const cleaned = raw.trim().toLowerCase().replace(/\.$/, "");
  if (!cleaned) {
    return { ok: false, error: "Enter a sending domain or click Skip." };
  }
  if (cleaned.includes("://") || cleaned.includes("/") || cleaned.includes(":")) {
    return {
      ok: false,
      error: "Enter a domain name like mail.youragency.com (without https://).",
    };
  }
  if (!isValidFqdn(cleaned)) {
    return {
      ok: false,
      error: "Enter a valid domain name (for example mail.youragency.com).",
    };
  }
  return { ok: true, domain: cleaned };
}

export function validateSiteOriginUrl(
  raw: string,
): { ok: true; origin: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter a website URL or click Skip." };
  }
  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
  if (schemeMatch && !/^https?$/i.test(schemeMatch[1]!)) {
    return { ok: false, error: "Website URL must use http:// or https://." };
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: "Enter a valid website URL (for example https://youragency.com)." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Website URL must use http:// or https://." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Website URL cannot include embedded credentials." };
  }
  if (!isValidFqdn(parsed.hostname)) {
    return { ok: false, error: "Enter a full domain name (for example https://youragency.com)." };
  }
  return { ok: true, origin: parsed.origin };
}

export type OnboardingActionKind = "save" | "skip" | "finish";

export type OnboardingTransitionPlan = {
  nextStep: number;
  remoteStep: number | null;
  shouldPersistAgencyName: boolean;
  shouldProvisionDomain: boolean;
  shouldCreateSite: boolean;
  shouldCreateProject: boolean;
  validationError?: string;
};

/**
 * Pure planner for onboarding step transitions.
 * - `skip` NEVER creates Location/Site/Project/Domain records.
 * - Non-admin members (`isAdmin === false`) NEVER call Admin-only agency mutations or `setOnboardingStep`.
 */
export function planOnboardingTransition(opts: {
  step: number;
  kind: OnboardingActionKind;
  isAdmin: boolean;
  agencyName: string;
  domain: string;
  siteOrigin: string;
  projectName: string;
}): OnboardingTransitionPlan {
  const { step, kind, isAdmin } = opts;

  if (kind === "finish") {
    return {
      nextStep: ONBOARDING_STEP_COUNT - 1,
      remoteStep: isAdmin ? ONBOARDING_DONE_STEP : null,
      shouldPersistAgencyName: false,
      shouldProvisionDomain: false,
      shouldCreateSite: false,
      shouldCreateProject: false,
    };
  }

  const nextStep = Math.min(step + 1, ONBOARDING_STEP_COUNT - 1);

  if (kind === "skip") {
    return {
      nextStep,
      remoteStep: isAdmin ? nextStep : null,
      shouldPersistAgencyName: false,
      shouldProvisionDomain: false,
      shouldCreateSite: false,
      shouldCreateProject: false,
    };
  }

  // kind === "save"
  if (step === 0) {
    if (isAdmin && !opts.agencyName.trim()) {
      return {
        nextStep: step,
        remoteStep: null,
        shouldPersistAgencyName: false,
        shouldProvisionDomain: false,
        shouldCreateSite: false,
        shouldCreateProject: false,
        validationError: "Agency name is required.",
      };
    }
    return {
      nextStep,
      remoteStep: isAdmin ? nextStep : null,
      shouldPersistAgencyName: isAdmin && Boolean(opts.agencyName.trim()),
      shouldProvisionDomain: false,
      shouldCreateSite: false,
      shouldCreateProject: false,
    };
  }

  if (step === 3) {
    if (isAdmin && opts.domain.trim()) {
      const check = validateSendingDomain(opts.domain);
      if (!check.ok) {
        return {
          nextStep: step,
          remoteStep: null,
          shouldPersistAgencyName: false,
          shouldProvisionDomain: false,
          shouldCreateSite: false,
          shouldCreateProject: false,
          validationError: check.error,
        };
      }
      return {
        nextStep,
        remoteStep: nextStep,
        shouldPersistAgencyName: false,
        shouldProvisionDomain: true,
        shouldCreateSite: false,
        shouldCreateProject: false,
      };
    }
    return {
      nextStep,
      remoteStep: isAdmin ? nextStep : null,
      shouldPersistAgencyName: false,
      shouldProvisionDomain: false,
      shouldCreateSite: false,
      shouldCreateProject: false,
    };
  }

  if (step === 4) {
    if (opts.siteOrigin.trim()) {
      const check = validateSiteOriginUrl(opts.siteOrigin);
      if (!check.ok) {
        return {
          nextStep: step,
          remoteStep: null,
          shouldPersistAgencyName: false,
          shouldProvisionDomain: false,
          shouldCreateSite: false,
          shouldCreateProject: false,
          validationError: check.error,
        };
      }
      return {
        nextStep,
        remoteStep: isAdmin ? nextStep : null,
        shouldPersistAgencyName: false,
        shouldProvisionDomain: false,
        shouldCreateSite: true,
        shouldCreateProject: false,
      };
    }
    return {
      nextStep,
      remoteStep: isAdmin ? nextStep : null,
      shouldPersistAgencyName: false,
      shouldProvisionDomain: false,
      shouldCreateSite: false,
      shouldCreateProject: false,
    };
  }

  if (step === 6) {
    return {
      nextStep,
      remoteStep: isAdmin ? nextStep : null,
      shouldPersistAgencyName: false,
      shouldProvisionDomain: false,
      shouldCreateSite: false,
      shouldCreateProject: Boolean(opts.projectName.trim()),
    };
  }

  return {
    nextStep,
    remoteStep: isAdmin ? nextStep : null,
    shouldPersistAgencyName: false,
    shouldProvisionDomain: false,
    shouldCreateSite: false,
    shouldCreateProject: false,
  };
}
