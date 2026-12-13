import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { SignIn, SignUp, useClerk, useSession } from "@clerk/tanstack-react-start";
import { useMcAuth } from "@/lib/clerk-auth";
import { LogoLockup } from "@/components/mc/logo";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/mc/card";
import { clerkAppearance } from "@/lib/clerk-appearance";
import {
  buildPathWithPlan,
  clearPlanIntent,
  loadPlanIntent,
  reconcilePlanIntentSession,
  savePlanIntent,
} from "@/lib/plan-intent";
import { normalizePlanIntent, PLANS, type PlanId } from "../../convex/lib/plans";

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
  const currentSearch =
    mounted && typeof window !== "undefined" ? window.location.search : "";
  const searchParams = new URLSearchParams(currentSearch);
  const urlPlan = normalizePlanIntent(searchParams.get("plan"));
  const [planIntent, setPlanIntent] = useState<PlanId | null>(null);

  const pendingOrgTask = session?.currentTask?.key === "choose-organization";

  useEffect(() => {
    if (mounted && isLoaded && sessionLoaded) {
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: Boolean(isSignedIn),
        pendingOrgTask,
        userId,
        orgId,
      });
    }
    if (urlPlan) {
      savePlanIntent(urlPlan);
      setPlanIntent(urlPlan);
    } else if (mounted && isLoaded && sessionLoaded) {
      setPlanIntent(loadPlanIntent());
    }
  }, [urlPlan, mounted, isLoaded, sessionLoaded, isSignedIn, pendingOrgTask, userId, orgId]);

  const effectivePlan = urlPlan ?? planIntent;
  const selectedPlanMeta = effectivePlan ? PLANS[effectivePlan] : null;
  const hasCallbackParam = AUTH_CALLBACK_PARAMS.some((key) => searchParams.has(key));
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

  const needsAgency = pendingOrgTask || !orgId;

  return (
    <main className="min-h-dvh flex flex-col items-center justify-center px-4 py-12 gap-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <Link to="/" aria-label="Mission Control home">
          <LogoLockup sky />
        </Link>
        <h1 className="sr-only">
          {mode === "sign-in"
            ? "Sign in to Mission Control"
            : "Create your Mission Control agency"}
        </h1>
        {mode === "sign-up" && selectedPlanMeta ? (
          <p className="rounded-full border border-[var(--color-brand-sky)]/40 bg-[var(--color-mocha-surface0)] px-3.5 py-1 text-xs text-[var(--color-mocha-text)]">
            Selected: <strong className="text-[var(--color-brand-sky)]">{selectedPlanMeta.label}</strong>{" "}
            (<span className="tabular-nums">${selectedPlanMeta.priceMonthly}</span>
            <span aria-hidden="true">/mo</span>
            <span className="sr-only"> per month</span>) — no card required yet
          </p>
        ) : null}
      </div>

      {showSignedInCard ? (
        <Card className="w-full max-w-[26rem]">
          <CardHeader>
            <h2 className="text-lg font-semibold text-[var(--color-mocha-text)]">
              {needsAgency ? "Finish setting up your agency" : "You’re already signed in"}
            </h2>
            <CardDescription>
              {needsAgency
                ? "Select an existing agency or create a new workspace to enter the cockpit."
                : selectedPlanMeta
                  ? `Your agency workspace is active. Continue to Billing & Settings to review ${selectedPlanMeta.label}.`
                  : "Your agency workspace is active and ready."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {needsAgency ? (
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
                clearPlanIntent();
                setPlanIntent(null);
                void clerk.signOut({ redirectUrl: basePath });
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
          signUpUrl={buildPathWithPlan("/sign-up", effectivePlan)}
          // fallback (not force): session tasks like choose-organization can run
          fallbackRedirectUrl={effectivePlan ? buildPathWithPlan("/app/settings", effectivePlan) : "/app"}
          appearance={clerkAppearance}
        />
      ) : (
        <SignUp
          routing="path"
          path="/sign-up"
          signInUrl={buildPathWithPlan("/sign-in", effectivePlan)}
          fallbackRedirectUrl={buildPathWithPlan("/onboarding", effectivePlan)}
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
