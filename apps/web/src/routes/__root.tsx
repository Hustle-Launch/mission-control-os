/// <reference types="vite/client" />
import * as React from "react";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router";
import { ClerkProvider, useSession } from "@clerk/tanstack-react-start";
import { useAuthForConvex, useMcAuth } from "@/lib/clerk-auth";
import { reconcilePlanIntentSession } from "@/lib/plan-intent";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { CommandPaletteHost } from "@/components/layout/command-palette";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { NotFound } from "@/components/NotFound";
import { convex } from "@/lib/convex";
import { SITE_NAME } from "@/lib/seo";
import appCss from "@/styles/app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { title: SITE_NAME },
      {
        name: "description",
        content:
          "Agency operating system for local SEO and digital agencies — technical audits, dual CRM, social approvals, and a branded client portal.",
      },
      { name: "theme-color", content: "#1e1e2e" },
      { property: "og:site_name", content: SITE_NAME },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      {
        rel: "preload",
        href: "/max/max75.ttf",
        as: "font",
        type: "font/ttf",
        crossOrigin: "anonymous",
      },
      {
        rel: "preload",
        href: "/max/max45.ttf",
        as: "font",
        type: "font/ttf",
        crossOrigin: "anonymous",
      },
      {
        rel: "preload",
        href: "/max/max65.ttf",
        as: "font",
        type: "font/ttf",
        crossOrigin: "anonymous",
      },
      {
        rel: "icon",
        href: "/brand/launch-keyhole-sky.svg",
        type: "image/svg+xml",
      },
    ],
  }),
  errorComponent: (props) => (
    <RootDocument>
      <DefaultCatchBoundary {...props} />
    </RootDocument>
  ),
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
  component: RootComponent,
});

function RootComponent() {
  return (
    <AppProviders>
      <Outlet />
      <CommandPaletteHost />
    </AppProviders>
  );
}

function PlanIntentSessionSync() {
  const { isLoaded, isSignedIn, userId, orgId } = useMcAuth();
  const { session, isLoaded: sessionLoaded } = useSession();

  React.useEffect(() => {
    if (!isLoaded || !sessionLoaded) return;
    const pendingOrgTask = session?.currentTask?.key === "choose-organization";
    reconcilePlanIntentSession({
      isLoaded: true,
      isSignedIn: Boolean(isSignedIn),
      pendingOrgTask,
      userId,
      orgId,
    });
  }, [isLoaded, sessionLoaded, isSignedIn, userId, orgId, session?.currentTask?.key]);

  return null;
}

function AppProviders({ children }: { children: React.ReactNode }) {
  const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as
    | string
    | undefined;

  if (!publishableKey) {
    console.error(
      "Missing VITE_CLERK_PUBLISHABLE_KEY — set in Vercel env or run `clerk env pull` (Vite prefix)",
    );
  }

  // Never pass publishableKey="" — that overrides SSR/middleware init state and
  // leaves Clerk dead (isSignedIn false, SignInButton no-ops).
  const clerkProps = {
    afterSignOutUrl: "/",
    signInUrl: "/sign-in",
    signUpUrl: "/sign-up",
    taskUrls: {
      "choose-organization": "/select-agency",
    },
    ...(publishableKey ? { publishableKey } : {}),
  } as const;

  return (
    <ClerkProvider {...clerkProps}>
      <PlanIntentSessionSync />
      <ConvexProviderWithClerk client={convex} useAuth={useAuthForConvex}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-dvh bg-[var(--color-mocha-base)] text-[var(--color-mocha-text)] antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
