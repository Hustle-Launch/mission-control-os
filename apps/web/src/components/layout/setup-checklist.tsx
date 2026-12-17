import { useEffect, useState } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { Link, useLocation } from "@tanstack/react-router";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useMcAuth } from "@/lib/clerk-auth";
import { usePlanIntent } from "@/lib/use-plan-intent";
import { onboardingDoneStorageKey } from "@/routes/onboarding";
import { PLANS } from "../../../convex/lib/plans";

function checklistDismissKey(orgId: string) {
  return `mc.checklist.dismissed.${orgId}`;
}

/**
 * Dismissible setup checklist shown until core onboarding + billing activation are complete.
 * Reads localStorage strictly inside useEffect (SSR-safe), stays hidden on `/app/settings`
 * when checkout/plan params are active so it never competes with Stripe Checkout, and
 * preserves `?plan=` intent cleanly until a paid subscription is active or trialing.
 */
export function SetupChecklist() {
  const location = useLocation();
  const { orgId, userId, isLoaded, isSignedIn } = useMcAuth();
  const { isAuthenticated } = useConvexAuth();
  const [loadedOrgId, setLoadedOrgId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [localOnboardingDone, setLocalOnboardingDone] = useState(false);

  // Hook MUST stay above all early returns and rehydrate across org/route transitions
  const { planIntent } = usePlanIntent({
    urlPlan: null,
    rehydrateDeps: [isLoaded, isSignedIn, userId, orgId, location.pathname],
  });

  useEffect(() => {
    if (!orgId) {
      setDismissed(false);
      setLocalOnboardingDone(false);
      setLoadedOrgId(null);
      return;
    }
    try {
      setDismissed(window.localStorage.getItem(checklistDismissKey(orgId)) === "1");
      setLocalOnboardingDone(window.localStorage.getItem(onboardingDoneStorageKey(orgId)) === "1");
    } catch {
      setDismissed(false);
      setLocalOnboardingDone(false);
    }
    setLoadedOrgId(orgId);
  }, [orgId]);

  const routeSearch = (location.search ?? {}) as Record<string, unknown>;
  const isSettingsCheckoutFocus =
    location.pathname.replace(/\/$/, "") === "/app/settings" &&
    (Boolean(routeSearch.plan) || routeSearch.billing === "success");

  const prefsLoaded = Boolean(orgId) && loadedOrgId === orgId;
  const shouldLoadCore = Boolean(
    isLoaded &&
      isAuthenticated &&
      orgId &&
      prefsLoaded &&
      !dismissed &&
      !isSettingsCheckoutFocus,
  );

  const agency = useQuery(api.agencies.getMine, shouldLoadCore ? {} : "skip");
  const billing = useQuery(api.billing.getMine, shouldLoadCore ? {} : "skip");

  const step = agency?.onboardingStep ?? 0;
  const onboardingComplete = step >= 8 || (step >= 7 && localOnboardingDone);
  // Treat only active/trialing as paid so past_due/unpaid orgs keep billing attention visible
  const hasPaidPlan = Boolean(
    billing?.plan &&
      (billing.status === "active" || billing.status === "trialing"),
  );
  const checklistAllCoreDone = onboardingComplete && hasPaidPlan;

  const shouldFetchDetails = Boolean(
    shouldLoadCore && agency && billing !== undefined && !checklistAllCoreDone,
  );

  const clients = useQuery(api.clients.list, shouldFetchDetails ? {} : "skip");
  const selfClientId = clients?.find((c) => c.isSelf)?.id;
  const selfSites = useQuery(
    api.hierarchy.listSitesForClient,
    shouldFetchDetails && selfClientId
      ? { clientId: selfClientId as Id<"clients"> }
      : "skip",
  );
  const projects = useQuery(api.tasks.listProjects, shouldFetchDetails ? {} : "skip");
  const summary = useQuery(api.dashboard.summary, shouldFetchDetails ? {} : "skip");
  const connections = useQuery(api.connections.list, shouldFetchDetails ? {} : "skip");

  if (!isLoaded || !orgId || !prefsLoaded || dismissed || isSettingsCheckoutFocus) return null;
  if (agency === undefined || agency === null) return null;
  if (billing === undefined) return null;
  if (checklistAllCoreDone) return null;
  if (clients === undefined) return null;

  const self = clients.find((c) => c.isSelf);
  const pendingPlan = hasPaidPlan ? null : planIntent;
  const pendingPlanMeta = pendingPlan ? PLANS[pendingPlan] : null;
  const hasRunAudit = (summary?.openFindings ?? 0) > 0 || (summary?.queuedCrawls ?? 0) > 0;
  const needsSiteBeforeAudit = Boolean(selfSites && selfSites.length === 0 && !hasRunAudit);

  type ChecklistItem =
    | {
        id: string;
        label: string;
        done: boolean;
        to: "/onboarding" | "/app/settings";
        search?: { plan?: typeof pendingPlan extends infer P ? Exclude<P, null> : never };
      }
    | {
        id: string;
        label: string;
        done: boolean;
        to: "/app/clients" | "/app/audit" | "/app/tasks" | "/app/connections";
      };

  const planSearch = pendingPlan ? { plan: pendingPlan } : undefined;

  const allItems: ReadonlyArray<ChecklistItem> = [
    {
      id: "self",
      label: "Self Client ready",
      done: Boolean(self),
      to: "/app/clients",
    },
    {
      id: "onboarding",
      label: "Complete workspace setup",
      done: onboardingComplete,
      to: "/onboarding",
      search: planSearch,
    },
    needsSiteBeforeAudit
      ? {
          id: "audit",
          label: "Add your site URL, then run sample audit (demo)",
          done: false,
          to: "/onboarding",
          search: planSearch,
        }
      : {
          id: "audit",
          label: "Run sample audit (demo)",
          done: hasRunAudit,
          to: "/app/audit",
        },
    {
      id: "plan",
      label: pendingPlanMeta
        ? `Activate ${pendingPlanMeta.label} ($${pendingPlanMeta.priceMonthly}/mo)`
        : "Choose an agency plan",
      done: hasPaidPlan,
      to: "/app/settings",
      search: planSearch,
    },
    {
      id: "project",
      label: "First project (optional)",
      done: (projects?.length ?? 0) > 0,
      to: "/app/tasks",
    },
    {
      id: "connect",
      label: "Connected account (optional)",
      done: (connections?.length ?? 0) > 0,
      to: "/app/connections",
    },
  ];

  const doneCount = allItems.filter((i) => i.done).length;
  const nextStep = allItems.find((i) => !i.done) ?? null;
  const progressPct = Math.round((doneCount / allItems.length) * 100);

  function handleDismiss() {
    setDismissed(true);
    if (orgId) {
      try {
        window.localStorage.setItem(checklistDismissKey(orgId), "1");
      } catch {
        /* ignore */
      }
    }
  }

  return (
    <section
      aria-label="Workspace setup checklist"
      className="mc-glass mb-6 px-4 py-3.5 rounded-[var(--radius-md)] border border-[var(--color-mocha-surface1)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <p className="text-[14px] font-semibold text-[var(--color-brand-sky)]">
            Workspace setup
          </p>
          <span className="text-[12px] text-[var(--color-mocha-subtext0)] tabular-nums">
            {doneCount}/{allItems.length} complete
          </span>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="inline-flex min-h-[44px] items-center px-2 text-[13px] text-[var(--color-mocha-subtext0)] hover:text-[var(--color-mocha-text)] underline sm:min-h-[32px]"
        >
          Dismiss
        </button>
      </div>

      <div
        role="progressbar"
        aria-label="Workspace setup progress"
        aria-valuenow={doneCount}
        aria-valuemin={0}
        aria-valuemax={allItems.length}
        className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-mocha-surface0)]"
      >
        <div
          className="h-full rounded-full bg-[var(--color-brand-sky)] transition-all"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <ul className="flex flex-wrap gap-2">
        {allItems.map((item) => {
          const isNext = nextStep?.id === item.id;
          const pillClass = `inline-flex min-h-[44px] items-center gap-1.5 text-[13px] px-3 py-1.5 rounded-full border transition-colors sm:min-h-[34px] ${
            item.done
              ? "border-[var(--color-mocha-green)]/70 text-[var(--color-mocha-green)]"
              : isNext
                ? "mc-neon-border bg-[color-mix(in_oklab,var(--color-brand-sky)_12%,transparent)] text-[var(--color-mocha-text)] font-medium"
                : "border-[var(--color-mocha-surface1)] text-[var(--color-mocha-subtext0)] hover:text-[var(--color-brand-sky)]"
          }`;

          const content = (
            <>
              <span className="sr-only">
                {item.done ? "Completed: " : isNext ? "Next step: " : "Pending: "}
              </span>
              <span aria-hidden="true">{item.done ? "✓" : isNext ? "→" : "○"}</span>
              <span>{item.label}</span>
            </>
          );

          return (
            <li key={item.id}>
              {item.to === "/onboarding" || item.to === "/app/settings" ? (
                <Link to={item.to} search={item.search ?? {}} className={pillClass}>
                  {content}
                </Link>
              ) : (
                <Link to={item.to} className={pillClass}>
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
