import { useEffect, useRef, useState, type ReactNode } from "react";
import { useClerk } from "@clerk/tanstack-react-start";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/mc/card";
import { useMcAuth } from "@/lib/clerk-auth";

/**
 * Ensure the Convex Agency + Self Client + CRM workspaces exist for the active Clerk org.
 * - Fast path: if `agencies.getMine` already exists, renders immediately with ZERO write RTT.
 * - Runs `ensureMine` at most once per `orgId` only when `agency === null`.
 * - Anti-hang guard: if Convex auth settles unauthenticated, renders a self-contained recovery
 *   screen instead of mounting queries that would crash with "Unauthenticated".
 */
export function AgencyBootstrap({ children }: { children: ReactNode }) {
  const { orgId, isLoaded } = useMcAuth();
  const { isLoading: convexLoading, isAuthenticated } = useConvexAuth();
  const clerk = useClerk();
  const ensure = useMutation(api.agencies.ensureMine);

  const canQuery = isLoaded && isAuthenticated && Boolean(orgId);
  const agency = useQuery(api.agencies.getMine, canQuery ? {} : "skip");

  const attemptedOrgRef = useRef<string | null>(null);
  const [ensuring, setEnsuring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!canQuery || !orgId) return;
    if (agency !== null) {
      setEnsuring(false);
      setError(null);
      return;
    }
    if (attemptedOrgRef.current === orgId) return;
    attemptedOrgRef.current = orgId;

    let cancelled = false;
    let settled = false;
    setEnsuring(true);
    setError(null);

    void ensure({})
      .then(() => {
        settled = true;
        if (!cancelled) setEnsuring(false);
      })
      .catch((e) => {
        settled = true;
        console.warn("ensureMine", e);
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to initialize agency workspace");
          setEnsuring(false);
        }
      });

    return () => {
      cancelled = true;
      if (!settled) {
        attemptedOrgRef.current = null;
      }
    };
  }, [canQuery, orgId, agency, ensure]);

  // Anti-hang: if Clerk is loaded and Convex settled unauthenticated, render recovery UI
  // instead of mounting children whose Convex queries would throw "Unauthenticated".
  if (isLoaded && !convexLoading && !isAuthenticated && orgId) {
    return (
      <main className="min-h-dvh flex items-center justify-center px-4">
        <Card className="max-w-[28rem] w-full" role="alert">
          <CardHeader>
            <h1 className="text-lg font-semibold text-[var(--color-mocha-text)]">
              Workspace sync paused
            </h1>
            <CardDescription>
              Your session could not authenticate with the workspace backend. Reload the page or
              sign out and back in to reconnect.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button
              type="button"
              className="w-full"
              onClick={() => window.location.reload()}
            >
              Reload workspace
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => void clerk.signOut({ redirectUrl: "/sign-in" })}
            >
              Sign out &amp; sign back in
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (
    orgId &&
    (convexLoading ||
      (canQuery && (agency === undefined || (agency === null && !error) || ensuring)))
  ) {
    return (
      <main className="min-h-dvh flex items-center justify-center text-[var(--color-mocha-subtext0)]">
        <p role="status" aria-live="polite">
          Preparing Agency workspace…
        </p>
      </main>
    );
  }

  return (
    <>
      {error ? (
        <div
          role="alert"
          className="mx-4 mt-4 rounded-[var(--radius-sm)] border border-[var(--color-mocha-peach)] bg-[var(--color-mocha-surface0)] px-4 py-2.5 text-sm text-[var(--color-mocha-peach)]"
        >
          Agency setup issue: {error}. Try reloading or re-selecting your agency.
        </div>
      ) : null}
      {children}
    </>
  );
}
