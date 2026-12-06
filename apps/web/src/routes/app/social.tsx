import type { FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/mc/card";
import { Input } from "@/components/mc/input";

export const Route = createFileRoute("/app/social")({
  component: SocialPage,
});

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function SocialPage() {
  const clients = useQuery(api.clients.list, {});
  const [clientId, setClientId] = useState("");
  const [weeks, setWeeks] = useState(4);
  const [body, setBody] = useState("");
  const [channel, setChannel] = useState("instagram");
  const [category, setCategory] = useState<"promo" | "edu" | "ugc" | "other">("promo");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [when, setWhen] = useState(() => {
    const d = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    return toLocalDateTimeInput(d);
  });
  // Stabilize query window timestamp so Convex does not re-subscribe every render
  const [dueBeforeMs] = useState(() => Date.now() + 7 * 864e5);

  const effectiveClientId =
    clientId || clients?.find((c) => c.isSelf)?.id || clients?.[0]?.id || "";

  const posts = useQuery(
    api.social.listPosts,
    effectiveClientId
      ? { clientId: effectiveClientId as Id<"clients">, lookAheadWeeks: weeks }
      : "skip",
  );

  const schedule = useMutation(api.social.schedulePost);
  const disapprove = useMutation(api.social.disapprove);
  const updatePost = useMutation(api.social.updatePost);
  const recycle = useMutation(api.social.recyclePost);
  const attemptPublish = useMutation(api.socialPublish.attemptPublish);

  const due = useQuery(
    api.socialPublish.listDue,
    effectiveClientId
      ? { clientId: effectiveClientId as Id<"clients">, beforeMs: dueBeforeMs }
      : "skip",
  );

  const byDay = useMemo(() => {
    const map = new Map<string, NonNullable<typeof posts>>();
    for (const p of posts ?? []) {
      const day = new Date(p.scheduledAt).toLocaleDateString();
      const list = map.get(day) ?? [];
      list.push(p);
      map.set(day, list);
    }
    return [...map.entries()];
  }, [posts]);

  async function addPost(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!body.trim() || !effectiveClientId || busy) return;
    const scheduledAt = new Date(when).getTime();
    if (!Number.isFinite(scheduledAt)) {
      setError("Choose a valid publish date and time.");
      return;
    }
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await schedule({
        clientId: effectiveClientId as Id<"clients">,
        body: body.trim(),
        channel,
        scheduledAt,
        category,
      });
      setBody("");
      setNote("Post scheduled as approved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not schedule post.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Social Calendar</h1>
        <p className="text-[var(--color-mocha-subtext0)] max-w-[42rem] text-sm">
          Schedule posts into a look-ahead approval calendar. Posts publish on schedule unless
          disapproved or edited before publish time.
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

      <div className="flex flex-wrap gap-3 items-end">
        <div className="text-sm space-y-1">
          <label htmlFor="social-client-select" className="block">
            Client
          </label>
          <select
            id="social-client-select"
            className="block rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2"
            value={effectiveClientId}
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
          <label htmlFor="social-weeks-input" className="block">
            Look-ahead weeks (1–12)
          </label>
          <Input
            id="social-weeks-input"
            type="number"
            min={1}
            max={12}
            value={weeks}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              setWeeks(Number.isFinite(parsed) ? Math.max(1, Math.min(parsed, 12)) : 4);
            }}
            className="w-28"
          />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Schedule post</CardTitle>
          <CardDescription>
            Created as <strong>approved</strong> by default
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void addPost(e)} className="space-y-3" aria-busy={busy}>
            <div className="space-y-1 text-sm">
              <label htmlFor="social-post-body" className="block text-[var(--color-mocha-subtext1)]">
                Post copy
              </label>
              <textarea
                id="social-post-body"
                className="w-full min-h-20 rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2 text-sm"
                placeholder="Write post copy…"
                value={body}
                disabled={busy}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap gap-3 items-end">
              <div className="text-xs space-y-1">
                <label htmlFor="social-channel-select" className="block">
                  Channel
                </label>
                <select
                  id="social-channel-select"
                  className="rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2 text-sm"
                  value={channel}
                  disabled={busy}
                  onChange={(e) => setChannel(e.target.value)}
                >
                  <option value="instagram">Instagram</option>
                  <option value="facebook">Facebook</option>
                  <option value="google_business">Google Business Profile</option>
                  <option value="linkedin">LinkedIn</option>
                </select>
              </div>

              <div className="text-xs space-y-1">
                <label htmlFor="social-category-select" className="block">
                  Category
                </label>
                <select
                  id="social-category-select"
                  className="rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2 text-sm"
                  value={category}
                  disabled={busy}
                  onChange={(e) =>
                    setCategory(e.target.value as "promo" | "edu" | "ugc" | "other")
                  }
                >
                  <option value="promo">Promo</option>
                  <option value="edu">Educational</option>
                  <option value="ugc">UGC / Review</option>
                  <option value="other">Seasonal / Other</option>
                </select>
              </div>

              <div className="text-xs space-y-1">
                <label htmlFor="social-when-input" className="block">
                  Publish date &amp; time
                </label>
                <Input
                  id="social-when-input"
                  type="datetime-local"
                  value={when}
                  disabled={busy}
                  onChange={(e) => setWhen(e.target.value)}
                  className="w-auto"
                />
              </div>

              <Button
                type="submit"
                disabled={busy || !body.trim() || !effectiveClientId}
                aria-busy={busy}
              >
                {busy ? "Scheduling…" : "Schedule (approved)"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {due && due.length > 0 ? (
        <p className="text-xs text-[var(--color-mocha-peach)]">
          {due.length} post(s) due within the next 7 days and approved for publish.
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Approval Calendar</CardTitle>
          <CardDescription>
            {weeks}-week look-ahead · posts publish unless disapproved
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {posts === undefined ? (
            <p className="text-sm text-[var(--color-mocha-subtext0)]">Loading…</p>
          ) : byDay.length === 0 ? (
            <p className="text-sm text-[var(--color-mocha-subtext0)]">No posts scheduled in this window.</p>
          ) : (
            byDay.map(([day, list]) => (
              <div key={day}>
                <h3 className="text-sm font-medium text-[var(--color-brand-sky)] mb-2">{day}</h3>
                <ul className="space-y-2">
                  {list.map((p) => (
                    <li
                      key={p.id}
                      className="mc-glass px-4 py-3 rounded-[var(--radius-md)] space-y-2"
                    >
                      <div className="flex flex-wrap justify-between gap-2 text-sm">
                        <span className="font-medium">{p.channel}</span>
                        <span className="text-xs">
                          {new Date(p.scheduledAt).toLocaleString()} ·{" "}
                          <span
                            className={
                              p.status === "disapproved"
                                ? "text-[var(--color-mocha-red)]"
                                : p.status === "failed"
                                  ? "text-[var(--color-mocha-peach)]"
                                  : "text-[var(--color-mocha-green)]"
                            }
                          >
                            {p.status}
                          </span>
                        </span>
                      </div>
                      <p className="text-sm">{p.body}</p>
                      {p.editNotes ? (
                        <p className="text-xs text-[var(--color-mocha-subtext0)]">
                          Notes: {p.editNotes}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        {p.status !== "disapproved" ? (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setError(null);
                              void disapprove({
                                postId: p.id as Id<"socialPosts">,
                                editNotes: "Disapproved in calendar",
                              })
                                .then(() => setNote("Post marked disapproved."))
                                .catch((err) =>
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : "Could not disapprove post.",
                                  ),
                                );
                            }}
                          >
                            Disapprove
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setError(null);
                              void updatePost({
                                postId: p.id as Id<"socialPosts">,
                                patch: { status: "approved" },
                              })
                                .then(() => setNote("Post re-approved."))
                                .catch((err) =>
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : "Could not re-approve post.",
                                  ),
                                );
                            }}
                          >
                            Re-approve
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            setError(null);
                            void recycle({
                              postId: p.id as Id<"socialPosts">,
                              scheduledAt: Date.now() + 14 * 864e5,
                            })
                              .then(() => setNote("Recycled post +14 days."))
                              .catch((err) =>
                                setError(
                                  err instanceof Error ? err.message : "Could not recycle post.",
                                ),
                              );
                          }}
                        >
                          Recycle +14d
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => {
                            setError(null);
                            void attemptPublish({ postId: p.id as Id<"socialPosts"> })
                              .then(() => setNote("Publish triggered."))
                              .catch((err) =>
                                setError(
                                  err instanceof Error ? err.message : "Could not publish post.",
                                ),
                              );
                          }}
                        >
                          Publish now
                        </Button>
                        {import.meta.env.DEV ? (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              setError(null);
                              void attemptPublish({
                                postId: p.id as Id<"socialPosts">,
                                forceFail: true,
                              })
                                .then(() => setNote("Simulated publish failure & reschedule."))
                                .catch((err) =>
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : "Failed to simulate failure.",
                                  ),
                                );
                            }}
                          >
                            Simulate fail → reschedule
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
