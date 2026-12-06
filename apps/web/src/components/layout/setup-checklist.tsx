import { useEffect, useState } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { Link } from "@tanstack/react-router";
import { api } from "../../../convex/_generated/api";
import { useMcAuth } from "@/lib/clerk-auth";
import { onboardingDoneStorageKey } from "@/routes/onboarding";

function checklistDismissKey(orgId: string) {
  return `mc.checklist.dismissed.${orgId}`;
}

/**
 * Dismissible setup checklist shown until core onboarding steps are complete.
 * Reads localStorage strictly inside useEffect (SSR-safe) and skips secondary
 * queries once dismissed or completed.
 */
export function SetupChecklist() {
  const { orgId, isLoaded } = useMcAuth();
  const { isAuthenticated } = useConvexAuth();
  const [loadedOrgId, setLoadedOrgId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [localOnboardingDone, setLocalOnboardingDone] = useState(false);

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

  const prefsLoaded = Boolean(orgId) && loadedOrgId === orgId;
  const agency = useQuery(
    api.agencies.getMine,
    isLoaded && isAuthenticated && orgId && prefsLoaded && !dismissed ? {} : "skip",
  );

  const step = agency?.onboardingStep ?? 0;
  const onboardingComplete = step >= 8 || (step >= 7 && localOnboardingDone);
  const shouldFetchDetails = Boolean(
    isLoaded && isAuthenticated && orgId && prefsLoaded && !dismissed && agency && !onboardingComplete,
  );

  const clients = useQuery(api.clients.list, shouldFetchDetails ? {} : "skip");
  const domains = useQuery(api.email.listDomains, shouldFetchDetails ? {} : "skip");
  const connections = useQuery(api.connections.list, shouldFetchDetails ? {} : "skip");
  const projects = useQuery(api.tasks.listProjects, shouldFetchDetails ? {} : "skip");
  const billing = useQuery(api.billing.getMine, shouldFetchDetails ? {} : "skip");

  if (!isLoaded || !orgId || !prefsLoaded || dismissed) return null;
  if (agency === undefined || agency === null) return null;
  if (onboardingComplete) return null;
  if (clients === undefined) return null;

  const self = clients.find((c) => c.isSelf);

  const requiredItems = [
    {
      id: "agency",
      label: "Agency profile",
      done: Boolean(agency),
      to: "/onboarding",
    },
    {
      id: "self",
      label: "Self Client ready",
      done: Boolean(self),
      to: "/app/clients",
    },
    {
      id: "onboarding",
      label: "Complete setup",
      done: onboardingComplete,
      to: "/onboarding",
    },
  ] as const;

  const optionalItems = [
    {
      id: "plan",
      label: "Choose a plan",
      done: Boolean(billing?.plan && billing.status !== "canceled" && billing.status !== "none"),
      to: "/app/settings",
    },
    {
      id: "project",
      label: "First project (optional)",
      done: (projects?.length ?? 0) > 0,
      to: "/app/tasks",
    },
    {
      id: "email",
      label: "Sending domain (optional)",
      done: (domains?.length ?? 0) > 0,
      to: "/app/email",
    },
    {
      id: "connect",
      label: "Connected account (optional)",
      done: (connections?.length ?? 0) > 0,
      to: "/app/connections",
    },
  ] as const;

  const requiredRemaining = requiredItems.filter((i) => !i.done);
  if (requiredRemaining.length === 0) return null;

  const allItems = [...requiredItems, ...optionalItems];
  const doneCount = allItems.filter((i) => i.done).length;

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
      className="mc-glass mx-4 mb-4 px-4 py-3 rounded-[var(--radius-md)] border border-[var(--color-mocha-surface1)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-3">
          <p className="text-sm font-medium text-[var(--color-brand-sky)]">Setup checklist</p>
          <span className="text-xs text-[var(--color-mocha-subtext0)]">
            {doneCount}/{allItems.length} complete
          </span>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="text-xs text-[var(--color-mocha-subtext0)] hover:text-[var(--color-mocha-text)] underline"
        >
          Dismiss
        </button>
      </div>
      <ul className="flex flex-wrap gap-2">
        {allItems.map((i) => (
          <li key={i.id}>
            <Link
              to={i.to}
              className={`inline-block text-xs px-2.5 py-1 rounded-full border ${
                i.done
                  ? "border-[var(--color-mocha-green)] text-[var(--color-mocha-green)]"
                  : "border-[var(--color-mocha-surface1)] text-[var(--color-mocha-subtext0)] hover:text-[var(--color-brand-sky)]"
              }`}
            >
              <span aria-hidden="true">{i.done ? "✓" : "○"}</span> {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
