import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/mc/card";
import { Input } from "@/components/mc/input";
import { useIsAgencyAdmin } from "@/lib/auth-guards";

export const Route = createFileRoute("/app/clients")({
  component: ClientsPage,
});

function ClientsPage() {
  const clients = useQuery(api.clients.list, {});
  const add = useMutation(api.clients.add);
  const removeClient = useMutation(api.clients.remove);
  const updateClient = useMutation(api.clients.update);
  const addLocation = useMutation(api.hierarchy.addLocation);
  const addSite = useMutation(api.hierarchy.addSite);

  const isAdmin = useIsAgencyAdmin();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string>("");
  const [domainDraft, setDomainDraft] = useState("");
  const [locName, setLocName] = useState("Main");
  const [locAddress, setLocAddress] = useState("");
  const [origin, setOrigin] = useState("");
  const [locationId, setLocationId] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedExists = Boolean(selected && (clients ?? []).some((c) => c.id === selected));
  const effectiveClient =
    (selectedExists ? selected : "") ||
    clients?.find((c) => c.isSelf)?.id ||
    clients?.[0]?.id ||
    "";
  const selectedClient = clients?.find((c) => c.id === effectiveClient);

  // Sync controlled domain draft whenever active client changes
  useEffect(() => {
    setDomainDraft(selectedClient?.domain ?? "");
  }, [effectiveClient, selectedClient?.domain]);

  const locations = useQuery(
    api.hierarchy.listLocations,
    effectiveClient ? { clientId: effectiveClient as Id<"clients"> } : "skip",
  );
  const locExists = Boolean(locationId && (locations ?? []).some((l) => l.id === locationId));
  const effectiveLoc = (locExists ? locationId : "") || locations?.[0]?.id || "";
  const sites = useQuery(
    api.hierarchy.listSites,
    effectiveLoc ? { locationId: effectiveLoc as Id<"locations"> } : "skip",
  );

  async function addClient(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    setStatusNote(null);
    try {
      const created = await add({ name: trimmed });
      setName("");
      setSelected(created.id);
      setLocationId("");
      setStatusNote(`Added client "${created.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add client.");
    } finally {
      setLoading(false);
    }
  }

  async function saveDomain(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!effectiveClient || loading) return;
    setLoading(true);
    setError(null);
    setStatusNote(null);
    try {
      await updateClient({
        clientId: effectiveClient as Id<"clients">,
        patch: { domain: domainDraft.trim() },
      });
      setStatusNote(
        domainDraft.trim()
          ? `Saved domain ${domainDraft.trim()}.`
          : "Cleared client domain.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save domain.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteClient(clientId: Id<"clients">, clientName: string) {
    setLoading(true);
    setError(null);
    setStatusNote(null);
    try {
      await removeClient({ clientId });
      setConfirmDeleteId(null);
      if (selected === clientId) {
        setSelected("");
        setLocationId("");
      }
      setStatusNote(`Deleted client "${clientName}" and its associated records.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete client.");
    } finally {
      setLoading(false);
    }
  }

  async function handleAddLocation(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!effectiveClient || !locName.trim() || loading) return;
    setLoading(true);
    setError(null);
    setStatusNote(null);
    try {
      const created = await addLocation({
        clientId: effectiveClient as Id<"clients">,
        name: locName.trim(),
        address: locAddress.trim() || undefined,
      });
      setLocationId(created.id);
      setLocAddress("");
      setStatusNote(`Added location "${created.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add location.");
    } finally {
      setLoading(false);
    }
  }

  async function handleAddSite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!effectiveLoc || !origin.trim() || loading) return;
    setLoading(true);
    setError(null);
    setStatusNote(null);
    try {
      const created = await addSite({
        locationId: effectiveLoc as Id<"locations">,
        origin: origin.trim(),
      });
      setOrigin("");
      setStatusNote(`Added site ${created.origin}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add site.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Clients</h1>
        <p className="text-sm text-[var(--color-mocha-subtext0)]">
          Organize each client&apos;s locations and website origins for technical audits, social
          publishing, and Client Portal access.
        </p>
      </div>

      {statusNote ? (
        <p role="status" aria-live="polite" className="text-sm text-[var(--color-brand-sky)]">
          {statusNote}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-[var(--color-mocha-red)]">
          {error}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add Client</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void addClient(e)} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-[14rem] space-y-1 text-sm">
              <label htmlFor="new-client-name" className="block text-[var(--color-mocha-subtext1)]">
                Client name
              </label>
              <Input
                id="new-client-name"
                placeholder="Acme Dental Group"
                value={name}
                disabled={loading}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={loading || !name.trim()} aria-busy={loading}>
              Add client
            </Button>
          </form>
        </CardContent>
      </Card>

      <ul className="space-y-2" aria-label="Clients list">
        {(clients ?? []).map((c) => (
          <li key={c.id} className="flex flex-wrap gap-2 items-center">
            <button
              type="button"
              aria-pressed={effectiveClient === c.id}
              className={`flex-1 mc-glass px-4 py-3 rounded-[var(--radius-md)] flex justify-between items-center text-left ${
                effectiveClient === c.id ? "mc-neon-border" : ""
              }`}
              onClick={() => {
                setSelected(c.id);
                setLocationId("");
                setConfirmDeleteId(null);
              }}
            >
              <span>
                <span className="font-medium">{c.name}</span>{" "}
                {c.isSelf ? (
                  <span className="text-xs text-[var(--color-brand-flamingo)]">Self Client</span>
                ) : null}
                {c.domain ? (
                  <span className="text-xs text-[var(--color-mocha-subtext0)]"> · {c.domain}</span>
                ) : null}
              </span>
              <span className="text-xs text-[var(--color-mocha-subtext0)]">
                {effectiveClient === c.id ? "Selected" : "Select"}
              </span>
            </button>

            {!c.isSelf && isAdmin ? (
              confirmDeleteId === c.id ? (
                <div
                  role="group"
                  aria-label={`Confirm delete ${c.name}`}
                  className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-mocha-red)] px-2.5 py-1.5"
                >
                  <span className="text-xs text-[var(--color-mocha-red)]">Delete?</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={loading}
                    onClick={() => void handleDeleteClient(c.id as Id<"clients">, c.name)}
                  >
                    Confirm
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={loading}
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Delete client ${c.name}`}
                  onClick={() => setConfirmDeleteId(c.id)}
                >
                  Delete
                </Button>
              )
            ) : null}
          </li>
        ))}
      </ul>

      {effectiveClient ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Primary domain — {selectedClient?.name ?? "Selected client"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void saveDomain(e)} className="flex flex-wrap gap-2 items-end">
              <div className="flex-1 min-w-[14rem] space-y-1 text-sm">
                <label htmlFor="client-domain-input" className="block text-[var(--color-mocha-subtext1)]">
                  Primary domain
                </label>
                <Input
                  id="client-domain-input"
                  placeholder="clientdomain.com"
                  value={domainDraft}
                  disabled={loading}
                  onChange={(e) => setDomainDraft(e.target.value)}
                />
              </div>
              <Button type="submit" variant="secondary" disabled={loading} aria-busy={loading}>
                Save domain
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {effectiveClient ? (
        <div className="grid md:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Locations</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={(e) => void handleAddLocation(e)} className="space-y-2 text-sm">
                <div className="space-y-1">
                  <label htmlFor="location-name-input" className="block text-[var(--color-mocha-subtext1)]">
                    Location name
                  </label>
                  <Input
                    id="location-name-input"
                    placeholder="Downtown Office"
                    value={locName}
                    disabled={loading}
                    onChange={(e) => setLocName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="location-address-input" className="block text-[var(--color-mocha-subtext1)]">
                    Address (optional)
                  </label>
                  <Input
                    id="location-address-input"
                    placeholder="123 Main St, Austin, TX"
                    value={locAddress}
                    disabled={loading}
                    onChange={(e) => setLocAddress(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={loading || !locName.trim()} aria-busy={loading}>
                  Add location
                </Button>
              </form>
              <ul className="text-sm space-y-1">
                {(locations ?? []).length === 0 ? (
                  <li className="text-xs text-[var(--color-mocha-subtext0)]">No locations yet.</li>
                ) : (
                  (locations ?? []).map((l) => (
                    <li key={l.id}>
                      <button
                        type="button"
                        aria-pressed={effectiveLoc === l.id}
                        className={`w-full text-left px-2.5 py-1.5 rounded ${
                          effectiveLoc === l.id
                            ? "mc-neon-border text-[var(--color-brand-sky)]"
                            : "hover:bg-[var(--color-mocha-surface0)]"
                        }`}
                        onClick={() => setLocationId(l.id)}
                      >
                        {l.name}
                        {l.address ? ` · ${l.address}` : ""}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sites</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={(e) => void handleAddSite(e)} className="space-y-2 text-sm">
                <div className="space-y-1">
                  <label htmlFor="site-origin-input" className="block text-[var(--color-mocha-subtext1)]">
                    Website URL
                  </label>
                  <Input
                    id="site-origin-input"
                    type="url"
                    placeholder="https://clientdomain.com"
                    value={origin}
                    disabled={loading || !effectiveLoc}
                    onChange={(e) => setOrigin(e.target.value)}
                  />
                </div>
                {!effectiveLoc ? (
                  <p className="text-xs text-[var(--color-mocha-subtext0)]">
                    Add a location first before attaching a website URL.
                  </p>
                ) : null}
                <Button
                  type="submit"
                  disabled={loading || !effectiveLoc || !origin.trim()}
                  aria-busy={loading}
                >
                  Add site origin
                </Button>
              </form>
              <ul className="text-sm space-y-1 font-mono">
                {(sites ?? []).length === 0 ? (
                  <li className="font-sans text-xs text-[var(--color-mocha-subtext0)]">
                    No websites added for this location.
                  </li>
                ) : (
                  (sites ?? []).map((s) => (
                    <li key={s.id} className="mc-glass px-2.5 py-1.5 rounded">
                      {s.origin}
                    </li>
                  ))
                )}
              </ul>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {!isAdmin ? (
        <p className="text-xs text-[var(--color-mocha-subtext0)]">
          Member role — deleting clients and inviting Client Portal users require Admin permission.
        </p>
      ) : null}
    </div>
  );
}
