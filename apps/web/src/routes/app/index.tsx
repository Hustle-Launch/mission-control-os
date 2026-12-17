import { createFileRoute, Link } from "@tanstack/react-router";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/mc/card";
import { Badge } from "@/components/mc/badge";
import { KEYMAP } from "@/lib/keymap";
import { ScrollArea } from "@/components/mc/scroll-area";

export const Route = createFileRoute("/app/")({
  component: CockpitHome,
});

const modules = [
  { to: "/app/clients", title: "Clients", desc: "Manage clients, locations, and website origins" },
  { to: "/app/crm", title: "CRM", desc: "Separate agency and client contacts and conversations" },
  { to: "/app/pipeline", title: "Pipeline", desc: "Track deals by stage and convert won deals into clients" },
  { to: "/app/tasks", title: "Tasks & Projects", desc: "Organize CRM follow-ups and client delivery tasks" },
  { to: "/app/audit", title: "Audit", desc: "Queue site crawls, prioritize findings, and track health" },
  { to: "/app/jobs", title: "Agent jobs", desc: "Monitor queued crawls waiting for your Local Agent" },
  { to: "/app/reports", title: "Reports", desc: "Saved audit snapshots and CSV exports" },
  { to: "/app/social", title: "Social", desc: "Schedule and approve posts in a look-ahead calendar" },
  { to: "/app/email", title: "Email & Domains", desc: "Provision and verify agency and client sending domains" },
  { to: "/app/connections", title: "Connected Accounts", desc: "Link agency or client channel accounts" },
  { to: "/app/portal", title: "Client Portal", desc: "Invite clients to view shared findings and metrics" },
  { to: "/app/automations", title: "Automations", desc: "Build trigger-to-action workflows and templates" },
  { to: "/app/activity", title: "Activity", desc: "Agency-wide audit and operational trail" },
  { to: "/app/settings", title: "Billing & Settings", desc: "Manage subscription plans, Stripe Portal, and workspace settings" },
] as const;

function CockpitHome() {
  const { isAuthenticated } = useConvexAuth();
  const summary = useQuery(api.dashboard.summary, isAuthenticated ? {} : "skip");
  const activity = useQuery(api.activity.list, isAuthenticated ? { limit: 12 } : "skip");

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-2">Cockpit</h1>
      <p className="text-[var(--color-mocha-subtext0)] mb-6 max-w-[42rem]">
        Your agency command center. Press ⌘K (or Ctrl+K) anytime to jump between workspaces,
        clients, tasks, and billing.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3 mb-8">
        {[
          ["Clients", summary?.clients],
          ["Open tasks", summary?.openTasks],
          ["Open deals", summary?.openDeals],
          ["Queued crawls", summary?.queuedCrawls],
          ["Open findings", summary?.openFindings],
          ["Approved posts", summary?.approvedPosts],
          ["Handoffs", summary?.queuedHandoffs],
        ].map(([label, value]) => (
          <Card key={String(label)} className="mc-elev-1 min-w-0">
            <CardContent className="px-3 pt-4 pb-3 sm:px-5">
              <div className="text-[22px] sm:text-[26px] font-semibold tabular-nums text-[var(--color-brand-sky)]">
                {value === undefined ? "—" : value}
              </div>
              <div className="text-[12px] leading-snug text-[var(--color-mocha-subtext0)]">
                {label}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-6 mb-8">
        <div className="lg:col-span-2 grid sm:grid-cols-2 gap-4 min-w-0">
          {modules.map((m) => (
            <Link key={m.to} to={m.to} className="block group min-w-0">
              <Card className="h-full mc-transition group-hover:mc-elev-2">
                <CardHeader>
                  <CardTitle as="h2" className="text-[17px] group-hover:text-[var(--color-brand-sky)]">
                    {m.title}
                  </CardTitle>
                  <CardDescription className="text-[13px]">{m.desc}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle as="h2" className="text-[16px]">Activity</CardTitle>
            <CardDescription className="text-[13px]">Recent agency events</CardDescription>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-72 pr-3">
              {(activity ?? []).length === 0 ? (
                <p className="text-[14px] text-[var(--color-mocha-subtext0)]">No events yet.</p>
              ) : (
                <ul className="space-y-2 text-[13px]">
                  {(activity ?? []).map((e) => (
                    <li key={e.id} className="border-b border-[var(--color-mocha-surface1)] pb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">{e.kind}</Badge>
                        <span className="text-[11px] text-[var(--color-mocha-subtext0)]">
                          {new Date(e.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 break-words text-[var(--color-mocha-text)]">{e.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </ScrollArea>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle as="h2" className="text-[16px]">Keyboard shortcuts</CardTitle>
          <CardDescription className="text-[13px]">Quick navigation with ⌘K command palette</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid sm:grid-cols-2 gap-1.5 text-[12px] font-mono text-[var(--color-mocha-subtext0)]">
            {KEYMAP.map((k) => (
              <li key={k.keys} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-[var(--color-brand-sky)] sm:min-w-[6.5rem]">{k.keys}</span>
                <span>{k.action}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
