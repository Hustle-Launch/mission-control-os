import type { FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useAction, useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/mc/button";
import { Card, CardDescription, CardHeader, CardTitle, CardContent } from "@/components/mc/card";
import { Input } from "@/components/mc/input";
import { useIsAgencyAdmin } from "@/lib/auth-guards";
import { CANONICAL_ORIGIN } from "@/lib/seo";

export const Route = createFileRoute("/app/portal")({
  component: PortalSetupPage,
});

function buildPortalInviteUrl(): string {
  if (typeof window !== "undefined") {
    const host = window.location.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1") {
      return `${window.location.origin}/portal`;
    }
  }
  return `${CANONICAL_ORIGIN}/portal`;
}

function formatPortalActionError(err: unknown, fallback: string): string {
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

function PortalSetupPage() {
  const clients = useQuery(api.clients.list, {});
  const isAdmin = useIsAgencyAdmin();
  const invite = useMutation(api.portal.invite);
  const sendInviteEmail = useAction(api.notify.sendPortalInviteEmail);

  const [clientId, setClientId] = useState<string>("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = (clientId || clients?.[0]?.id) as Id<"clients"> | undefined;
  const grants = useQuery(
    api.portal.listGrants,
    selected ? { clientId: selected } : "skip",
  );

  async function sendInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected || !email.trim() || !isAdmin || busy) return;
    setBusy(true);
    setStatus(null);
    setError(null);
    const portalUrl = buildPortalInviteUrl();
    try {
      const res = await invite({
        clientId: selected,
        email: email.trim(),
        role,
      });
      let mailResult: { ok: true; mock: boolean } | { ok: false; message: string };
      try {
        const mail = await sendInviteEmail({
          to: res.email,
          clientId: selected,
          portalUrl,
        });
        mailResult = { ok: true, mock: Boolean("mock" in mail && mail.mock) };
      } catch (mailErr) {
        mailResult = {
          ok: false,
          message: formatPortalActionError(mailErr, "Email delivery is currently unavailable"),
        };
      }

      if (mailResult.ok) {
        setStatus(
          `Invited ${res.email} as ${res.role}${
            mailResult.mock
              ? " · invite granted (email delivery in preview mode)"
              : " · invite email sent"
          }`,
        );
      } else {
        setStatus(`Portal grant created for ${res.email} (${res.role}).`);
        setError(
          `Invite email could not be delivered (${mailResult.message}). Share ${portalUrl} directly so the client can sign in with this email.`,
        );
      }
      setEmail("");
    } catch (err) {
      setError(formatPortalActionError(err, "Could not create portal invite."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Client Portal setup</h1>
        <p className="text-[var(--color-mocha-subtext0)] text-sm">
          Invite external client contacts to view shared audit findings, metrics trends, and
          contacts. Portal users never join your agency staff workspace or use team seats.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Invite portal user</CardTitle>
          <CardDescription>
            Creates a client-scoped portal grant and emails a link to{" "}
            <span className="font-mono text-xs">/portal</span>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void sendInvite(e)} className="space-y-3" aria-busy={busy}>
            <div className="text-sm space-y-1">
              <label htmlFor="portal-client-select" className="block">
                Client
              </label>
              <select
                id="portal-client-select"
                className="w-full rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2"
                value={selected ?? ""}
                onChange={(e) => setClientId(e.target.value)}
              >
                {(clients ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.isSelf ? " (Self)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-sm space-y-1">
              <label htmlFor="portal-invite-email" className="block">
                Client email
              </label>
              <Input
                id="portal-invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@company.com"
                disabled={!isAdmin || busy}
                aria-describedby={!isAdmin ? "portal-admin-note" : undefined}
              />
            </div>

            <div className="text-sm space-y-1">
              <label htmlFor="portal-invite-role" className="block">
                Portal role
              </label>
              <select
                id="portal-invite-role"
                className="w-full rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2"
                value={role}
                onChange={(e) => setRole(e.target.value as "admin" | "member")}
                disabled={!isAdmin || busy}
                aria-describedby={!isAdmin ? "portal-admin-note" : undefined}
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            <Button
              type="submit"
              className="whitespace-normal h-auto py-2 text-center"
              disabled={!isAdmin || busy || !email.trim() || !selected}
              aria-busy={busy}
              aria-describedby={!isAdmin ? "portal-admin-note" : undefined}
            >
              {busy ? "Inviting…" : "Send portal invite"}
            </Button>

            {!isAdmin ? (
              <p id="portal-admin-note" className="text-xs text-[var(--color-mocha-subtext0)]">
                Admin role required to invite Client Portal users.
              </p>
            ) : null}
            <p
              role="status"
              aria-live="polite"
              className={status ? "text-sm text-[var(--color-brand-sky)]" : "sr-only"}
            >
              {status ?? ""}
            </p>
            <p
              role="alert"
              aria-live="assertive"
              className={error ? "text-sm text-[var(--color-mocha-red)]" : "sr-only"}
            >
              {error ?? ""}
            </p>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Active grants for selected client</CardTitle>
        </CardHeader>
        <CardContent>
          {grants === undefined ? (
            <p className="text-sm text-[var(--color-mocha-subtext0)]">Loading…</p>
          ) : grants.length === 0 ? (
            <p className="text-sm text-[var(--color-mocha-subtext0)]">No grants yet.</p>
          ) : (
            <ul role="list" className="space-y-2 text-sm">
              {grants.map((g) => (
                <li
                  key={g._id}
                  className="flex flex-wrap items-center justify-between gap-2 mc-glass px-3 py-2 rounded-md"
                >
                  <span className="break-all">{g.email}</span>
                  <span className="text-[var(--color-mocha-subtext0)]">
                    {g.role}
                    {g.clerkUserId ? " · claimed" : " · pending"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
