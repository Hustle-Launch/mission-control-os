import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearPlanAttribution,
  clearPlanIntent,
  loadPlanAttribution,
  loadPlanIntent,
  savePlanAttribution,
  savePlanIntent,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import type { PlanId } from "../../convex/lib/plans";

/**
 * SSR-hydration-safe plan-intent & closed-allowlist attribution hook.
 * Initializes strictly from SSR-safe route search params (`urlPlan`, `urlSrc`) and hydrates
 * `sessionStorage` inside `useEffect` (after `__root.tsx` `PlanIntentSessionSync` reconciles
 * session/org boundaries), preventing React hydration mismatches, cross-plan attribution
 * contamination, and sign-out / org-switch resurrection.
 */
export function usePlanIntent(opts: {
  urlPlan: PlanId | null | undefined;
  urlSrc?: PlanAttributionSource | null | undefined;
  suppressed?: boolean;
  rehydrateDeps?: ReadonlyArray<unknown>;
}) {
  const { urlPlan, urlSrc = null, suppressed = false, rehydrateDeps = [] } = opts;
  const initialPlan: PlanId | null = suppressed ? null : (urlPlan ?? null);
  const initialSrc: PlanAttributionSource | null = suppressed ? null : (urlSrc ?? null);

  const [planIntent, setPlanIntent] = useState<PlanId | null>(initialPlan);
  const [attributionSource, setAttributionSource] = useState<PlanAttributionSource | null>(
    initialSrc,
  );
  const planIntentRef = useRef<PlanId | null>(initialPlan);
  const attributionSourceRef = useRef<PlanAttributionSource | null>(initialSrc);
  const signingOutRef = useRef(false);

  useEffect(() => {
    if (signingOutRef.current) return;
    if (suppressed) {
      planIntentRef.current = null;
      attributionSourceRef.current = null;
      setPlanIntent(null);
      setAttributionSource(null);
      return;
    }

    const storedPlan = loadPlanIntent();
    let resolvedPlan: PlanId | null;
    let resolvedSrc: PlanAttributionSource | null;

    if (urlPlan) {
      savePlanIntent(urlPlan);
      resolvedPlan = urlPlan;
      if (urlSrc) {
        savePlanAttribution(urlSrc);
        resolvedSrc = urlSrc;
      } else if (storedPlan === null || storedPlan === urlPlan) {
        // Preserve attribution when upgrading a src-only session to a plan, or on same-plan reload
        resolvedSrc = loadPlanAttribution();
      } else {
        // Explicit switch to a different plan without urlSrc: clear stale attribution fail-closed
        clearPlanAttribution();
        resolvedSrc = null;
      }
    } else {
      resolvedPlan = storedPlan;
      if (urlSrc) {
        savePlanAttribution(urlSrc);
        resolvedSrc = urlSrc;
      } else {
        resolvedSrc = loadPlanAttribution();
      }
    }

    planIntentRef.current = resolvedPlan;
    attributionSourceRef.current = resolvedSrc;
    setPlanIntent(resolvedPlan);
    setAttributionSource(resolvedSrc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlPlan, urlSrc, suppressed, ...rehydrateDeps]);

  const clear = useCallback(() => {
    clearPlanIntent();
    clearPlanAttribution();
    planIntentRef.current = null;
    attributionSourceRef.current = null;
    setPlanIntent(null);
    setAttributionSource(null);
  }, []);

  const markSigningOut = useCallback((active = true) => {
    signingOutRef.current = active;
    if (active) {
      clearPlanIntent();
      clearPlanAttribution();
      planIntentRef.current = null;
      attributionSourceRef.current = null;
      setPlanIntent(null);
      setAttributionSource(null);
    }
  }, []);

  return {
    planIntent,
    planIntentRef,
    attributionSource,
    attributionSourceRef,
    clear,
    markSigningOut,
  };
}
