import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/mc/card";
import { MetricsChart, Sparkline } from "@/components/mc/chart";
import { Progress } from "@/components/mc/progress";
import { downloadCsv } from "@/lib/export-csv";
import { SiteStructureGraph } from "@/components/mc/site-structure-graph";

export const Route = createFileRoute("/app/audit")({
  component: AuditPage,
});

const STATUSES = [
  "open",
  "triaged",
  "in_progress",
  "done",
  "wont_fix",
  "false_positive",
] as const;

function AuditPage() {
  const clients = useQuery(api.clients.list, {});
  const [clientId, setClientId] = useState("");
  const effectiveClient =
    (clientId && clients?.some((c) => c.id === clientId) ? clientId : "") ||
    clients?.find((c) => c.isSelf)?.id ||
    clients?.[0]?.id ||
    "";

  const sites = useQuery(
    api.hierarchy.listSitesForClient,
    effectiveClient ? { clientId: effectiveClient as Id<"clients"> } : "skip",
  );
  const [siteId, setSiteId] = useState("");
  const effectiveSite =
    (siteId && sites?.some((s) => s.id === siteId) ? siteId : "") || sites?.[0]?.id || "";

  const runsRaw = useQuery(
    api.crawl.listRuns,
    effectiveSite ? { siteId: effectiveSite as Id<"sites"> } : "skip",
  );
  // Sort newest-first client-side as well for deployment-skew safety
  const runs = useMemo(
    () => (runsRaw ?? []).slice().sort((a, b) => b.startedAt - a.startedAt),
    [runsRaw],
  );

  const [runId, setRunId] = useState("");
  const latestRun =
    (runId && runs.some((r) => r._id === runId) ? runId : runs[0]?._id) || "";

  const findings = useQuery(
    api.crawl.findingsForRun,
    latestRun ? { crawlRunId: latestRun as Id<"crawlRuns"> } : "skip",
  );
  const metrics = useQuery(
    api.crawl.metricsForSite,
    effectiveSite ? { siteId: effectiveSite as Id<"sites"> } : "skip",
  );

  const queueRun = useMutation(api.crawl.queueRun);
  const streamFinding = useMutation(api.crawl.streamFinding);
  const completeRun = useMutation(api.crawl.completeRun);
  const setStatus = useMutation(api.findings.setStatus);
  const setShared = useMutation(api.findings.setShared);
  const toTask = useMutation(api.findings.createTaskFromFinding);
  const saveReport = useMutation(api.reports.saveSnapshot);
  const reports = useQuery(
    api.reports.list,
    effectiveClient ? { clientId: effectiveClient as Id<"clients"> } : "skip",
  );
  const openIssues = useQuery(
    api.findings.listOpenIssues,
    effectiveSite ? { siteId: effectiveSite as Id<"sites"> } : "skip",
  );
  const clusters = useQuery(
    api.findings.clusterForRun,
    latestRun ? { crawlRunId: latestRun as Id<"crawlRuns"> } : "skip",
  );
  const fixNext = useQuery(
    api.findings.fixNext,
    effectiveSite ? { siteId: effectiveSite as Id<"sites">, limit: 8 } : "skip",
  );
  const comparison = useQuery(
    api.crawl.compareSnapshots,
    effectiveSite ? { siteId: effectiveSite as Id<"sites"> } : "skip",
  );
  const siteStructure = useQuery(
    api.crawl.structureFromFindings,
    latestRun ? { crawlRunId: latestRun as Id<"crawlRuns"> } : "skip",
  );
  const agentOnline = useQuery(api.schedules.agentOnline, {});
  const schedules = useQuery(api.schedules.list, {});
  const upsertSchedule = useMutation(api.schedules.upsert);
  const removeSchedule = useMutation(api.schedules.remove);
  const bulkSetStatus = useMutation(api.findings.bulkSetStatus);
  const bulkSetShared = useMutation(api.findings.bulkSetShared);

  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ignoreRobots, setIgnoreRobots] = useState(false);
  const [selectedFindings, setSelectedFindings] = useState<string[]>([]);
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [scheduleHoursDraft, setScheduleHoursDraft] = useState("24");

  // Clear bulk selection whenever active client, site, run, or severity filter changes
  useEffect(() => {
    setSelectedFindings([]);
  }, [effectiveClient, effectiveSite, latestRun, severityFilter]);

  const filteredFindings = useMemo(() => {
    const rows = findings ?? [];
    if (severityFilter === "all") return rows;
    return rows.filter((f) => f.severity === severityFilter);
  }, [findings, severityFilter]);

  const history = useMemo(() => {
    return (metrics ?? [])
      .slice()
      .sort((a, b) => a.completedAt - b.completedAt)
      .map((m) => ({
        date: new Date(m.completedAt).toISOString().slice(0, 10),
        brokenLinks: m.brokenLinks,
        missingAlt: m.missingAlt,
        pages: m.pagesRetrieved,
      }));
  }, [metrics]);

  /** Queue a real crawl run for the Local Agent daemon (never injects sample data). */
  async function queueRealCrawl() {
    if (!effectiveSite || busy) return;
    setBusy(true);
    setNote(null);
    setError(null);
    try {
      const run = await queueRun({
        siteId: effectiveSite as Id<"sites">,
        mode: "cwv",
        ignoreRobots,
      });
      setRunId(run.crawlRunId);
      setNote(
        agentOnline?.online
          ? "Crawl run queued. Your Local Agent will pick it up shortly."
          : "Crawl run queued. Start your Local Agent to execute this crawl and stream live findings.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not queue crawl run.");
    } finally {
      setBusy(false);
    }
  }

  /** Explicit sample audit generator so agencies can preview reports/charts without an agent. */
  async function runSampleAudit() {
    if (!effectiveSite || busy) return;
    setBusy(true);
    setNote(null);
    setError(null);
    try {
      const run = await queueRun({
        siteId: effectiveSite as Id<"sites">,
        mode: "sample",
        ignoreRobots,
      });
      setRunId(run.crawlRunId);
      const origin = sites?.find((s) => s.id === effectiveSite)?.origin ?? "https://example.com";
      const base = origin.replace(/\/$/, "");
      await streamFinding({
        crawlRunId: run.crawlRunId,
        type: "missing_alt",
        severity: "medium",
        url: base,
        message: "Sample finding: hero image missing alt attribute",
      });
      await streamFinding({
        crawlRunId: run.crawlRunId,
        type: "broken_link",
        severity: "high",
        url: `${base}/missing`,
        message: "Sample finding: internal 404 link",
      });
      await completeRun({
        crawlRunId: run.crawlRunId,
        metrics: {
          brokenLinks: 1,
          missingAlt: 1,
          duplicatePercent: 0,
          pagesRetrieved: 3,
        },
        structure: {
          origin: base,
          maxDepth: 2,
          nodeCount: 4,
          edgeCount: 3,
          nodes: [
            { id: base, url: base, path: "/", depth: 0, title: "Home" },
            { id: `${base}/about`, url: `${base}/about`, path: "/about", depth: 1, title: "About" },
            { id: `${base}/blog`, url: `${base}/blog`, path: "/blog", depth: 1, title: "Blog" },
            {
              id: `${base}/blog/post`,
              url: `${base}/blog/post`,
              path: "/blog/post",
              depth: 2,
              title: "Post",
            },
          ],
          edges: [
            { from: base, to: `${base}/about` },
            { from: base, to: `${base}/blog` },
            { from: `${base}/blog`, to: `${base}/blog/post` },
          ],
        },
      });
      setNote("Sample audit generated so you can preview findings, charts, and portal sharing.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate sample audit.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Technical SEO Audit</h1>
          <p className="text-[var(--color-mocha-subtext0)] max-w-[42rem] text-sm">
            Queue rendered crawls with your Local Agent, triage prioritized issues, track health
            trends over time, and share approved findings to the Client Portal.
          </p>
        </div>
        <div
          className={`text-xs px-3 py-1.5 rounded-full mc-glass ${
            agentOnline?.online
              ? "mc-neon-border text-[var(--color-brand-sky)]"
              : "text-[var(--color-mocha-subtext0)]"
          }`}
        >
          Local Agent {agentOnline?.online ? "online" : "offline"}
          {agentOnline?.lastSeenAt
            ? ` · last seen ${new Date(agentOnline.lastSeenAt).toLocaleTimeString()}`
            : ""}
        </div>
      </div>

      {agentOnline !== undefined && !agentOnline.online ? (
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-4 py-2.5 text-xs text-[var(--color-mocha-subtext1)]">
          Your Local Agent is currently offline. You can still queue crawl runs (picked up once
          paired) or click <strong>Run sample audit (demo)</strong> to preview reports and portal
          sharing immediately.
        </div>
      ) : null}

      {sites && sites.length === 0 ? (
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-mocha-peach)] bg-[var(--color-mocha-surface0)] px-4 py-2.5 text-xs text-[var(--color-mocha-peach)]">
          No website origins configured for this client yet.{" "}
          <Link to="/app/clients" className="underline text-[var(--color-brand-sky)]">
            Add a location and site on Clients
          </Link>{" "}
          to start auditing.
        </div>
      ) : null}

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

      <div className="flex flex-wrap gap-3 items-end">
        <div className="text-sm space-y-1">
          <label htmlFor="audit-client-select" className="block">
            Client
          </label>
          <select
            id="audit-client-select"
            className="block rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2"
            value={effectiveClient}
            onChange={(e) => {
              setClientId(e.target.value);
              setSiteId("");
              setRunId("");
            }}
          >
            {(clients ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="text-sm space-y-1">
          <label htmlFor="audit-site-select" className="block">
            Site
          </label>
          <select
            id="audit-site-select"
            className="block rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2 min-w-[14rem]"
            value={effectiveSite}
            onChange={(e) => {
              setSiteId(e.target.value);
              setRunId("");
            }}
          >
            {(sites ?? []).length === 0 ? (
              <option value="">No sites configured</option>
            ) : (
              (sites ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.origin} ({s.locationName})
                </option>
              ))
            )}
          </select>
        </div>

        <label className="text-xs flex items-center gap-2 text-[var(--color-mocha-subtext0)]">
          <input
            type="checkbox"
            checked={ignoreRobots}
            onChange={(e) => setIgnoreRobots(e.target.checked)}
          />
          Ignore robots.txt (logged override)
        </label>

        <Button
          type="button"
          onClick={() => void queueRealCrawl()}
          disabled={busy || !effectiveSite}
          aria-busy={busy}
          title={!effectiveSite ? "Select a site first" : undefined}
        >
          Queue crawl run
        </Button>

        <Button
          type="button"
          variant="secondary"
          onClick={() => void runSampleAudit()}
          disabled={busy || !effectiveSite}
          aria-busy={busy}
          title={!effectiveSite ? "Select a site first" : undefined}
        >
          Run sample audit (demo)
        </Button>

        <Button
          type="button"
          variant="secondary"
          disabled={!latestRun || busy}
          onClick={() => {
            setError(null);
            void saveReport({ crawlRunId: latestRun as Id<"crawlRuns"> })
              .then((r) => setNote(`Report snapshot saved (${r.findingCount} findings).`))
              .catch((e) => setError(e instanceof Error ? e.message : "Could not save report."));
          }}
        >
          Save report snapshot
        </Button>

        <Button
          type="button"
          variant="secondary"
          disabled={(findings ?? []).length === 0}
          onClick={() => {
            downloadCsv(
              `findings-${latestRun || "export"}.csv`,
              (findings ?? []).map((f) => ({
                id: f._id,
                type: f.type,
                severity: f.severity,
                status: f.status,
                url: f.url,
                message: f.message ?? "",
                shared: f.shared,
              })),
            );
            setNote("Findings CSV downloaded.");
          }}
        >
          Export findings CSV
        </Button>

        <Button
          type="button"
          variant="ghost"
          disabled={history.length === 0}
          onClick={() => {
            downloadCsv(
              `metrics-${effectiveSite || "site"}.csv`,
              history.map((h) => ({
                date: h.date,
                brokenLinks: h.brokenLinks,
                missingAlt: h.missingAlt,
                pages: h.pages,
              })),
            );
            setNote("Metrics CSV downloaded.");
          }}
        >
          Export metrics CSV
        </Button>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fix next</CardTitle>
            <CardDescription>Highest-impact open issues prioritized by severity and count</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(fixNext ?? []).length === 0 ? (
              <p className="text-[var(--color-mocha-subtext0)]">No open issues ranked yet.</p>
            ) : (
              (fixNext ?? []).map((f) => (
                <div key={f.type} className="mc-glass px-3 py-2 rounded-md flex justify-between gap-2">
                  <div>
                    <strong>{f.type.replace(/_/g, " ")}</strong>
                    <span className="block text-xs text-[var(--color-mocha-subtext0)]">{f.why}</span>
                  </div>
                  <span className="text-[var(--color-brand-flamingo)] font-mono text-xs">
                    ×{f.count} · {Math.round(f.score)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Issue clusters</CardTitle>
            <CardDescription>Current run grouped by finding type and priority</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(clusters ?? []).length === 0 ? (
              <p className="text-[var(--color-mocha-subtext0)]">Select a run with findings.</p>
            ) : (
              (clusters ?? []).slice(0, 8).map((c) => (
                <div key={c.type} className="flex justify-between gap-2 mc-glass px-3 py-2 rounded-md">
                  <span>
                    {c.type} · <span className="text-[var(--color-brand-sky)]">{c.maxSeverity}</span>
                  </span>
                  <span className="font-mono text-xs">
                    ×{c.count} · p{c.priority}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {comparison?.latest ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Run comparison</CardTitle>
            <CardDescription>
              Latest vs previous snapshot
              {comparison.improving === true
                ? " · improving"
                : comparison.improving === false
                  ? " · regressions detected"
                  : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid sm:grid-cols-4 gap-3 text-sm">
              {(
                [
                  ["Broken links", comparison.latest.brokenLinks, comparison.delta?.brokenLinks],
                  ["Missing alt", comparison.latest.missingAlt, comparison.delta?.missingAlt],
                  ["Duplicate %", comparison.latest.duplicatePercent, comparison.delta?.duplicatePercent],
                  ["Pages", comparison.latest.pagesRetrieved, comparison.delta?.pagesRetrieved],
                ] as const
              ).map(([label, val, d]) => (
                <div key={label} className="mc-glass rounded-md p-3">
                  <div className="text-xs text-[var(--color-mocha-subtext0)]">{label}</div>
                  <div className="text-lg font-semibold">{val}</div>
                  {d != null ? (
                    <div
                      className={`text-xs font-mono ${
                        d <= 0 && label !== "Pages"
                          ? "text-[var(--color-brand-sky)]"
                          : d > 0 && label !== "Pages"
                            ? "text-[var(--color-brand-flamingo)]"
                            : "text-[var(--color-mocha-subtext0)]"
                      }`}
                    >
                      {d > 0 ? `+${d}` : d} vs prev
                    </div>
                  ) : (
                    <div className="text-xs text-[var(--color-mocha-subtext0)]">first run</div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {siteStructure && siteStructure.nodes.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Site structure</CardTitle>
            <CardDescription>Internal link graph organized by crawl depth</CardDescription>
          </CardHeader>
          <CardContent>
            <SiteStructureGraph
              nodes={siteStructure.nodes}
              edges={siteStructure.edges}
              origin={siteStructure.origin}
              maxDepth={siteStructure.maxDepth}
              source={siteStructure.source}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Scheduled crawls</CardTitle>
          <CardDescription>
            Automatically queue recurring crawls whenever your Local Agent is online
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2 items-end">
            <div className="text-xs space-y-1">
              <label htmlFor="audit-schedule-hours" className="block">
                Interval (hours, 1–720)
              </label>
              <input
                id="audit-schedule-hours"
                type="number"
                min={1}
                max={720}
                className="block w-28 rounded border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-2 py-1"
                value={scheduleHoursDraft}
                onChange={(e) => setScheduleHoursDraft(e.target.value)}
                onBlur={() => {
                  const parsed = Number.parseInt(scheduleHoursDraft, 10);
                  const clamped = Number.isFinite(parsed)
                    ? Math.max(1, Math.min(parsed, 720))
                    : 24;
                  setScheduleHoursDraft(String(clamped));
                }}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={!effectiveSite}
              onClick={() => {
                setError(null);
                const parsed = Number.parseInt(scheduleHoursDraft, 10);
                const clampedHours = Number.isFinite(parsed)
                  ? Math.max(1, Math.min(parsed, 720))
                  : 24;
                setScheduleHoursDraft(String(clampedHours));
                void upsertSchedule({
                  siteId: effectiveSite as Id<"sites">,
                  intervalHours: clampedHours,
                  mode: "rendered",
                  ignoreRobots,
                  enabled: true,
                })
                  .then((r) =>
                    setNote(`Schedule saved · next run ${new Date(r.nextRunAt).toLocaleString()}`),
                  )
                  .catch((e) =>
                    setError(e instanceof Error ? e.message : "Could not save schedule."),
                  );
              }}
            >
              Schedule this site
            </Button>
          </div>
          <ul className="space-y-1 text-sm">
            {(schedules ?? []).length === 0 ? (
              <li className="text-[var(--color-mocha-subtext0)]">No schedules configured.</li>
            ) : (
              (schedules ?? []).map((s) => {
                const displayOrigin =
                  (s as { siteOrigin?: string }).siteOrigin || `site …${s.siteId.slice(-6)}`;
                return (
                  <li
                    key={s.id}
                    className="mc-glass px-3 py-2 rounded-md flex flex-wrap justify-between items-center gap-2"
                  >
                    <span className="text-xs">
                      <span className="font-mono">{displayOrigin}</span> · every {s.intervalHours}h ·{" "}
                      {s.enabled ? "active" : "paused"}
                      <span className="block text-[var(--color-mocha-subtext0)]">
                        next {new Date(s.nextRunAt).toLocaleString()}
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={`Remove schedule for ${displayOrigin}`}
                      onClick={() => {
                        setError(null);
                        void removeSchedule({ scheduleId: s.id as Id<"crawlSchedules"> })
                          .then(() => setNote("Schedule removed."))
                          .catch((e) =>
                            setError(
                              e instanceof Error ? e.message : "Could not remove schedule.",
                            ),
                          );
                      }}
                    >
                      Remove
                    </Button>
                  </li>
                );
              })
            )}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Metrics over time</CardTitle>
          <CardDescription>Health snapshots recorded per completed crawl</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-[var(--color-mocha-subtext0)]">No snapshots yet.</p>
          ) : (
            <>
              <div className="grid sm:grid-cols-3 gap-4 mb-4">
                <div className="mc-glass rounded-md p-3">
                  <div className="flex justify-between text-xs text-[var(--color-mocha-subtext0)] mb-1">
                    <span>Broken links</span>
                    <span className="font-mono text-[var(--color-mocha-text)]">
                      {history[history.length - 1]?.brokenLinks ?? 0}
                    </span>
                  </div>
                  <Sparkline
                    values={history.map((h) => h.brokenLinks)}
                    width={200}
                    height={36}
                    ariaLabel="Broken links trend"
                  />
                </div>
                <div className="mc-glass rounded-md p-3">
                  <div className="flex justify-between text-xs text-[var(--color-mocha-subtext0)] mb-1">
                    <span>Missing alt</span>
                    <span className="font-mono text-[var(--color-mocha-text)]">
                      {history[history.length - 1]?.missingAlt ?? 0}
                    </span>
                  </div>
                  <Sparkline
                    values={history.map((h) => h.missingAlt)}
                    width={200}
                    height={36}
                    stroke="var(--color-brand-flamingo)"
                    ariaLabel="Missing alt text trend"
                  />
                </div>
                <div className="mc-glass rounded-md p-3">
                  <div className="flex justify-between text-xs text-[var(--color-mocha-subtext0)] mb-1">
                    <span>Pages retrieved</span>
                    <span className="font-mono text-[var(--color-mocha-text)]">
                      {history[history.length - 1]?.pages ?? 0}
                    </span>
                  </div>
                  <Sparkline
                    values={history.map((h) => h.pages)}
                    width={200}
                    height={36}
                    ariaLabel="Pages retrieved trend"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs text-[var(--color-mocha-subtext0)] mb-1">
                    Broken links
                  </div>
                  <MetricsChart
                    data={history.map((h) => ({ x: h.date.slice(5), y: h.brokenLinks }))}
                    kind="bar"
                    height={160}
                    color="var(--color-brand-sky)"
                    ariaLabel="Broken links over time"
                  />
                </div>
                <div>
                  <div className="text-xs text-[var(--color-mocha-subtext0)] mb-1">
                    Missing alt text
                  </div>
                  <MetricsChart
                    data={history.map((h) => ({ x: h.date.slice(5), y: h.missingAlt }))}
                    kind="area"
                    height={160}
                    color="var(--color-brand-flamingo)"
                    ariaLabel="Missing alt over time"
                  />
                </div>
              </div>
              <p className="text-xs mt-3 text-[var(--color-mocha-subtext0)]">
                <span aria-hidden="true" className="text-[var(--color-brand-sky)]">
                  ■
                </span>{" "}
                broken links{" "}
                <span aria-hidden="true" className="text-[var(--color-brand-flamingo)]">
                  ■
                </span>{" "}
                missing alt text
              </p>
              <div className="mt-4 space-y-1">
                <div className="flex justify-between text-[10px] text-[var(--color-mocha-subtext0)]">
                  <span>Latest pages crawled</span>
                  <span>{history[history.length - 1]?.pages ?? 0}</span>
                </div>
                <Progress
                  aria-label="Latest pages retrieved"
                  value={Math.min(100, ((history[history.length - 1]?.pages ?? 0) / 50) * 100)}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Crawl runs</CardTitle>
          <CardDescription>{runs.length} runs for selected site (newest first)</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-sm">
            {runs.length === 0 ? (
              <li className="text-[var(--color-mocha-subtext0)]">No crawl runs yet.</li>
            ) : (
              runs.map((r) => (
                <li key={r._id}>
                  <button
                    type="button"
                    aria-pressed={latestRun === r._id}
                    className={`w-full text-left mc-glass px-3 py-2 rounded-md ${
                      latestRun === r._id ? "mc-neon-border" : ""
                    }`}
                    onClick={() => setRunId(r._id)}
                  >
                    <span className="font-mono text-xs">{r._id.slice(-8)}</span> · {r.status} ·{" "}
                    {r.mode} · {new Date(r.startedAt).toLocaleString()}
                    {r.ignoreRobots ? " · robots override" : ""}
                  </button>
                </li>
              ))
            )}
          </ul>
        </CardContent>
      </Card>

      {(reports ?? []).length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Report history</CardTitle>
            <CardDescription>Saved snapshots for client sharing and export</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(reports ?? []).slice(0, 5).map((r) => (
              <div key={r.id} className="mc-glass px-3 py-2 rounded-md flex justify-between gap-2">
                <span>{r.title}</span>
                <span className="text-xs text-[var(--color-mocha-subtext0)]">
                  {(r.summary as { findingCount?: number })?.findingCount ?? "?"} findings ·{" "}
                  {new Date(r.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Open issues</CardTitle>
          <CardDescription>Tracked across crawl runs by issue signature</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="text-sm space-y-1">
            {(openIssues ?? []).length === 0 ? (
              <li className="text-[var(--color-mocha-subtext0)]">No open issues tracked yet.</li>
            ) : (
              (openIssues ?? []).map((o) => (
                <li key={o.id} className="mc-glass px-3 py-2 rounded-md flex justify-between gap-2">
                  <span>
                    {o.type} · {o.status}
                    <span className="block font-mono text-xs break-all">{o.url}</span>
                  </span>
                </li>
              ))
            )}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Findings</CardTitle>
          <CardDescription>Triage status, promote to tasks, or share with the Client Portal</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(findings ?? []).length > 0 ? (
            <div className="flex flex-wrap gap-2 mb-2 items-center">
              <select
                aria-label="Filter findings by severity"
                className="rounded border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-2 py-1 text-xs"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
              >
                <option value="all">All severities</option>
                <option value="critical">critical</option>
                <option value="high">high</option>
                <option value="medium">medium</option>
                <option value="low">low</option>
              </select>
              <Button
                type="button"
                variant="secondary"
                disabled={selectedFindings.length === 0}
                onClick={() => {
                  setError(null);
                  void bulkSetStatus({
                    findingIds: selectedFindings as Id<"auditFindings">[],
                    status: "triaged",
                  })
                    .then((r) => {
                      setNote(`Triaged ${r.updated} findings.`);
                      setSelectedFindings([]);
                    })
                    .catch((e) =>
                      setError(e instanceof Error ? e.message : "Bulk triage failed."),
                    );
                }}
              >
                Bulk triage ({selectedFindings.length})
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={selectedFindings.length === 0}
                onClick={() => {
                  setError(null);
                  void bulkSetStatus({
                    findingIds: selectedFindings as Id<"auditFindings">[],
                    status: "false_positive",
                  })
                    .then((r) => {
                      setNote(`Marked ${r.updated} findings as false positive.`);
                      setSelectedFindings([]);
                    })
                    .catch((e) =>
                      setError(e instanceof Error ? e.message : "Could not update findings."),
                    );
                }}
              >
                Mark false positive
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={selectedFindings.length === 0}
                onClick={() => {
                  setError(null);
                  void bulkSetShared({
                    findingIds: selectedFindings as Id<"auditFindings">[],
                    shared: true,
                  })
                    .then((r) => {
                      setNote(`Shared ${r.updated} findings with Client Portal.`);
                      setSelectedFindings([]);
                    })
                    .catch((e) =>
                      setError(e instanceof Error ? e.message : "Could not share findings."),
                    );
                }}
              >
                Share to portal
              </Button>
            </div>
          ) : null}

          {filteredFindings.length === 0 ? (
            <p className="text-sm text-[var(--color-mocha-subtext0)]">No findings for this run.</p>
          ) : (
            filteredFindings.map((f) => (
              <div key={f._id} className="mc-glass px-3 py-3 rounded-md space-y-2 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedFindings.includes(f._id)}
                      onChange={(e) => {
                        setSelectedFindings((prev) =>
                          e.target.checked
                            ? [...prev, f._id]
                            : prev.filter((id) => id !== f._id),
                        );
                      }}
                    />
                    <span>
                      <strong>{f.type}</strong> · {f.severity}
                    </span>
                  </label>
                  <span className="text-xs text-[var(--color-mocha-subtext0)]">{f.status}</span>
                </div>
                <div className="font-mono text-xs break-all">{f.url}</div>
                {f.message ? (
                  <p className="text-[var(--color-mocha-subtext0)]">{f.message}</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label={`Status for ${f.type} on ${f.url}`}
                    className="rounded border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-2 py-1 text-xs"
                    value={f.status}
                    onChange={(e) => {
                      setError(null);
                      void setStatus({
                        findingId: f._id,
                        status: e.target.value as (typeof STATUSES)[number],
                      }).catch((err) =>
                        setError(err instanceof Error ? err.message : "Could not update status."),
                      );
                    }}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setError(null);
                      void setShared({ findingId: f._id, shared: !f.shared }).catch((err) =>
                        setError(
                          err instanceof Error ? err.message : "Could not update sharing state.",
                        ),
                      );
                    }}
                  >
                    {f.shared ? "Unshare" : "Share to portal"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Create delivery task for ${f.type} on ${f.url}`}
                    onClick={() => {
                      setError(null);
                      void toTask({ findingId: f._id })
                        .then((r) => setNote(`Created delivery task: ${r.title}`))
                        .catch((err) =>
                          setError(err instanceof Error ? err.message : "Could not create task."),
                        );
                    }}
                  >
                    → Task
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
