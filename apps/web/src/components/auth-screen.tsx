import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { SignIn, SignUp, useClerk, useSession } from "@clerk/tanstack-react-start";
import { useMcAuth } from "@/lib/clerk-auth";
import { LogoLockup } from "@/components/mc/logo";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/mc/card";
import { clerkAppearance } from "@/lib/clerk-appearance";
import {
  buildAuthPath,
  buildPathWithPlan,
  normalizeAuthNext,
} from "@/lib/plan-intent";
import { usePlanIntent } from "@/lib/use-plan-intent";
import { normalizePlanIntent, PLANS } from "../../convex/lib/plans";

const AUTH_CALLBACK_PARAMS = [
  "__clerk_ticket",
  "__clerk_invitation_token",
  "__clerk_handshake",
  "__clerk_status",
  "__clerk_created_session",
  "code",
  "state",
] as const;

export function AuthScreen({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [mounted, setMounted] = useState(false);
  const location = useLocation();
  const { isLoaded, isSignedIn, userId, orgId } = useMcAuth();
  const { session, isLoaded: sessionLoaded } = useSession();
  const clerk = useClerk();

  useEffect(() => {
    setMounted(true);
  }, []);

  const basePath = mode === "sign-in" ? "/sign-in" : "/sign-up";
  const currentPathname = (
    mounted && typeof window !== "undefined" ? window.location.pathname : location.pathname
  ).replace(/\/$/, "");
  const routeSearch = (location.search ?? {}) as Record<string, unknown>;
  const rawSearchStr =
    mounted && typeof window !== "undefined" ? window.location.search : "";
  const urlSearchParams = rawSearchStr ? new URLSearchParams(rawSearchStr) : null;

  const urlPlan =
    normalizePlanIntent(routeSearch.plan) ??
    normalizePlanIntent(urlSearchParams?.get("plan"));
  const portalNext =
    normalizeAuthNext(routeSearch.next) ??
    normalizeAuthNext(urlSearchParams?.get("next"));
  const isPortalFlow = portalNext === "/portal";

  const pendingOrgTask = session?.currentTask?.key === "choose-organization";

  const { planIntent, markSigningOut } = usePlanIntent({
    urlPlan,
    suppressed: isPortalFlow,
    rehydrateDeps: [mounted, isLoaded, sessionLoaded, isSignedIn, pendingOrgTask, userId, orgId],
  });

  const effectivePlan = isPortalFlow ? null : (urlPlan ?? planIntent);
  const selectedPlanMeta = effectivePlan ? PLANS[effectivePlan] : null;
  const hasCallbackParam = AUTH_CALLBACK_PARAMS.some(
    (key) => key in routeSearch || Boolean(urlSearchParams?.has(key)),
  );
  const isExactBasePath = currentPathname === basePath && !hasCallbackParam;

  // Latch initial loaded state so a signed-out user or callback flow finishing auth
  // never unmounts <SignIn>/<SignUp> mid-redirect before Clerk runs fallbackRedirectUrl.
  const allowSignedInCardRef = useRef<boolean | null>(null);
  if (allowSignedInCardRef.current === null && mounted && isLoaded && sessionLoaded) {
    allowSignedInCardRef.current =
      isExactBasePath && (Boolean(isSignedIn) || pendingOrgTask);
  }
  const showSignedInCard =
    allowSignedInCardRef.current === true &&
    isExactBasePath &&
    (Boolean(isSignedIn) || pendingOrgTask);

  const needsAgency = !isPortalFlow && (pendingOrgTask || !orgId);
  const showFallbackH1 = !showSignedInCard && (!mounted || !isLoaded);

  const signInFallbackUrl = isPortalFlow
    ? "/portal"
    : effectivePlan
      ? buildPathWithPlan("/app/settings", effectivePlan)
      : "/app";
  const signUpFallbackUrl = isPortalFlow
    ? "/portal"
    : buildPathWithPlan("/onboarding", effectivePlan);

  return (
    <main className="min-h-dvh flex flex-col items-center justify-center px-4 py-12 gap-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <Link to="/" aria-label="Mission Control home">
          <LogoLockup sky />
        </Link>
        {showFallbackH1 ? (
          <h1 className="sr-only">
            {isPortalFlow
              ? "Sign in to Client Portal"
              : mode === "sign-in"
                ? "Sign in to Mission Control"
                : "Create your Mission Control agency"}
          </h1>
        ) : null}
        {isPortalFlow ? (
          <p className="rounded-full border border-[var(--color-brand-sky)]/40 bg-[var(--color-mocha-surface0)] px-3.5 py-1 text-xs text-[var(--color-mocha-text)]">
            Client Portal access — sign in with the email address your agency invited
          </p>
        ) : selectedPlanMeta ? (
          <p className="rounded-full border border-[var(--color-brand-sky)]/40 bg-[var(--color-mocha-surface0)] px-3.5 py-1 text-xs text-[var(--color-mocha-text)]">
            Selected: <strong className="text-[var(--color-brand-sky)]">{selectedPlanMeta.label}</strong>{" "}
            (<span className="tabular-nums">${selectedPlanMeta.priceMonthly}</span>
            <span aria-hidden="true">/mo</span>
            <span className="sr-only"> per month</span>) —{" "}
            {mode === "sign-up" ? "no card required yet" : "sign in to continue to billing"}
          </p>
        ) : null}
      </div>

      {showSignedInCard ? (
        <Card className="w-full max-w-[26rem]">
          <CardHeader>
            <h1 className="text-lg font-semibold text-[var(--color-mocha-text)]">
              {isPortalFlow
                ? "Continue to Client Portal"
                : needsAgency
                  ? "Finish setting up your agency"
                  : "You’re already signed in"}
            </h1>
            <CardDescription>
              {isPortalFlow
                ? "You’re signed in. Open your Client Portal to view shared reports and metrics."
                : needsAgency
                  ? "Select an existing agency or create a new workspace to enter the cockpit."
                  : selectedPlanMeta
                    ? `Your agency workspace is active. Continue to Billing & Settings to review ${selectedPlanMeta.label}.`
                    : "Your agency workspace is active and ready."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {isPortalFlow ? (
              <Button asChild className="w-full whitespace-normal h-auto py-2 text-center">
                <Link to="/portal">Open Client Portal</Link>
              </Button>
            ) : needsAgency ? (
              <Button asChild className="w-full whitespace-normal h-auto py-2 text-center">
                <Link
                  to="/select-agency"
                  search={effectivePlan ? { plan: effectivePlan } : {}}
                >
                  Select or create agency
                </Link>
              </Button>
            ) : effectivePlan ? (
              <Button asChild className="w-full whitespace-normal h-auto py-2 text-center">
                <Link to="/app/settings" search={{ plan: effectivePlan }}>
                  Continue to {PLANS[effectivePlan].label} billing
                </Link>
              </Button>
            ) : (
              <Button asChild className="w-full">
                <Link to="/app">Open Cockpit</Link>
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              className="w-full whitespace-normal h-auto py-2 text-center"
              onClick={() => {
                allowSignedInCardRef.current = false;
                markSigningOut(true);
                void clerk.signOut({ redirectUrl: basePath }).catch(() => {
                  markSigningOut(false);
                });
              }}
            >
              Sign out &amp; switch account
            </Button>
          </CardContent>
        </Card>
      ) : mode === "sign-in" ? (
        <SignIn
          routing="path"
          path="/sign-in"
          signUpUrl={buildAuthPath("/sign-up", { plan: effectivePlan, next: portalNext })}
          // fallback (not force): session tasks like choose-organization can run
          fallbackRedirectUrl={signInFallbackUrl}
          appearance={clerkAppearance}
        />
      ) : (
        <SignUp
          routing="path"
          path="/sign-up"
          signInUrl={buildAuthPath("/sign-in", { plan: effectivePlan, next: portalNext })}
          fallbackRedirectUrl={signUpFallbackUrl}
          appearance={clerkAppearance}
        />
      )}

      <Link
        to="/"
        className="text-xs text-[var(--color-mocha-subtext0)] hover:text-[var(--color-mocha-text)]"
      >
        ← Back to home
      </Link>
    </main>
  );
}
