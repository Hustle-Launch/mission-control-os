import type { FormEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  useClerk,
  useOrganizationList,
  useSession,
  useUser,
} from "@clerk/tanstack-react-start";
import { useMcAuth } from "@/lib/clerk-auth";
import { LogoLockup } from "@/components/mc/logo";
import { Button } from "@/components/mc/button";
import { Input } from "@/components/mc/input";
import {
  buildMarketingSearch,
  buildPathWithPlan,
  savePlanAttribution,
  savePlanIntent,
  validatePlanSearch,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import { usePlanIntent } from "@/lib/use-plan-intent";
import { privatePageHead } from "@/lib/seo";
import { PLANS, type PlanId } from "../../convex/lib/plans";

export const Route = createFileRoute("/select-agency")({
  validateSearch: validatePlanSearch,
  head: () => privatePageHead("Select Agency"),
  component: SelectAgencyPage,
});

function AgencyShell({
  children,
  subtitle,
}: {
  children: ReactNode;
  subtitle?: string;
}) {
  return (
    <main className="min-h-dvh flex flex-col items-center justify-center px-3 py-8 sm:px-4 sm:py-14">
      <div className="flex w-full max-w-[400px] min-w-0 flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <Link
            to="/"
            activeOptions={{ exact: true }}
            aria-label="Mission Control home"
            className="inline-flex min-h-[44px] items-center"
          >
            <LogoLockup sky size="sm" />
          </Link>
          {subtitle ? (
            <p className="max-w-[22rem] text-[14px] leading-relaxed text-[var(--color-mocha-subtext0)]">
              {subtitle}
            </p>
          ) : null}
        </div>
        <div className="w-full min-w-0">{children}</div>
      </div>
    </main>
  );
}

type AgencyDest = "/app" | "/onboarding" | "/app/settings";

/**
 * Prefer hard navigation after org activation — Clerk TaskChooseOrganization
 * hangs forever on Continue when SPA routerPush/setActive never settles under Start.
 */
function goToApp(
  dest: AgencyDest = "/app",
  plan: PlanId | null = null,
  src: PlanAttributionSource | null = null,
) {
  if (dest === "/onboarding") {
    window.location.assign(buildPathWithPlan("/onboarding", plan, src));
  } else if (dest === "/app/settings") {
    window.location.assign(buildPathWithPlan("/app/settings", plan, src));
  } else if (plan) {
    window.location.assign(buildPathWithPlan("/app/settings", plan, src));
  } else {
    window.location.assign("/app");
  }
}

const ORG_ACTION_TIMEOUT_MS = 25_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s — try again`));
    }, ms);
    promise.then(
      (v) => {
        window.clearTimeout(t);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(t);
        reject(e);
      },
    );
  });
}

function SelectAgencyPage() {
  const search = Route.useSearch();
  const { isLoaded, isSignedIn, userId, orgId } = useMcAuth();
  const { session, isLoaded: sessionLoaded } = useSession();
  const { user } = useUser();
  const clerk = useClerk();
  const navigate = useNavigate();

  const { isLoaded: orgsLoaded, userMemberships, setActive } = useOrganizationList({
    userMemberships: { infinite: true },
  });

  const pendingOrgTask = session?.currentTask?.key === "choose-organization";
  const needsAgency = pendingOrgTask || (isSignedIn && !orgId);

  // Hydrate plan intent post-mount (after __root.tsx PlanIntentSessionSync reconciles).
  // Effect order in this component guarantees planIntentRef is populated before auto-redirect runs.
  const { planIntent, planIntentRef, attributionSource, attributionSourceRef, markSigningOut } =
    usePlanIntent({
      urlPlan: search.plan,
      urlSrc: search.src,
      rehydrateDeps: [isLoaded, sessionLoaded, isSignedIn, pendingOrgTask, userId, orgId],
    });

  const selectedPlanMeta = planIntent ? PLANS[planIntent] : null;

  const defaultName =
    user?.fullName
      ? `${user.fullName.split(" ")[0]}'s Agency`
      : user?.primaryEmailAddress?.emailAddress?.split("@")[0]
        ? `${user.primaryEmailAddress.emailAddress.split("@")[0]}'s Agency`
        : "My Agency";

  const [name, setName] = useState(defaultName);
  const [nameDirty, setNameDirty] = useState(false);
  const [createdOrg, setCreatedOrg] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const pendingDestRef = useRef<AgencyDest | null>(null);
  const navigatedRef = useRef(false);

  function navigateOnce(dest: AgencyDest = "/app") {
    if (navigatedRef.current) return;
    navigatedRef.current = true;
    const plan = planIntentRef.current;
    const src = attributionSourceRef.current;
    if (plan) savePlanIntent(plan);
    if (src) savePlanAttribution(src);
    goToApp(dest, plan, src);
  }

  useEffect(() => {
    if (!nameDirty) {
      setName(defaultName);
    }
  }, [defaultName, nameDirty]);

  // Org already active -> leave this page (hard nav clears stuck task UI).
  // Skip while an in-flight create/activate is controlling its destination.
  useEffect(() => {
    if (!isLoaded || !sessionLoaded) return;
    if (busyRef.current) return;
    if (orgId && !pendingOrgTask) {
      const defaultDest: AgencyDest = planIntentRef.current ? "/app/settings" : "/app";
      navigateOnce(pendingDestRef.current ?? defaultDest);
    }
  }, [isLoaded, sessionLoaded, orgId, pendingOrgTask]);

  async function activateOrg(
    organizationId: string,
    dest: AgencyDest = "/app",
    alreadyLocked = false,
  ) {
    if (!alreadyLocked) {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError(null);
    }
    pendingDestRef.current = dest;
    try {
      const params = {
        organization: organizationId,
        navigate: async () => {
          navigateOnce(dest);
        },
      };
      const run = setActive ? setActive(params) : clerk.setActive(params);
      await withTimeout(Promise.resolve(run), ORG_ACTION_TIMEOUT_MS, "Activating agency");
      navigateOnce(dest);
    } catch (e) {
      console.error("setActive org", e);
      setError(e instanceof Error ? e.message : "Could not activate agency");
      pendingDestRef.current = null;
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function createAndContinue() {
    if (busyRef.current) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Agency name is required");
      return;
    }
    busyRef.current = true;
    pendingDestRef.current = "/onboarding";
    setBusy(true);
    setError(null);
    try {
      // Reuse already-created org if setActive timed out on a prior attempt for the same name
      let targetOrgId =
        createdOrg && createdOrg.name === trimmed ? createdOrg.id : null;
      if (!targetOrgId) {
        const org = await withTimeout(
          clerk.createOrganization({ name: trimmed }),
          ORG_ACTION_TIMEOUT_MS,
          "Creating agency",
        );
        targetOrgId = org.id;
        setCreatedOrg({ id: org.id, name: trimmed });
      }
      await activateOrg(targetOrgId, "/onboarding", true);
    } catch (e) {
      console.error("createOrganization", e);
      setError(e instanceof Error ? e.message : "Could not create agency");
      pendingDestRef.current = null;
      busyRef.current = false;
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void createAndContinue();
  }

  if (!isLoaded || !sessionLoaded) {
    return (
      <main className="min-h-dvh flex items-center justify-center text-[var(--color-mocha-subtext0)]">
        <p role="status" aria-live="polite">
          Loading account…
        </p>
      </main>
    );
  }

  if (!isSignedIn && !pendingOrgTask) {
    return (
      <AgencyShell subtitle="Sign in to select or create your agency. Client portal users skip this step.">
        <div className="mc-glass flex w-full flex-col items-stretch gap-3 rounded-[var(--radius-lg)] border border-[var(--color-mocha-surface1)] p-6">
          <h1 className="text-center text-lg font-semibold text-[var(--color-mocha-text)]">
            Sign in to continue
          </h1>
          <Button asChild className="min-h-[44px] w-full">
            <Link to="/sign-in" search={buildMarketingSearch(planIntent, attributionSource)}>
              Sign in
            </Link>
          </Button>
          <Link
            to="/"
            activeOptions={{ exact: true }}
            className="inline-flex min-h-[44px] items-center justify-center text-[13px] text-[var(--color-mocha-subtext0)]"
          >
            ← Back to home
          </Link>
        </div>
      </AgencyShell>
    );
  }

  if (orgId && !pendingOrgTask) {
    return (
      <AgencyShell subtitle={planIntent ? "Opening billing…" : "Opening cockpit…"}>
        <div className="mc-glass space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-mocha-surface1)] p-6 text-center">
          <h1 className="text-lg font-semibold text-[var(--color-mocha-text)]">
            Agency ready
          </h1>
          <Button
            className="min-h-[44px] w-full whitespace-normal h-auto py-2.5 text-center"
            onClick={() =>
              navigateOnce(pendingDestRef.current ?? (planIntent ? "/app/settings" : "/app"))
            }
            disabled={busy}
          >
            {planIntent ? "Continue to Billing" : "Open Cockpit"}
          </Button>
        </div>
      </AgencyShell>
    );
  }

  if (!needsAgency) {
    return (
      <AgencyShell>
        <div className="mc-glass space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-mocha-surface1)] p-6 text-center">
          <h1 className="text-lg font-semibold text-[var(--color-mocha-text)]">
            Continue to Mission Control
          </h1>
          <Button className="min-h-[44px] w-full" onClick={() => void navigate({ to: "/app" })}>
            Continue
          </Button>
        </div>
      </AgencyShell>
    );
  }

  const memberships = userMemberships?.data ?? [];

  return (
    <AgencyShell subtitle="Create or select an agency workspace to continue.">
      <div className="mc-glass w-full space-y-5 rounded-[var(--radius-lg)] border border-[var(--color-mocha-surface1)] p-6">
        <div className="text-center space-y-2">
          <h1 className="text-lg font-semibold text-[var(--color-mocha-text)]">
            Set up your agency
          </h1>
          <p className="text-sm text-[var(--color-mocha-subtext0)]">
            Enter a name for your workspace
          </p>
          {selectedPlanMeta ? (
            <p className="inline-block w-full rounded-2xl border border-[var(--color-brand-sky)]/40 bg-[var(--color-mocha-surface0)] px-3.5 py-2 text-[13px] leading-snug text-[var(--color-mocha-text)] sm:w-auto sm:rounded-full">
              Selected:{" "}
              <strong className="text-[var(--color-brand-sky)]">{selectedPlanMeta.label}</strong> (
              <span className="tabular-nums">${selectedPlanMeta.priceMonthly}</span>
              <span aria-hidden="true">/mo</span>
              <span className="sr-only"> per month</span>) — no card required yet
            </p>
          ) : null}
        </div>

        {orgsLoaded && memberships.length > 0 ? (
          <div className="space-y-2">
            <h2 className="text-xs font-medium uppercase tracking-wide text-[var(--color-mocha-subtext0)]">
              Your agencies
            </h2>
            <ul role="list" className="space-y-2">
              {memberships.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void activateOrg(
                        m.organization.id,
                        planIntentRef.current ? "/app/settings" : "/app",
                      )
                    }
                    className="min-h-[44px] w-full break-words rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2.5 text-left text-[14px] hover:border-[var(--color-brand-sky)] disabled:opacity-50"
                  >
                    {m.organization.name}
                  </button>
                </li>
              ))}
            </ul>
            <div className="relative py-2 text-center text-xs text-[var(--color-mocha-subtext0)]">
              <span className="bg-[var(--color-mocha-surface0)] px-2">or create new</span>
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" aria-busy={busy}>
          <div className="space-y-2 text-sm">
            <label
              htmlFor="agency-name"
              className="block text-[var(--color-mocha-subtext0)]"
            >
              Agency name
            </label>
            <Input
              id="agency-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameDirty(true);
                if (createdOrg && createdOrg.name !== e.target.value.trim()) {
                  setCreatedOrg(null);
                }
              }}
              disabled={busy}
              autoComplete="organization"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "select-agency-error" : undefined}
            />
          </div>

          <p
            id="select-agency-error"
            className={error ? "text-sm text-[var(--color-mocha-red)]" : "sr-only"}
            role="alert"
            aria-live="assertive"
          >
            {error ?? ""}
          </p>

          <Button
            type="submit"
            className="min-h-[44px] w-full whitespace-normal h-auto py-2.5 text-center"
            disabled={busy || !name.trim()}
            aria-busy={busy}
          >
            {busy ? "Setting up…" : "Continue"}
          </Button>
        </form>

        <div className="space-y-1 text-center text-[13px] text-[var(--color-mocha-subtext0)]">
          <p>
            Invited to a Client Portal?{" "}
            <Link
              to="/portal"
              className="inline-flex min-h-[44px] items-center text-[var(--color-brand-sky)] underline sm:min-h-0"
            >
              Open Client Portal
            </Link>
          </p>
          {user ? (
            <p className="break-all">
              Signed in as {user.primaryEmailAddress?.emailAddress}
              {" · "}
              <button
                type="button"
                className="inline-flex min-h-[44px] items-center text-[var(--color-brand-sky)] underline sm:min-h-0"
                onClick={() => {
                  markSigningOut(true);
                  void clerk.signOut({ redirectUrl: "/" }).catch(() => {
                    markSigningOut(false);
                  });
                }}
              >
                Sign out
              </button>
            </p>
          ) : null}
        </div>
      </div>
    </AgencyShell>
  );
}
