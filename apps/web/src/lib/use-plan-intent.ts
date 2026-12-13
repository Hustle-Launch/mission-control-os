import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearPlanIntent,
  loadPlanIntent,
  savePlanIntent,
} from "@/lib/plan-intent";
import type { PlanId } from "../../convex/lib/plans";

/**
 * SSR-hydration-safe plan-intent hook.
 * Initializes strictly from SSR-safe route search params (`urlPlan`) and hydrates
 * `sessionStorage` inside `useEffect` (after `__root.tsx` `PlanIntentSessionSync` reconciles
 * session/org boundaries), preventing React hydration mismatches and sign-out resurrection.
 */
export function usePlanIntent(opts: {
  urlPlan: PlanId | null | undefined;
  suppressed?: boolean;
  rehydrateDeps?: ReadonlyArray<unknown>;
}) {
  const { urlPlan, suppressed = false, rehydrateDeps = [] } = opts;
  const initialPlan: PlanId | null = suppressed ? null : (urlPlan ?? null);

  const [planIntent, setPlanIntent] = useState<PlanId | null>(initialPlan);
  const planIntentRef = useRef<PlanId | null>(initialPlan);
  const signingOutRef = useRef(false);

  useEffect(() => {
    if (signingOutRef.current) return;
    if (suppressed) {
      planIntentRef.current = null;
      setPlanIntent(null);
      return;
    }
    if (urlPlan) {
      savePlanIntent(urlPlan);
      planIntentRef.current = urlPlan;
      setPlanIntent(urlPlan);
      return;
    }
    const stored = loadPlanIntent();
    planIntentRef.current = stored;
    setPlanIntent(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlPlan, suppressed, ...rehydrateDeps]);

  const clear = useCallback(() => {
    clearPlanIntent();
    planIntentRef.current = null;
    setPlanIntent(null);
  }, []);

  const markSigningOut = useCallback((active = true) => {
    signingOutRef.current = active;
    if (active) {
      clearPlanIntent();
      planIntentRef.current = null;
      setPlanIntent(null);
    }
  }, []);

  return {
    planIntent,
    planIntentRef,
    clear,
    markSigningOut,
  };
}
