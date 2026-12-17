import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { OrganizationSwitcher, UserButton } from "@clerk/tanstack-react-start";
import { Menu, X } from "lucide-react";
import { useMcAuth } from "@/lib/clerk-auth";
import { LogoLockup } from "@/components/mc/logo";
import { cn } from "cnfast";
import { useIsAgencyAdmin } from "@/lib/auth-guards";
import { AgentStatusBadge } from "@/components/layout/agent-status";

const nav = [
  { to: "/app", label: "Cockpit" },
  { to: "/app/clients", label: "Clients" },
  { to: "/app/crm", label: "CRM" },
  { to: "/app/pipeline", label: "Pipeline" },
  { to: "/app/tasks", label: "Tasks" },
  { to: "/app/audit", label: "Audit" },
  { to: "/app/jobs", label: "Jobs" },
  { to: "/app/reports", label: "Reports" },
  { to: "/app/social", label: "Social" },
  { to: "/app/email", label: "Email" },
  { to: "/app/connections", label: "Connect" },
  { to: "/app/automations", label: "Automations" },
  { to: "/app/activity", label: "Activity" },
  { to: "/app/portal", label: "Portal setup" },
  { to: "/app/settings", label: "Billing & Settings" },
] as const;

export function CockpitShell({
  children,
  title,
}: {
  children: React.ReactNode;
  title?: string;
}) {
  const { isSignedIn, orgRole } = useMcAuth();
  const isAdmin = useIsAgencyAdmin();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
        menuTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const roleLabel = isAdmin ? "Admin" : orgRole === "org:member" ? "Member" : "Staff";

  return (
    <div className="min-h-dvh flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-[var(--radius-sm)] focus:bg-[var(--color-mocha-crust)] focus:px-4 focus:py-2 focus:text-[14px] focus:font-semibold focus:text-[var(--color-brand-sky)] focus:border focus:border-[var(--color-brand-sky)]"
      >
        Skip to content
      </a>

      <header
        className="mc-glass sticky top-0 z-40 mx-2 mt-2 px-3 py-2 sm:mx-4 sm:mt-4 sm:px-5 sm:py-3"
        style={{ borderRadius: "var(--radius-lg)" }}
      >
        <div className="flex items-center justify-between gap-2 lg:gap-4">
          <Link
            to="/"
            activeOptions={{ exact: true }}
            className="inline-flex min-h-[44px] shrink-0 items-center"
            aria-label="Mission Control home"
          >
            <LogoLockup sky size="sm" />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex flex-wrap items-center gap-1 text-[13px]"
          >
            {nav.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                activeOptions={item.to === "/app" ? { exact: true } : undefined}
                className={cn(
                  "px-2.5 py-1.5 rounded-[var(--radius-xs)] text-[var(--color-mocha-subtext0)] hover:text-[var(--color-brand-sky)] transition-colors",
                )}
                activeProps={{
                  className:
                    "px-2.5 py-1.5 rounded-[var(--radius-xs)] text-[var(--color-brand-sky)] mc-neon-border bg-[color-mix(in_oklab,var(--color-brand-sky)_10%,transparent)]",
                }}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isSignedIn ? (
              <>
                <span className="text-[11px] uppercase tracking-wide text-[var(--color-mocha-subtext0)] hidden xl:inline">
                  {roleLabel}
                </span>
                <span className="hidden xl:inline">
                  <AgentStatusBadge />
                </span>
                <div className="hidden lg:block">
                  <OrganizationSwitcher
                    hidePersonal
                    afterCreateOrganizationUrl="/onboarding"
                    afterSelectOrganizationUrl="/app"
                    appearance={{
                      elements: {
                        rootBox: "flex items-center",
                        organizationSwitcherTrigger:
                          "text-[var(--color-mocha-text)] border border-[var(--color-mocha-surface1)] rounded-md px-2 py-1 text-[13px]",
                      },
                    }}
                  />
                </div>
                <UserButton
                  appearance={{
                    elements: {
                      userButtonTrigger:
                        "min-h-[44px] min-w-[44px] flex items-center justify-center",
                    },
                  }}
                />
              </>
            ) : (
              <div className="text-[12px] text-[var(--color-mocha-subtext0)] hidden lg:block">
                <kbd className="mc-neu px-2 py-1 rounded-[var(--radius-xs)] text-[var(--color-brand-sky)]">
                  ⌘K
                </kbd>{" "}
                palette
              </div>
            )}

            <button
              ref={menuTriggerRef}
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="cockpit-mobile-nav"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] text-[var(--color-mocha-text)] hover:border-[var(--color-brand-sky)] lg:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Always-accessible quick links on mobile (< lg) when menu is collapsed */}
        {!mobileMenuOpen ? (
          <div className="mt-2 flex items-center gap-2 border-t border-[var(--color-mocha-surface1)]/60 pt-2 text-[13px] lg:hidden">
            <Link
              to="/app"
              activeOptions={{ exact: true }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-xs)] border border-[var(--color-mocha-surface1)] px-3 text-[var(--color-mocha-subtext1)] hover:border-[var(--color-brand-sky)] hover:text-[var(--color-brand-sky)]"
              activeProps={{
                className:
                  "inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-xs)] px-3 text-[var(--color-brand-sky)] mc-neon-border bg-[color-mix(in_oklab,var(--color-brand-sky)_10%,transparent)]",
              }}
            >
              Cockpit
            </Link>
            <Link
              to="/app/settings"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-xs)] border border-[var(--color-mocha-surface1)] px-3 text-[var(--color-mocha-subtext1)] hover:border-[var(--color-brand-sky)] hover:text-[var(--color-brand-sky)]"
              activeProps={{
                className:
                  "inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-xs)] px-3 text-[var(--color-brand-sky)] mc-neon-border bg-[color-mix(in_oklab,var(--color-brand-sky)_10%,transparent)]",
              }}
            >
              Billing &amp; Settings
            </Link>
          </div>
        ) : null}

        {/* Collapsible mobile drawer (< lg) — kept outside any CSS transform so Clerk popover positions cleanly */}
        {mobileMenuOpen ? (
          <div
            id="cockpit-mobile-nav"
            className="mt-2 max-h-[70dvh] overflow-y-auto border-t border-[var(--color-mocha-surface1)] pt-3 lg:hidden"
          >
            {isSignedIn ? (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)]/70 p-2.5">
                <div className="min-w-0 flex-1">
                  <OrganizationSwitcher
                    hidePersonal
                    afterCreateOrganizationUrl="/onboarding"
                    afterSelectOrganizationUrl="/app"
                    appearance={{
                      elements: {
                        rootBox: "flex items-center max-w-full",
                        organizationSwitcherTrigger:
                          "min-h-[44px] max-w-full truncate text-[var(--color-mocha-text)] border border-[var(--color-mocha-surface1)] rounded-md px-2.5 py-1.5 text-[13px]",
                      },
                    }}
                  />
                </div>
                <div className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-[var(--color-mocha-subtext0)]">
                  <span>{roleLabel}</span>
                  <AgentStatusBadge />
                </div>
              </div>
            ) : null}

            <nav aria-label="Primary navigation" className="grid grid-cols-2 gap-1.5 text-[13px]">
              {nav.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  activeOptions={item.to === "/app" ? { exact: true } : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-[44px] items-center rounded-[var(--radius-xs)] border border-[var(--color-mocha-surface1)]/60 px-3 py-2 text-[var(--color-mocha-subtext0)] hover:border-[var(--color-brand-sky)] hover:text-[var(--color-brand-sky)] transition-colors"
                  activeProps={{
                    className:
                      "inline-flex min-h-[44px] items-center rounded-[var(--radius-xs)] px-3 py-2 text-[var(--color-brand-sky)] mc-neon-border bg-[color-mix(in_oklab,var(--color-brand-sky)_10%,transparent)]",
                  }}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        ) : null}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 px-3 py-6 sm:px-4 sm:py-8 max-w-[72rem] w-full mx-auto focus:outline-none"
      >
        {title ? (
          <h1 className="text-[24px] sm:text-[28px] font-semibold mb-5 text-[var(--color-mocha-text)] mc-sparse">
            {title}
          </h1>
        ) : null}
        {children}
      </main>
    </div>
  );
}
