import { createFileRoute, Link } from "@tanstack/react-router";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { UserButton, useUser } from "@clerk/tanstack-react-start";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { PortalGate } from "@/lib/auth-guards";
import { Card, CardDescription, CardHeader, CardTitle, CardContent } from "@/components/mc/card";
import { Button } from "@/components/mc/button";
import { LogoLockup } from "@/components/mc/logo";
import { Sparkline } from "@/components/mc/chart";
import { createMcColumnHelper, DataTable } from "@/components/mc/data-table";
import { downloadCsv } from "@/lib/export-csv";
import { privatePageHead } from "@/lib/seo";
import { useEffect, useMemo, useState } from "react";

export const Route = createFileRoute("/portal")({
  head: () => privatePageHead("Client Portal"),
  component: () => (
    <PortalGate>
      <ClientPortalHome />
    </PortalGate>
  ),
});

function ClientPortalHome() {
  const { isAuthenticated } = useConvexAuth();
  const { user } = useUser();
  const grants = useQuery(api.portal.myGrants, isAuthenticated ? {} : "skip");
  const claim = useMutation(api.portal.claimInvite);

  const [clientId, setClientId] = useState<string>("");
  const [siteId, setSiteId] = useState<string>("");
  const [checkingInvites, setCheckingInvites] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    void claim({}).catch(() => {});
  }, [isAuthenticated, claim]);

  useEffect(() => {
    if (!grants) return;
    if (!clientId || !grants.some((g) => g.clientId === clientId)) {
      setClientId(grants[0]?.clientId ?? "");
      setSiteId("");
    }
  }, [grants, clientId]);

  const shared = useQuery(
    api.findings.sharedForClient,
    isAuthenticated && clientId ? { clientId: clientId as Id<"clients"> } : "skip",
  );
  const portalContacts = useQuery(
    api.portalCrm.listContacts,
    isAuthenticated && clientId ? { clientId: clientId as Id<"clients"> } : "skip",
  );
  const sites = useQuery(
    api.hierarchy.listSitesForPortalClient,
    isAuthenticated && clientId ? { clientId: clientId as Id<"clients"> } : "skip",
  );

  const effectiveSite =
    (siteId && (sites ?? []).some((s) => s.id === siteId) ? siteId : sites?.[0]?.id) || "";

  const metrics = useQuery(
    api.crawl.metricsForPortalSite,
    isAuthenticated && effectiveSite ? { siteId: effectiveSite as Id<"sites"> } : "skip",
  );

  const history = useMemo(
    () =>
      (metrics ?? [])
        .slice()
        .sort((a, b) => a.completedAt - b.completedAt)
        .map((m) => ({
          date: new Date(m.completedAt).toISOString().slice(5, 10),
          broken: m.brokenLinks,
          alt: m.missingAlt,
        })),
    [metrics],
  );

  type SharedFindingRow = {
    id: string;
    type: string;
    severity: string;
    status: string;
    url: string;
  };

  const sharedHelper = useMemo(() => createMcColumnHelper<SharedFindingRow>(), []);
  const sharedColumns = useMemo(
    () =>
      sharedHelper.columns([
        sharedHelper.accessor("type", { header: "Type" }),
        sharedHelper.accessor("severity", { header: "Severity" }),
        sharedHelper.accessor("status", { header: "Status" }),
        sharedHelper.accessor("url", {
          header: "URL",
          cell: ({ getValue }) => (
            <span className="font-mono text-xs break-all">{String(getValue() ?? "")}</span>
          ),
        }),
      ]),
    [sharedHelper],
  );

  const sharedRows = useMemo<SharedFindingRow[]>(
    () =>
      (shared ?? []).map((f) => ({
        id: f.id,
        type: f.type,
        severity: f.severity,
        status: f.status,
        url: f.url,
      })),
    [shared],
  );

  async function recheckInvites() {
    if (!isAuthenticated || checkingInvites) return;
    setCheckingInvites(true);
    setNote(null);
    setError(null);
    try {
      const res = await claim({});
      setNote(
        res.claimed > 0
          ? `Linked ${res.claimed} pending invite(s).`
          : "No new invites found for this email yet.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not check for invites.");
    } finally {
      setCheckingInvites(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-[var(--radius-sm)] focus:bg-[var(--color-mocha-crust)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--color-brand-sky)] focus:border focus:border-[var(--color-brand-sky)]"
      >
        Skip to content
      </a>

      <header className="mc-glass sticky top-0 z-40 mx-4 mt-4 px-5 py-3 flex items-center justify-between rounded-[var(--radius-lg)]">
        <Link to="/" aria-label="Mission Control home">
          <LogoLockup sky />
        </Link>
        <div className="flex items-center gap-3">
          <span className="text-xs text-[var(--color-mocha-subtext0)]">Client Portal</span>
          <UserButton />
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 px-4 py-8 max-w-[48rem] w-full mx-auto space-y-6 focus:outline-none"
      >
        <div>
          <h1 className="text-2xl font-semibold">Your client workspaces</h1>
          <p className="text-sm text-[var(--color-mocha-subtext0)]">
            View shared audit findings, site health trends, and contacts for the workspaces your
            agency granted you access to.
          </p>
        </div>

        {note ? (
          <p role="status" aria-live="polite" className="text-sm text-[var(--color-brand-sky)]">
            {note}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-[var(--color-mocha-red)]">
            {error}
          </p>
        ) : null}

        {grants === undefined ? (
          <p role="status" aria-live="polite" className="text-sm text-[var(--color-mocha-subtext0)]">
            Loading portal access…
          </p>
        ) : grants.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>No portal access yet</CardTitle>
              <CardDescription>
                Signed in as{" "}
                <strong>{user?.primaryEmailAddress?.emailAddress ?? "your account"}</strong>. Ask
                your agency to invite this email address, then check for invites below.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={checkingInvites}
                aria-busy={checkingInvites}
                onClick={() => void recheckInvites()}
              >
                {checkingInvites ? "Checking…" : "Check for invites"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap gap-4 items-end">
              <div className="text-sm space-y-1">
                <label htmlFor="portal-workspace-select" className="block">
                  Client workspace
                </label>
                <select
                  id="portal-workspace-select"
                  className="rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2 text-sm"
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    setSiteId("");
                  }}
                >
                  {grants.map((g) => {
                    const label =
                      (g as { clientName?: string }).clientName?.trim() ||
                      `Client ${String(g.clientId).slice(-6)}`;
                    return (
                      <option key={g._id} value={g.clientId}>
                        {label} · {g.role}
                      </option>
                    );
                  })}
                </select>
              </div>

              {(sites ?? []).length > 0 ? (
                <div className="text-sm space-y-1">
                  <label htmlFor="portal-site-select" className="block">
                    Website
                  </label>
                  <select
                    id="portal-site-select"
                    className="rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2 text-sm"
                    value={effectiveSite}
                    onChange={(e) => setSiteId(e.target.value)}
                  >
                    {(sites ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.origin} ({s.locationName})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Audit trends</CardTitle>
                <CardDescription>Health snapshots recorded for your selected website</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {history.length === 0 ? (
                  <p className="text-sm text-[var(--color-mocha-subtext0)]">No metrics yet.</p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="mc-glass rounded-md p-3">
                      <div className="flex justify-between text-xs text-[var(--color-mocha-subtext0)] mb-1">
                        <span>Broken links</span>
                        <span className="font-mono text-[var(--color-mocha-text)]">
                          {history[history.length - 1]?.broken ?? 0}
                        </span>
                      </div>
                      <Sparkline
                        values={history.map((h) => h.broken)}
                        width={180}
                        height={32}
                        ariaLabel="Broken links trend"
                      />
                    </div>
                    <div className="mc-glass rounded-md p-3">
                      <div className="flex justify-between text-xs text-[var(--color-mocha-subtext0)] mb-1">
                        <span>Missing alt text</span>
                        <span className="font-mono text-[var(--color-mocha-text)]">
                          {history[history.length - 1]?.alt ?? 0}
                        </span>
                      </div>
                      <Sparkline
                        values={history.map((h) => h.alt)}
                        width={180}
                        height={32}
                        stroke="var(--color-brand-flamingo)"
                        ariaLabel="Missing alt text trend"
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Client contacts</CardTitle>
                <CardDescription>Contacts associated with this client workspace</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                {portalContacts === undefined ? (
                  <p className="text-[var(--color-mocha-subtext0)]">Loading contacts…</p>
                ) : portalContacts.length === 0 ? (
                  <p className="text-[var(--color-mocha-subtext0)]">No contacts yet.</p>
                ) : (
                  portalContacts.map((c) => (
                    <div key={c.id} className="mc-glass px-3 py-2 rounded-md">
                      {c.name}
                      {c.email ? (
                        <span className="text-xs text-[var(--color-mocha-subtext0)]">
                          {" "}
                          · {c.email}
                        </span>
                      ) : null}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle>Shared findings</CardTitle>
                  <CardDescription>Audit findings shared by your agency team</CardDescription>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={(shared ?? []).length === 0}
                  onClick={() => {
                    downloadCsv(
                      "portal-shared-findings.csv",
                      (shared ?? []).map((f) => ({
                        type: f.type,
                        severity: f.severity,
                        status: f.status,
                        url: f.url,
                      })),
                    );
                    setNote("Exported shared findings CSV.");
                  }}
                >
                  Export CSV
                </Button>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={sharedColumns}
                  data={sharedRows}
                  filterColumn="type"
                  filterPlaceholder="Filter findings by type…"
                  pageSize={8}
                  emptyMessage="No findings shared yet."
                />
              </CardContent>
            </Card>
          </>
        )}

        <div>
          <Button asChild variant="secondary">
            <Link to="/">Back to home</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
