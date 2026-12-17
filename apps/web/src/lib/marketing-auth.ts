import { useEffect, useState } from "react";
import { useSession } from "@clerk/tanstack-react-start";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useMcAuth } from "@/lib/clerk-auth";
import {
  isCurrentPlanStatus,
  normalizeBillingStatus,
  type BillingLike,
} from "@/lib/billing-ui";
import type { PlanId } from "../../convex/lib/plans";

export type MarketingAuthState = {
  mounted: boolean;
  isReadySignedIn: boolean;
  needsAgencySetup: boolean;
  cockpitDest: "/select-agency" | "/app" | "/sign-up";
};

/**
 * SSR-hydration-safe auth state for public marketing routes (`/`, `/pricing`, `/for-agencies`, legal).
 * Gates all signed-in UI behind `mounted && isLoaded` so SSR and initial browser HTML match identically,
 * while correctly honoring pending Clerk `choose-organization` session tasks via `useMcAuth()`.
 */
export function useMarketingAuth(): MarketingAuthState {
  const [mounted, setMounted] = useState(false);
  const { isLoaded, isSignedIn, orgId } = useMcAuth();
  const { session } = useSession();

  useEffect(() => {
    setMounted(true);
  }, []);

  const hasChooseOrgTask =
    mounted &&
    isLoaded &&
    Boolean(session?.currentTask && session.currentTask.key === "choose-organization");
  const isReadySignedIn =
    mounted && isLoaded && Boolean(isSignedIn) && Boolean(orgId) && !hasChooseOrgTask;
  const needsAgencySetup =
    mounted && isLoaded && (hasChooseOrgTask || (Boolean(isSignedIn) && !orgId));
  const cockpitDest: MarketingAuthState["cockpitDest"] = needsAgencySetup
    ? "/select-agency"
    : isReadySignedIn
      ? "/app"
      : "/sign-up";

  return {
    mounted,
    isReadySignedIn,
    needsAgencySetup,
    cockpitDest,
  };
}

/**
 * Optional post-mount subscription lookup for signed-in agency owners visiting `/pricing`.
 * Anonymous visitors skip Convex queries entirely (`"skip"`).
 */
export function useMarketingActivePlan(isReadySignedIn: boolean): {
  activePlan: PlanId | null;
  hasActiveSubscription: boolean;
} {
  const { isAuthenticated } = useConvexAuth();
  const billingRaw = useQuery(
    api.billing.getMine,
    isReadySignedIn && isAuthenticated ? {} : "skip",
  );
  const billing = billingRaw as BillingLike | null | undefined;
  if (!isReadySignedIn || !billing) {
    return { activePlan: null, hasActiveSubscription: false };
  }
  const status = normalizeBillingStatus(billing);
  const active = isCurrentPlanStatus(status);
  return {
    activePlan: active && billing.plan ? billing.plan : null,
    hasActiveSubscription: active,
  };
}
