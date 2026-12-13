import { createFileRoute } from "@tanstack/react-router";
import { useAction, useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/mc/card";
import { createMcColumnHelper, DataTable } from "@/components/mc/data-table";
import { Input } from "@/components/mc/input";
import { useIsAgencyAdmin } from "@/lib/auth-guards";

export const Route = createFileRoute("/app/email")({
  component: EmailPage,
});

type DnsRec = {
  type?: string;
  name?: string;
  value?: string;
  record?: string;
  priority?: number;
  status?: string;
};

const dnsHelper = createMcColumnHelper<DnsRec>();
const dnsColumns = dnsHelper.columns([
  dnsHelper.accessor((r) => r.type ?? r.record ?? "", {
    id: "type",
    header: "Type",
    cell: ({ getValue }) => (
      <span className="font-mono">{String(getValue() ?? "")}</span>
    ),
  }),
  dnsHelper.accessor("name", {
    header: "Name",
    cell: ({ getValue }) => (
      <span className="font-mono">{String(getValue() ?? "")}</span>
    ),
  }),
  dnsHelper.accessor("value", {
    header: "Value",
    cell: ({ getValue }) => (
      <span className="font-mono break-all max-w-[20rem] block">
        {String(getValue() ?? "")}
      </span>
    ),
  }),
  dnsHelper.accessor("status", {
    header: "Status",
    cell: ({ getValue }) => String(getValue() ?? "—"),
  }),
]);


function formatEmailActionError(err: unknown, fallback: string): string {
  if (
    err &&
    typeof err === "object" &&
    "data" in err &&
    typeof (err as { data?: unknown }).data === "string"
  ) {
    return (err as { data: string }).data;
  }
  if (err instanceof Error && err.message && !err.message.includes("[CONVEX ")) {
    return err.message;
  }
  return fallback;
}

function EmailPage() {
  const isAdmin = useIsAgencyAdmin();
  const clients = useQuery(api.clients.list, {});
  const agencyDomains = useQuery(api.email.listDomains, {});
  const [clientId, setClientId] = useState("");
  const clientDomains = useQuery(
    api.email.listDomains,
    clientId ? { clientId: clientId as Id<"clients"> } : "skip",
  );

  const [agencyDomain, setAgencyDomain] = useState("");
  const [clientDomain, setClientDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const provision = useAction(api.email.provisionDomain);
  const verify = useAction(api.email.verifyDomain);

  async function provisionAgency() {
    if (!agencyDomain.trim() || busy) return;
    setBusy(true);
    setNote(null);
    setError(null);
    try {
      const res = await provision({ domain: agencyDomain.trim() });
      setNote(
        res.mock
          ? `Mock DNS for ${res.domain} (set RESEND_DOMAINS_API_KEY on Convex for live Resend)`
          : `Provisioned ${res.domain} · ${res.status}`,
      );
      setAgencyDomain("");
    } catch (e) {
      setError(formatEmailActionError(e, "Could not provision agency sending domain."));
    } finally {
      setBusy(false);
    }
  }

  async function provisionClient() {
    if (!clientDomain.trim() || !clientId || busy) return;
    setBusy(true);
    setNote(null);
    setError(null);
    try {
      const res = await provision({
        domain: clientDomain.trim(),
        clientId: clientId as Id<"clients">,
      });
      setNote(
        res.mock
          ? `Mock Client DNS for ${res.domain}`
          : `Client domain ${res.domain} · ${res.status}`,
      );
      setClientDomain("");
    } catch (e) {
      setError(formatEmailActionError(e, "Could not provision client sending domain."));
    } finally {
      setBusy(false);
    }
  }

  async function verifyEmailDomain(domainId: Id<"emailDomains">, domainName: string) {
    if (!isAdmin || busy) return;
    setBusy(true);
    setNote(null);
    setError(null);
    try {
      const r = await verify({ emailDomainId: domainId });
      setNote(`Verify ${domainName}: ${r.status}`);
    } catch (e) {
      setError(formatEmailActionError(e, `Could not verify ${domainName}.`));
    } finally {
      setBusy(false);
    }
  }

  function DnsTable({ records }: { records: unknown }) {
    const list = useMemo(
      () => (Array.isArray(records) ? records : []) as DnsRec[],
      [records],
    );
    if (!list.length) {
      return <p className="text-xs text-[var(--color-mocha-subtext0)]">No DNS records yet.</p>;
    }
    return (
      <DataTable
        columns={dnsColumns}
        data={list}
        pageSize={20}
        emptyMessage="No DNS records yet."
        className="text-xs"
      />
    );
  }

  function DomainCard({
    title,
    domains,
  }: {
    title: string;
    domains:
      | {
          id: string;
          domain: string;
          verified: boolean;
          status?: string;
          dnsRecords?: unknown;
        }[]
      | undefined;
  }) {
    return (
      <Card>
        <CardHeader>
          <CardTitle as="h2" className="text-base">{title}</CardTitle>
          <CardDescription>SPF/DKIM from Resend · verify polling</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {domains === undefined ? (
            <p className="text-sm text-[var(--color-mocha-subtext0)]">Loading…</p>
          ) : domains.length === 0 ? (
            <p className="text-sm text-[var(--color-mocha-subtext0)]">No domains yet.</p>
          ) : (
            domains.map((d) => (
              <div key={d.id} className="mc-glass p-4 rounded-[var(--radius-md)] space-y-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">{d.domain}</span>
                  <span
                    className={
                      d.verified
                        ? "text-xs text-[var(--color-mocha-green)]"
                        : "text-xs text-[var(--color-mocha-peach)]"
                    }
                  >
                    {d.status ?? (d.verified ? "verified" : "pending")}
                  </span>
                </div>
                <DnsTable records={d.dnsRecords} />
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!isAdmin || busy}
                  aria-busy={busy}
                  onClick={() => void verifyEmailDomain(d.id as Id<"emailDomains">, d.domain)}
                >
                  {busy ? "Verifying…" : "Verify / refresh"}
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Email ESP</h1>
      <p className="text-[var(--color-mocha-subtext0)]">
        Full ESP on Resend (ADR-0036). Agency + Client Email Domains · DNS onboarding · isolated
        workspaces. Admin-only provision.
      </p>
      <p
        role="status"
        aria-live="polite"
        className={note ? "text-sm text-[var(--color-brand-sky)]" : "sr-only"}
      >
        {note ?? ""}
      </p>
      <p
        role="alert"
        aria-live="assertive"
        className={error ? "text-sm text-[var(--color-mocha-red)]" : "sr-only"}
      >
        {error ?? ""}
      </p>
      {!isAdmin ? (
        <p className="text-xs text-[var(--color-mocha-subtext0)]">Admin role required to provision.</p>
      ) : null}

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle as="h2" className="text-base">Agency Email Domain</CardTitle>
            <CardDescription>Agency brand / system send identity</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Input
              placeholder="mail.agency.com"
              value={agencyDomain}
              onChange={(e) => setAgencyDomain(e.target.value)}
              disabled={!isAdmin}
            />
            <Button
              onClick={() => void provisionAgency()}
              disabled={!isAdmin || busy || !agencyDomain.trim()}
            >
              Provision
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2" className="text-base">Client Email Domain</CardTitle>
            <CardDescription>Client brand send (agency often holds DNS)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <select
              className="w-full rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2 text-sm"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            >
              <option value="">Select client</option>
              {(clients ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <Input
                placeholder="hello.client.com"
                value={clientDomain}
                onChange={(e) => setClientDomain(e.target.value)}
                disabled={!isAdmin}
              />
              <Button
                onClick={() => void provisionClient()}
                disabled={!isAdmin || busy || !clientDomain.trim() || !clientId}
              >
                Provision
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <DomainCard title="Agency domains" domains={agencyDomains} />
      {clientId ? <DomainCard title="Client domains" domains={clientDomains} /> : null}
    </div>
  );
}
