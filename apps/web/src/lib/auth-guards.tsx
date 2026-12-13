import { useOrganization, useSession } from "@clerk/tanstack-react-start";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/mc/card";
import { useMcAuth } from "@/lib/clerk-auth";
import { loadPlanIntent, savePlanIntent } from "@/lib/plan-intent";
import { normalizePlanIntent } from "../../convex/lib/plans";

/** Agency cockpit: must be signed in + active Agency organization. */
export function AgencyGate({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, orgId, orgRole } = useMcAuth();
  const { session, isLoaded: sessionLoaded } = useSession();
  const { organization } = useOrganization();
  const navigate = useNavigate();

  const pendingOrgTask = session?.currentTask?.key === "choose-organization";

  // Org selection (task or missing org) -> single surface /select-agency (preserving plan intent).
  useEffect(() => {
    if (!isLoaded || !sessionLoaded) return;
    if (pendingOrgTask || (isSignedIn && !orgId)) {
      const params =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const isCheckoutSuccess = params?.get("billing") === "success";
      const urlPlan = !isCheckoutSuccess ? normalizePlanIntent(params?.get("plan")) : null;
      if (urlPlan) savePlanIntent(urlPlan);
      const activePlan = isCheckoutSuccess ? null : (urlPlan ?? loadPlanIntent());
      void navigate({
        to: "/select-agency",
        search: activePlan ? { plan: activePlan } : {},
      });
    }
  }, [isLoaded, sessionLoaded, pendingOrgTask, isSignedIn, orgId, navigate]);

  if (!isLoaded || !sessionLoaded) {
    return (
      <main className="min-h-dvh flex items-center justify-center text-[var(--color-mocha-subtext0)]">
        <p role="status" aria-live="polite">
          Loading account…
        </p>
      </main>
    );
  }

  if (pendingOrgTask || (isSignedIn && !orgId)) {
    return (
      <main className="min-h-dvh flex items-center justify-center text-[var(--color-mocha-subtext0)]">
        <p role="status" aria-live="polite">
          Selecting Agency…
        </p>
      </main>
    );
  }

  if (!isSignedIn) {
    return (
      <main className="min-h-dvh flex items-center justify-center px-4">
        <Card className="max-w-[28rem] w-full">
          <CardHeader>
            <h1 className="text-lg font-semibold text-[var(--color-mocha-text)]">
              Sign in to Mission Control
            </h1>
            <CardDescription>
              Agency staff sign in to access their agency workspace. Invited clients can use the
              separate Client Portal without joining your staff workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button asChild className="w-full">
              <Link to="/sign-in">Sign in</Link>
            </Button>
            <Link to="/sign-up" className="text-sm text-center text-[var(--color-brand-sky)]">
              Create agency account
            </Link>
            <Link to="/" className="text-xs text-center text-[var(--color-mocha-subtext0)]">
              ← Back to home
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  void organization;
  void orgRole;

  return <>{children}</>;
}

/** Client portal: signed in, without requiring Agency workspace membership. */
export function PortalGate({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn } = useMcAuth();
  const { session, isLoaded: sessionLoaded } = useSession();
  const pendingOrgTask = session?.currentTask?.key === "choose-organization";

  if (!isLoaded || !sessionLoaded) {
    return (
      <main className="min-h-dvh flex items-center justify-center text-[var(--color-mocha-subtext0)]">
        <p role="status" aria-live="polite">
          Loading client portal…
        </p>
      </main>
    );
  }

  if (pendingOrgTask) {
    return (
      <main className="min-h-dvh flex items-center justify-center px-4">
        <Card className="max-w-[28rem] w-full">
          <CardHeader>
            <h1 className="text-lg font-semibold text-[var(--color-mocha-text)]">
              Finish account setup
            </h1>
            <CardDescription>
              Your sign-in needs one quick workspace step before the client portal can load.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button asChild className="w-full">
              <Link to="/select-agency">Continue setup</Link>
            </Button>
            <p className="text-xs text-center text-[var(--color-mocha-subtext0)]">
              Client Portal access uses email invites and never consumes agency seats.
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (!isSignedIn) {
    return (
      <main className="min-h-dvh flex items-center justify-center px-4">
        <Card className="max-w-[28rem] w-full">
          <CardHeader>
            <h1 className="text-lg font-semibold text-[var(--color-mocha-text)]">
              Client Portal
            </h1>
            <CardDescription>
              Sign in or create an account with the email address your agency invited to view
              shared reports and metrics.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button asChild className="w-full">
              <Link to="/sign-in" search={{ next: "/portal" }}>
                Sign in
              </Link>
            </Button>
            <Link to="/" className="text-xs text-center text-[var(--color-mocha-subtext0)]">
              ← Back to home
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  return <>{children}</>;
}

export function useIsAgencyAdmin() {
  const { orgRole, has } = useMcAuth();
  if (has) {
    try {
      return has({ role: "org:admin" });
    } catch {
      /* fall through */
    }
  }
  return orgRole === "org:admin";
}
