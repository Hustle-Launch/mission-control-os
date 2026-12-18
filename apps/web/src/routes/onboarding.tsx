import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { useOrganization } from "@clerk/tanstack-react-start";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { AgencyGate, useIsAgencyAdmin } from "@/lib/auth-guards";
import { AgencyBootstrap } from "@/components/layout/agency-bootstrap";
import { CockpitShell } from "@/components/layout/cockpit-shell";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/mc/card";
import { Input } from "@/components/mc/input";
import { useMcAuth } from "@/lib/clerk-auth";
import {
  buildMarketingSearch,
  getPlanAttributionLabel,
  validatePlanSearch,
} from "@/lib/plan-intent";
import { usePlanIntent } from "@/lib/use-plan-intent";
import { privatePageHead } from "@/lib/seo";
import { PLANS, resolvePlanSeats } from "../../convex/lib/plans";
import {
  clampOnboardingStep,
  ONBOARDING_DONE_STEP,
  planOnboardingTransition,
  resolveAgencyNameDraft,
  validateSiteOriginUrl,
} from "@/lib/onboarding-logic";

export const Route = createFileRoute("/onboarding")({
  validateSearch: validatePlanSearch,
  head: () => privatePageHead("Agency Onboarding"),
  component: () => (
    <AgencyGate>
      <AgencyBootstrap>
        <Onboarding />
      </AgencyBootstrap>
    </AgencyGate>
  ),
});

const STEPS = [
  "Agency profile",
  "Self Client",
  "Invite team",
  "Sending domain",
  "Primary site",
  "Connect channels",
  "First project",
  "Run first audit",
] as const;

export function onboardingDoneStorageKey(orgId: string) {
  return `mc.onboarding.done.${orgId}`;
}

function Onboarding() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { isLoaded, isSignedIn, userId, orgId } = useMcAuth();
  const isAdmin = useIsAgencyAdmin();
  const { isAuthenticated } = useConvexAuth();
  const { organization } = useOrganization();

  const prevOrgIdRef = useRef<string | null | undefined>(orgId);
  const strippedOrgRef = useRef<string | null>(null);
  const hasOrgSearchParams = Boolean(search.plan || search.src);
  const isOrgSwitching = Boolean(
    prevOrgIdRef.current && orgId && prevOrgIdRef.current !== orgId,
  );
  const { planIntent, attributionSource, clear: clearPlan } = usePlanIntent({
    urlPlan: search.plan,
    urlSrc: search.src,
    suppressed: isOrgSwitching,
    rehydrateDeps: [isLoaded, isSignedIn, userId, orgId],
  });

  useEffect(() => {
    if (isOrgSwitching) {
      clearPlan();
      if (hasOrgSearchParams) {
        if (strippedOrgRef.current !== orgId) {
          strippedOrgRef.current = orgId ?? null;
          void navigate({ to: "/onboarding", search: {}, replace: true });
        }
        return;
      }
    }
    strippedOrgRef.current = null;
    prevOrgIdRef.current = orgId;
  }, [orgId, isOrgSwitching, hasOrgSearchParams, clearPlan, navigate]);

  const selectedPlanMeta = planIntent ? PLANS[planIntent] : null;
  const attributionLabel = getPlanAttributionLabel(attributionSource);

  const canQuery = isAuthenticated && Boolean(orgId);
  const agency = useQuery(api.agencies.getMine, canQuery ? {} : "skip");
  const billing = useQuery(api.billing.getMine, canQuery ? {} : "skip");
  const clients = useQuery(api.clients.list, canQuery ? {} : "skip");
  const currentSeatLimit = resolvePlanSeats(billing?.plan, billing?.status);
  const hasPaidPlan = Boolean(
    billing?.plan && (billing.status === "active" || billing.status === "trialing"),
  );
  const selfClient = clients?.find((c) => c.isSelf);
  const selfLocations = useQuery(
    api.hierarchy.listLocations,
    canQuery && selfClient ? { clientId: selfClient.id as Id<"clients"> } : "skip",
  );
  const selfSites = useQuery(
    api.hierarchy.listSitesForClient,
    canQuery && selfClient ? { clientId: selfClient.id as Id<"clients"> } : "skip",
  );
  const selfProjects = useQuery(
    api.tasks.listProjects,
    canQuery && selfClient ? { clientId: selfClient.id as Id<"clients"> } : "skip",
  );
  const presence = useQuery(api.schedules.agentOnline, canQuery ? {} : "skip");

  const ensure = useMutation(api.agencies.ensureMine);
  const setStepRemote = useMutation(api.agencies.setOnboardingStep);
  const provisionDomain = useAction(api.email.provisionDomain);
  const addLocation = useMutation(api.hierarchy.addLocation);
  const addSite = useMutation(api.hierarchy.addSite);
  const addProject = useMutation(api.tasks.addProject);

  const hydratedAgencyRef = useRef<string | null>(null);
  const [step, setStep] = useState(0);
  const [agencyName, setAgencyName] = useState(organization?.name ?? "My Agency");
  const [nameDirty, setNameDirty] = useState(false);
  const [domain, setDomain] = useState("");
  const [siteOrigin, setSiteOrigin] = useState("");
  const [projectName, setProjectName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Reset form drafts and hydration cursor if active organization switches
  useEffect(() => {
    setNameDirty(false);
    setDomain("");
    setSiteOrigin("");
    setProjectName("");
    setError(null);
    setStatusNote(null);
    hydratedAgencyRef.current = null;
  }, [orgId]);

  // Hydrate onboarding step once per agency
  useEffect(() => {
    if (!agency) return;
    const id = String(agency._id);
    if (hydratedAgencyRef.current !== id) {
      hydratedAgencyRef.current = id;
      setStep(clampOnboardingStep(agency.onboardingStep));
    }
  }, [agency]);

  // Sync default agency name until user starts editing
  useEffect(() => {
    setAgencyName((prev) =>
      resolveAgencyNameDraft({
        dirty: nameDirty,
        current: prev,
        agencyName: agency?.name,
        orgName: organization?.name,
      }),
    );
  }, [nameDirty, agency?.name, organization?.name]);

  async function persistStepRemote(targetStep: number) {
    if (!isAdmin) return;
    if (!agency) {
      await ensure({ name: agencyName.trim() || undefined });
    }
    try {
      await setStepRemote({ step: targetStep });
    } catch (e) {
      // Production Convex redacts plain Error messages to "Server Error", so never
      // rely on regex matching error text. If finishing with step=8 fails (e.g.
      // deployment skew while prod Convex still caps at 7), fall back to step=7.
      if (targetStep === ONBOARDING_DONE_STEP) {
        await setStepRemote({ step: 7 });
        return;
      }
      throw e;
    }
  }

  async function runStep(kind: "save" | "skip") {
    if (saving) return;
    setError(null);
    setStatusNote(null);

    const plan = planOnboardingTransition({
      step,
      kind,
      isAdmin,
      agencyName,
      domain,
      siteOrigin,
      projectName,
    });

    if (plan.validationError) {
      setError(plan.validationError);
      return;
    }

    setSaving(true);
    try {
      if (plan.shouldPersistAgencyName) {
        await ensure({ name: agencyName.trim() });
      }

      if (plan.shouldProvisionDomain) {
        try {
          const res = await provisionDomain({ domain: domain.trim() });
          setStatusNote(
            res.mock
              ? `Saved sending domain ${res.domain} in preview mode. Configure DNS records in Email & Domains when ready.`
              : `Registered sending domain ${res.domain}. Verify your DNS records in Email & Domains.`,
          );
        } catch (e) {
          setError(
            e instanceof Error
              ? `Sending domain could not be registered: ${e.message}. You can fix it or click Skip.`
              : "Sending domain could not be registered. You can fix it or click Skip.",
          );
          setSaving(false);
          return;
        }
      }

      if (plan.shouldCreateSite) {
        if (!selfClient || selfSites === undefined || selfLocations === undefined) {
          setError("Your Self Client workspace is still loading. Wait a moment and try again.");
          setSaving(false);
          return;
        }
        const validated = validateSiteOriginUrl(siteOrigin);
        if (!validated.ok) {
          setError(validated.error);
          setSaving(false);
          return;
        }
        const alreadyHasSite = selfSites.some(
          (s) => s.origin.replace(/\/$/, "").toLowerCase() === validated.origin.toLowerCase(),
        );
        if (!alreadyHasSite) {
          const existingPrimary = selfLocations.find(
            (l) => l.name.toLowerCase() === "primary",
          );
          const locationId = existingPrimary
            ? (existingPrimary.id as Id<"locations">)
            : (
                await addLocation({
                  clientId: selfClient.id as Id<"clients">,
                  name: "Primary",
                })
              ).id;
          await addSite({
            locationId: locationId as Id<"locations">,
            origin: validated.origin,
          });
          setStatusNote(`Added ${validated.origin} under your Self Client.`);
        } else {
          setStatusNote(`${validated.origin} is already added to your workspace.`);
        }
      }

      if (plan.shouldCreateProject) {
        if (!selfClient || selfProjects === undefined) {
          setError("Your Self Client workspace is still loading. Wait a moment and try again.");
          setSaving(false);
          return;
        }
        const trimmedProject = projectName.trim();
        const duplicate = selfProjects.some(
          (p) => p.name.toLowerCase() === trimmedProject.toLowerCase(),
        );
        if (!duplicate) {
          await addProject({
            clientId: selfClient.id as Id<"clients">,
            name: trimmedProject,
          });
          setStatusNote(`Created project "${trimmedProject}".`);
        } else {
          setStatusNote(`Project "${trimmedProject}" already exists.`);
        }
      }

      if (plan.remoteStep !== null) {
        await persistStepRemote(plan.remoteStep);
      }
      setStep(plan.nextStep);
    } catch (e) {
      console.error("onboarding step", e);
      setError(e instanceof Error ? e.message : "Could not save onboarding progress.");
    } finally {
      setSaving(false);
    }
  }

  async function finishOnboarding(destination: "/app" | "/app/settings") {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      if (isAdmin) {
        await persistStepRemote(ONBOARDING_DONE_STEP);
      }
      if (orgId && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(onboardingDoneStorageKey(orgId), "1");
        } catch {
          /* ignore storage quota errors */
        }
      }
      if (destination === "/app/settings") {
        await navigate({
          to: "/app/settings",
          search: buildMarketingSearch(planIntent, attributionSource),
        });
      } else {
        await navigate({ to: destination });
      }
    } catch (e) {
      console.error("finish onboarding", e);
      setError(e instanceof Error ? e.message : "Could not complete onboarding.");
    } finally {
      setSaving(false);
    }
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step < STEPS.length - 1) {
      void runStep("save");
    } else {
      void finishOnboarding(planIntent ? "/app/settings" : "/app");
    }
  }

  return (
    <CockpitShell title="Agency Onboarding">
      <p className="mb-4 max-w-[44rem] text-[14px] leading-relaxed text-[var(--color-mocha-subtext0)] sm:mb-6">
        Set up your workspace in a few quick steps.{" "}
        <strong className="text-[var(--color-brand-sky)]">Your agency is your first Client</strong>{" "}
        so you can explore technical SEO audits, CRM pipelines, and delivery projects right away.
      </p>

      {selectedPlanMeta && isAdmin ? (
        <div className="mb-4 max-w-[44rem] flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-brand-sky)]/40 bg-[var(--color-mocha-surface0)] px-3.5 py-2.5 text-[13px] text-[var(--color-mocha-text)] sm:mb-6">
          <p className="min-w-0">
            Selected:{" "}
            <strong className="text-[var(--color-brand-sky)]">{selectedPlanMeta.label}</strong> (
            <span className="tabular-nums">${selectedPlanMeta.priceMonthly}</span>
            <span aria-hidden="true">/mo</span>
            <span className="sr-only"> per month</span> · up to {selectedPlanMeta.seats} seats)
            {attributionLabel ? (
              <span className="text-[var(--color-mocha-subtext0)]">
                {" "}
                · From {attributionLabel}
              </span>
            ) : null}
          </p>
          <button
            type="button"
            disabled={saving}
            aria-busy={saving}
            onClick={() =>
              void navigate({
                to: "/app/settings",
                search: buildMarketingSearch(planIntent, attributionSource),
              })
            }
            className="inline-flex min-h-[44px] items-center text-[13px] font-medium text-[var(--color-brand-sky)] underline underline-offset-4 hover:text-[var(--color-mocha-text)] disabled:opacity-50 sm:min-h-[36px]"
          >
            Skip setup → {selectedPlanMeta.label} billing
          </button>
        </div>
      ) : null}

      {!isAdmin ? (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 max-w-[36rem] rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-4 py-3 text-[13px] text-[var(--color-mocha-subtext1)]"
        >
          You are signed in as an Agency Member. Agency profile, sending domains, and shared
          onboarding progress are managed by Admins — you can still walk through every step and
          enter the cockpit anytime.
        </div>
      ) : null}

      {/* Compact mobile progress indicator so the step card & primary CTA sit above the fold on 375px */}
      <div className="mb-5 space-y-2 sm:hidden">
        <div className="flex items-center justify-between gap-2 text-[13px] text-[var(--color-mocha-subtext1)]">
          <p className="font-medium">
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </p>
          <span className="tabular-nums text-[12px] text-[var(--color-brand-sky)]">
            {Math.round(((step + 1) / STEPS.length) * 100)}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Onboarding progress"
          aria-valuenow={step + 1}
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-mocha-surface0)]"
        >
          <div
            className="h-full rounded-full bg-[var(--color-brand-sky)] transition-all"
            style={{ width: `${Math.round(((step + 1) / STEPS.length) * 100)}%` }}
          />
        </div>
      </div>

      <ol aria-label="Onboarding steps" className="mb-8 hidden flex-wrap gap-2 sm:flex">
        {STEPS.map((label, i) => {
          const state = i === step ? "current" : i < step ? "completed" : "upcoming";
          return (
            <li
              key={label}
              aria-current={state === "current" ? "step" : undefined}
              className={`rounded-full border px-3 py-1.5 text-[13px] ${
                state === "current"
                  ? "mc-neon-border text-[var(--color-brand-sky)]"
                  : state === "completed"
                    ? "border-[var(--color-mocha-green)] text-[var(--color-mocha-green)]"
                    : "border-[var(--color-mocha-surface1)] text-[var(--color-mocha-subtext0)]"
              }`}
            >
              <span className="sr-only">
                {state === "current"
                  ? "Current step: "
                  : state === "completed"
                    ? "Completed step: "
                    : "Upcoming step: "}
              </span>
              {i + 1}. {label}
            </li>
          );
        })}
      </ol>

      <Card className="max-w-[36rem]">
        <CardHeader>
          <h2 className="text-lg font-semibold text-[var(--color-mocha-text)]">
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </h2>
          <CardDescription>
            {step === 0 && "Confirm the name displayed across your agency cockpit and client invites."}
            {step === 1 && "Your agency automatically receives a Self Client record for internal audits and projects."}
            {step === 2 && "Invite teammates as Admins or Members from the organization menu in the top bar."}
            {step === 3 && "Optional: register a custom sending domain for branded agency and client emails."}
            {step === 4 && "Optional: add your agency's main website so you can run your first technical audit."}
            {step === 5 && "Connect social and messaging channels whenever you're ready."}
            {step === 6 && "Optional: create your first delivery project under your Self Client."}
            {step === 7 && "You're ready to enter the cockpit, queue a site audit, or choose a billing plan."}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleFormSubmit} className="space-y-4" aria-busy={saving}>
            {step === 0 && (
              <div className="space-y-2 text-sm">
                <label
                  htmlFor="onboarding-agency-name"
                  className="block text-[var(--color-mocha-subtext1)]"
                >
                  Agency name
                </label>
                <Input
                  id="onboarding-agency-name"
                  value={agencyName}
                  disabled={saving || !isAdmin}
                  onChange={(e) => {
                    setAgencyName(e.target.value);
                    setNameDirty(true);
                  }}
                />
                {!isAdmin ? (
                  <p className="text-xs text-[var(--color-mocha-subtext0)]">
                    Only Agency Admins can rename the agency workspace.
                  </p>
                ) : null}
              </div>
            )}

            {step === 1 && (
              <p className="text-sm leading-relaxed text-[var(--color-mocha-subtext1)]">
                Self Client: <strong>{selfClient?.name ?? agencyName}</strong> is ready with its own
                CRM workspace, site hierarchy, and project list. You can add external clients
                anytime under{" "}
                <Link to="/app/clients" className="underline">
                  Clients
                </Link>
                .
              </p>
            )}

            {step === 2 && (
              <div className="space-y-3 text-[14px] leading-relaxed text-[var(--color-mocha-subtext1)]">
                <p>
                  Open the organization switcher in the header → <strong>Manage</strong> →{" "}
                  <strong>Members</strong> to invite teammates. External client contacts are invited
                  separately from{" "}
                  <Link to="/app/portal" className="underline">
                    Portal
                  </Link>{" "}
                  and stay outside your staff organization.
                </p>
                <p className="rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)]/70 px-3 py-2 text-[13px] text-[var(--color-mocha-subtext0)]">
                  Your workspace includes up to {currentSeatLimit} seats (active staff + pending
                  invites). External Client Portal users do not count toward staff seats.
                  {isAdmin && !hasPaidPlan && selectedPlanMeta && selectedPlanMeta.seats > currentSeatLimit && planIntent ? (
                    <>
                      {" "}
                      <Link
                        to="/app/settings"
                        search={buildMarketingSearch(planIntent, attributionSource)}
                        className="text-[var(--color-brand-sky)] underline underline-offset-2"
                      >
                        {selectedPlanMeta.label} includes {selectedPlanMeta.seats} seats →
                      </Link>
                    </>
                  ) : isAdmin && !hasPaidPlan && !selectedPlanMeta ? (
                    <>
                      {" "}
                      <Link
                        to="/app/settings"
                        search={buildMarketingSearch("pro", attributionSource)}
                        className="text-[var(--color-brand-sky)] underline underline-offset-2"
                      >
                        {PLANS.pro.label} includes {PLANS.pro.seats} seats →
                      </Link>
                    </>
                  ) : null}
                </p>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-2 text-sm">
                <label
                  htmlFor="onboarding-domain"
                  className="block text-[var(--color-mocha-subtext1)]"
                >
                  Sending domain (optional)
                </label>
                <Input
                  id="onboarding-domain"
                  value={domain}
                  disabled={saving || !isAdmin}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="mail.youragency.com"
                />
                <p className="text-xs text-[var(--color-mocha-subtext0)]">
                  {isAdmin
                    ? "Leave blank to skip for now, or enter your subdomain to generate SPF/DKIM DNS records."
                    : "Admin role required to provision sending domains. Click Continue or Skip to proceed."}
                </p>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-2 text-sm">
                <label
                  htmlFor="onboarding-site-origin"
                  className="block text-[var(--color-mocha-subtext1)]"
                >
                  Primary website URL (optional)
                </label>
                <Input
                  id="onboarding-site-origin"
                  value={siteOrigin}
                  disabled={saving}
                  onChange={(e) => setSiteOrigin(e.target.value)}
                  placeholder="https://youragency.com"
                />
                <p className="text-xs text-[var(--color-mocha-subtext0)]">
                  Creates a Primary location and site under your Self Client so you can queue a
                  technical SEO crawl immediately.
                </p>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-3 text-sm text-[var(--color-mocha-subtext1)]">
                <p className="leading-relaxed">
                  Connect Google Business Profile, social accounts, or webhooks to automate client
                  reporting and social publishing. You can configure these at any time.
                </p>
                <Button asChild variant="secondary" size="sm" className="min-h-[44px]">
                  <Link to="/app/connections">Open Connections</Link>
                </Button>
              </div>
            )}

            {step === 6 && (
              <div className="space-y-2 text-sm">
                <label
                  htmlFor="onboarding-project-name"
                  className="block text-[var(--color-mocha-subtext1)]"
                >
                  First project name (optional)
                </label>
                <Input
                  id="onboarding-project-name"
                  value={projectName}
                  disabled={saving}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Q1 Technical SEO Overhaul"
                />
                <p className="text-xs text-[var(--color-mocha-subtext0)]">
                  Adds a delivery project under your Self Client so tasks promoted from audits have
                  a home.
                </p>
              </div>
            )}

            {step === 7 && (
              <div className="space-y-3 text-[14px] text-[var(--color-mocha-subtext1)]">
                <p className="leading-relaxed">
                  Local Crawler Agent status:{" "}
                  <strong
                    className={
                      presence?.online
                        ? "text-[var(--color-mocha-green)]"
                        : "text-[var(--color-mocha-peach)]"
                    }
                  >
                    {presence?.online ? "Online" : "Not paired yet"}
                  </strong>
                  . You can preview issue clusters right away with{" "}
                  <strong>Run sample audit (demo)</strong> in the Audit workspace, or pair the
                  companion desktop agent later for live local site crawls.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="secondary" size="sm" className="min-h-[44px]">
                    <Link to="/app/audit">Open Audit &amp; run sample demo</Link>
                  </Button>
                </div>
              </div>
            )}

            <p
              role="status"
              aria-live="polite"
              className={statusNote ? "text-xs text-[var(--color-mocha-green)]" : "sr-only"}
            >
              {statusNote ?? ""}
            </p>

            <p
              role="alert"
              aria-live="assertive"
              className={error ? "text-sm text-[var(--color-mocha-red)]" : "sr-only"}
            >
              {error ?? ""}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                className="min-h-[44px]"
                disabled={step === 0 || saving}
                onClick={() => {
                  setError(null);
                  setStatusNote(null);
                  setStep((s) => Math.max(0, s - 1));
                }}
              >
                Back
              </Button>

              {step < STEPS.length - 1 ? (
                <>
                  <Button
                    type="submit"
                    className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                    disabled={saving}
                    aria-busy={saving}
                  >
                    {saving ? "Saving…" : "Save & Continue"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-[44px]"
                    disabled={saving}
                    onClick={() => void runStep("skip")}
                  >
                    Skip
                  </Button>
                </>
              ) : selectedPlanMeta ? (
                <>
                  <Button
                    type="submit"
                    className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                    disabled={saving}
                    aria-busy={saving}
                  >
                    {saving
                      ? "Opening billing…"
                      : `Continue to ${selectedPlanMeta.label} billing`}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                    disabled={saving}
                    onClick={() => void finishOnboarding("/app")}
                  >
                    Enter Cockpit
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="submit"
                    className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                    disabled={saving}
                    aria-busy={saving}
                  >
                    {saving ? "Finishing…" : "Enter Cockpit"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                    disabled={saving}
                    onClick={() => void finishOnboarding("/app/settings")}
                  >
                    Choose a plan
                  </Button>
                </>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {!selectedPlanMeta &&
      attributionLabel &&
      isAdmin &&
      billing !== undefined &&
      !hasPaidPlan ? (
        <div className="mt-4 max-w-[36rem] flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)]/60 px-3.5 py-2 text-[13px] text-[var(--color-mocha-subtext1)]">
          <p className="min-w-0">
            Arrived from <strong className="text-[var(--color-mocha-text)]">{attributionLabel}</strong>{" "}
            · All modules included on flat plans.
          </p>
          <Link
            to="/app/settings"
            search={buildMarketingSearch(null, attributionSource)}
            className="inline-flex min-h-[44px] shrink-0 whitespace-nowrap items-center font-medium text-[var(--color-brand-sky)] underline underline-offset-4 hover:text-[var(--color-mocha-text)] sm:min-h-[36px]"
          >
            Review plans →
          </Link>
        </div>
      ) : null}
    </CockpitShell>
  );
}
