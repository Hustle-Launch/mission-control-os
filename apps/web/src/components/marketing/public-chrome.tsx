import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { UserButton } from "@clerk/tanstack-react-start";
import { ArrowRight, ChevronDown, ChevronRight } from "lucide-react";
import { LogoLockup } from "@/components/mc/logo";
import { GITHUB_REPO_URL, SALES_EMAIL } from "@/lib/seo";
import { useMarketingAuth, type MarketingAuthState } from "@/lib/marketing-auth";

export type BreadcrumbEntry = {
  readonly label: string;
  readonly to?: "/" | "/use-cases" | "/compare" | "/docs" | "/security";
};

export function MarketingBreadcrumb({ items }: { items: ReadonlyArray<BreadcrumbEntry> }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="mb-2 text-[13px] text-zinc-600 sm:mb-4 dark:text-zinc-400"
    >
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-0">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={item.label} className="inline-flex items-center gap-1.5">
              {index > 0 ? (
                <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">
                  /
                </span>
              ) : null}
              {item.to && !isLast ? (
                <Link
                  to={item.to}
                  activeOptions={{ exact: true }}
                  className="inline-flex min-h-[44px] items-center underline-offset-4 hover:text-zinc-900 hover:underline sm:min-h-0 dark:hover:text-white"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className="font-medium text-zinc-900 dark:text-zinc-100"
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function PublicHeader({ auth }: { auth?: MarketingAuthState }) {
  const internalAuth = useMarketingAuth();
  const { isReadySignedIn, needsAgencySetup } = auth ?? internalAuth;
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const isUseCasesChild = pathname.startsWith("/use-cases/");
  const isCompareChild = pathname.startsWith("/compare/");
  const isMoreChildActive =
    pathname === "/compare" || isCompareChild || pathname === "/for-agencies";

  const [moreOpen, setMoreOpen] = useState(false);
  const morePanelId = useId();
  const headerRef = useRef<HTMLElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMoreOpen(false);
        moreBtnRef.current?.focus();
      }
    }

    function onPointerDown(e: PointerEvent) {
      if (!headerRef.current?.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    }

    function onFocusIn(e: FocusEvent) {
      if (!headerRef.current?.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    }

    const mq = typeof window !== "undefined" ? window.matchMedia("(min-width: 640px)") : null;
    function onMediaChange(e: MediaQueryListEvent) {
      if (e.matches) {
        setMoreOpen(false);
      }
    }

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    mq?.addEventListener?.("change", onMediaChange);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      mq?.removeEventListener?.("change", onMediaChange);
    };
  }, [moreOpen]);

  const desktopLinkBase =
    "whitespace-nowrap inline-flex min-h-[44px] items-center rounded-full px-[7px] xl:px-[10px] py-[6px] transition hover:bg-black/[0.04] hover:text-zinc-900 focus-visible:outline-[#0284c7] dark:hover:bg-white/10 dark:hover:text-white dark:focus-visible:outline-sky-400";
  const desktopLinkActive =
    "whitespace-nowrap inline-flex min-h-[44px] items-center rounded-full bg-black/[0.06] px-[7px] xl:px-[10px] py-[6px] font-semibold text-zinc-900 focus-visible:outline-[#0284c7] dark:bg-white/15 dark:text-white dark:focus-visible:outline-sky-400";

  const mobileLinkBase =
    "shrink-0 whitespace-nowrap min-h-[44px] min-w-[44px] items-center justify-center px-[4px] sm:px-[8px] transition hover:text-zinc-900 focus-visible:outline-[#0284c7] dark:hover:text-white dark:focus-visible:outline-sky-400";
  const mobileLinkActive =
    "shrink-0 whitespace-nowrap min-h-[44px] min-w-[44px] items-center justify-center px-[4px] sm:px-[8px] font-semibold text-zinc-900 underline underline-offset-4 focus-visible:outline-[#0284c7] dark:text-white dark:focus-visible:outline-sky-400";

  const drawerRowLayout =
    "flex min-h-[44px] w-full items-center justify-between rounded-lg px-[12px] text-[13px] transition focus-visible:outline-[#0284c7] dark:focus-visible:outline-sky-400";
  const drawerRowInactive =
    "font-medium text-zinc-800 hover:bg-black/[0.04] dark:text-zinc-200 dark:hover:bg-white/10";
  const drawerRowActive =
    "bg-black/[0.06] font-semibold text-zinc-900 dark:bg-white/15 dark:text-white";

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-50 border-b border-black/[0.06] bg-[#FCFCF9]/90 backdrop-blur-xl supports-[backdrop-filter]:bg-[#FCFCF9]/80 dark:border-white/10 dark:bg-[#09090b]/90 dark:supports-[backdrop-filter]:bg-[#09090b]/80"
    >
      <div className="mx-auto flex min-h-[56px] max-w-[1200px] items-center justify-between gap-[8px] px-[12px] sm:gap-[12px] sm:px-[20px] lg:gap-[8px] lg:px-[16px] xl:gap-[16px] xl:px-[24px]">
        <Link
          to="/"
          activeOptions={{ exact: true, includeSearch: false }}
          className="inline-flex min-h-[44px] shrink-0 items-center"
          aria-label="Mission Control OS home"
        >
          <LogoLockup
            size="sm"
            className="[&_span]:!text-[#0b0b0f] dark:[&_span]:!text-white"
          />
        </Link>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-[2px] text-[13px] font-medium text-zinc-600 lg:flex xl:gap-[4px] dark:text-zinc-300"
        >
          <Link
            to="/use-cases"
            activeOptions={{ exact: true, includeSearch: false }}
            className={isUseCasesChild ? desktopLinkActive : desktopLinkBase}
            activeProps={{ className: desktopLinkActive }}
          >
            Use Cases
          </Link>
          <Link
            to="/compare"
            activeOptions={{ exact: true, includeSearch: false }}
            className={isCompareChild ? desktopLinkActive : desktopLinkBase}
            activeProps={{ className: desktopLinkActive }}
          >
            Compare
          </Link>
          <Link
            to="/for-agencies"
            activeOptions={{ exact: true, includeSearch: false }}
            className={desktopLinkBase}
            activeProps={{ className: desktopLinkActive }}
          >
            For Agencies
          </Link>
          <Link
            to="/pricing"
            activeOptions={{ exact: true, includeSearch: false }}
            className={desktopLinkBase}
            activeProps={{ className: desktopLinkActive }}
          >
            Pricing
          </Link>
          <Link
            to="/docs"
            activeOptions={{ exact: true, includeSearch: false }}
            className={desktopLinkBase}
            activeProps={{ className: desktopLinkActive }}
          >
            Docs
          </Link>
          <Link
            to="/security"
            activeOptions={{ exact: true, includeSearch: false }}
            className={desktopLinkBase}
            activeProps={{ className: desktopLinkActive }}
          >
            Security
          </Link>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={desktopLinkBase}
          >
            GitHub
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </nav>

        <div className="flex shrink-0 items-center gap-[6px] sm:gap-[8px]">
          {needsAgencySetup ? (
            <>
              <Link
                to="/select-agency"
                className="inline-flex min-h-[44px] items-center gap-[6px] whitespace-nowrap rounded-full bg-[#0b0b0f] px-[12px] py-[8px] text-[13px] font-medium text-white shadow-sm transition hover:bg-zinc-800 focus-visible:outline-[#0284c7] xl:px-[16px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
              >
                <span className="xl:hidden">Finish setup</span>
                <span className="hidden xl:inline">Finish agency setup</span>
                <ArrowRight
                  className="hidden h-[14px] w-[14px] shrink-0 sm:inline"
                  aria-hidden="true"
                />
              </Link>
              <UserButton
                appearance={{
                  elements: {
                    userButtonTrigger: "min-h-[44px] min-w-[44px] flex items-center justify-center",
                  },
                }}
              />
            </>
          ) : isReadySignedIn ? (
            <>
              <Link
                to="/app"
                className="inline-flex min-h-[44px] items-center gap-[6px] whitespace-nowrap rounded-full bg-[#0b0b0f] px-[12px] py-[8px] text-[13px] font-medium text-white shadow-sm transition hover:bg-zinc-800 focus-visible:outline-[#0284c7] xl:px-[16px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
              >
                <span className="sm:hidden">Cockpit</span>
                <span className="hidden sm:inline">Open Cockpit</span>
                <ArrowRight
                  className="hidden h-[14px] w-[14px] shrink-0 sm:inline"
                  aria-hidden="true"
                />
              </Link>
              <UserButton
                appearance={{
                  elements: {
                    userButtonTrigger: "min-h-[44px] min-w-[44px] flex items-center justify-center",
                  },
                }}
              />
            </>
          ) : (
            <>
              <Link
                to="/sign-in"
                className="hidden min-h-[44px] items-center whitespace-nowrap rounded-full px-[12px] py-[8px] text-[13px] font-medium text-zinc-700 transition hover:bg-black/[0.06] hover:text-zinc-900 focus-visible:outline-[#0284c7] sm:inline-flex xl:px-[16px] dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white dark:focus-visible:outline-sky-400"
              >
                Log in
              </Link>
              <Link
                to="/sign-up"
                className="inline-flex min-h-[44px] items-center gap-[4px] whitespace-nowrap rounded-full bg-[#0b0b0f] px-[12px] py-[8px] text-[13px] font-medium text-white shadow-sm transition hover:bg-zinc-800 focus-visible:outline-[#0284c7] xl:px-[16px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
              >
                Create agency
                <ChevronRight
                  className="hidden h-[14px] w-[14px] shrink-0 opacity-70 sm:inline"
                  aria-hidden="true"
                />
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Mobile & tablet secondary nav strip: 0px overflow at 375px & 640px, >=44px touch targets */}
      <nav
        aria-label="Mobile quick links"
        className="flex items-center justify-around border-t border-black/[0.06] px-[4px] text-[12px] font-medium text-zinc-700 sm:px-[8px] sm:text-[13px] lg:hidden dark:border-white/10 dark:text-zinc-300"
      >
        <Link
          to="/use-cases"
          activeOptions={{ exact: true, includeSearch: false }}
          className={`inline-flex ${isUseCasesChild ? mobileLinkActive : mobileLinkBase}`}
          activeProps={{ className: `inline-flex ${mobileLinkActive}` }}
        >
          Use Cases
        </Link>
        <Link
          to="/compare"
          activeOptions={{ exact: true, includeSearch: false }}
          className={`hidden sm:inline-flex ${isCompareChild ? mobileLinkActive : mobileLinkBase}`}
          activeProps={{ className: `hidden sm:inline-flex ${mobileLinkActive}` }}
        >
          Compare
        </Link>
        <Link
          to="/for-agencies"
          activeOptions={{ exact: true, includeSearch: false }}
          className={`hidden sm:inline-flex ${mobileLinkBase}`}
          activeProps={{ className: `hidden sm:inline-flex ${mobileLinkActive}` }}
        >
          For Agencies
        </Link>
        <Link
          to="/pricing"
          activeOptions={{ exact: true, includeSearch: false }}
          className={`inline-flex ${mobileLinkBase}`}
          activeProps={{ className: `inline-flex ${mobileLinkActive}` }}
        >
          Pricing
        </Link>
        <Link
          to="/docs"
          activeOptions={{ exact: true, includeSearch: false }}
          className={`inline-flex ${mobileLinkBase}`}
          activeProps={{ className: `inline-flex ${mobileLinkActive}` }}
        >
          Docs
        </Link>
        <Link
          to="/security"
          activeOptions={{ exact: true, includeSearch: false }}
          className={`inline-flex ${mobileLinkBase}`}
          activeProps={{ className: `inline-flex ${mobileLinkActive}` }}
        >
          Security
        </Link>
        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`hidden sm:inline-flex ${mobileLinkBase}`}
        >
          GitHub
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <button
          ref={moreBtnRef}
          type="button"
          aria-expanded={moreOpen}
          aria-controls={moreOpen ? morePanelId : undefined}
          onClick={() => setMoreOpen((prev) => !prev)}
          className={`inline-flex sm:hidden gap-[2px] ${
            moreOpen || isMoreChildActive ? mobileLinkActive : mobileLinkBase
          }`}
        >
          <span>More</span>
          <ChevronDown
            className={`h-[14px] w-[14px] shrink-0 transition-transform ${
              moreOpen ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>
      </nav>

      {/* Out-of-flow mobile (<640px) disclosure drawer: 0.0px CLS, locked sticky header height */}
      {moreOpen ? (
        <div
          id={morePanelId}
          className="absolute inset-x-0 top-full z-50 border-b border-black/[0.08] bg-[#FCFCF9] px-[12px] py-[8px] shadow-lg sm:hidden dark:border-white/10 dark:bg-[#09090b]"
        >
          <nav aria-label="More navigation links" className="space-y-[4px]">
            <Link
              to="/compare"
              activeOptions={{ exact: true, includeSearch: false }}
              className={drawerRowLayout}
              activeProps={{ className: drawerRowActive }}
              inactiveProps={{
                className: isCompareChild ? drawerRowActive : drawerRowInactive,
              }}
              onClick={() => setMoreOpen(false)}
            >
              <span>Compare Stacks</span>
              <ChevronRight className="h-[14px] w-[14px] shrink-0 opacity-60" aria-hidden="true" />
            </Link>
            <Link
              to="/for-agencies"
              activeOptions={{ exact: true, includeSearch: false }}
              className={drawerRowLayout}
              activeProps={{ className: drawerRowActive }}
              inactiveProps={{ className: drawerRowInactive }}
              onClick={() => setMoreOpen(false)}
            >
              <span>For Agencies</span>
              <ChevronRight className="h-[14px] w-[14px] shrink-0 opacity-60" aria-hidden="true" />
            </Link>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`${drawerRowLayout} ${drawerRowInactive}`}
              onClick={() => setMoreOpen(false)}
            >
              <span>
                GitHub
                <span className="sr-only"> (opens in a new tab)</span>
              </span>
              <ChevronRight className="h-[14px] w-[14px] shrink-0 opacity-60" aria-hidden="true" />
            </a>
            {!isReadySignedIn && !needsAgencySetup ? (
              <Link
                to="/sign-in"
                className={`${drawerRowLayout} ${drawerRowInactive}`}
                onClick={() => setMoreOpen(false)}
              >
                <span>Log in</span>
                <ChevronRight className="h-[14px] w-[14px] shrink-0 opacity-60" aria-hidden="true" />
              </Link>
            ) : null}
          </nav>
        </div>
      ) : null}
    </header>
  );
}

export function PublicFooter({ auth }: { auth?: MarketingAuthState }) {
  const internalAuth = useMarketingAuth();
  const { cockpitDest, needsAgencySetup } = auth ?? internalAuth;

  const linkClass =
    "inline-flex min-h-[44px] items-center transition hover:text-zinc-900 md:min-h-0 md:py-1 dark:hover:text-white";

  return (
    <footer className="border-t border-black/[0.06] bg-white px-4 py-8 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-12 lg:px-8">
      <nav
        aria-label="Footer"
        className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-4 gap-y-6 text-[13px] sm:gap-8 lg:grid-cols-5"
      >
        <div className="col-span-2 lg:col-span-1">
          <Link
            to="/"
            activeOptions={{ exact: true }}
            className="inline-flex min-h-[44px] items-center md:min-h-0"
            aria-label="Mission Control OS home"
          >
            <LogoLockup
              size="sm"
              className="[&_span]:!text-zinc-900 dark:[&_span]:!text-white"
            />
          </Link>
          <p className="mt-3 max-w-[240px] text-[13px] leading-5 text-zinc-600 dark:text-zinc-400">
            Mission Control OS — the operating system for local SEO and digital agencies.
          </p>
          <p className="mt-4 text-[12px] text-zinc-600 dark:text-zinc-400">© 2026 Hustle Launch</p>
        </div>

        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-900 dark:text-white">
            Product
          </p>
          <ul className="mt-2.5 space-y-0.5 text-zinc-600 md:space-y-1.5 dark:text-zinc-400">
            <li>
              <Link
                to="/"
                hash="capabilities"
                activeOptions={{ exact: true, includeHash: true }}
                className={linkClass}
              >
                Capabilities
              </Link>
            </li>
            <li>
              <Link to="/use-cases" activeOptions={{ exact: true }} className={linkClass}>
                Use Cases
              </Link>
            </li>
            <li>
              <Link to="/compare" activeOptions={{ exact: true }} className={linkClass}>
                Compare
              </Link>
            </li>
            <li>
              <Link to="/for-agencies" className={linkClass}>
                For Agencies
              </Link>
            </li>
            <li>
              <Link to="/pricing" className={linkClass}>
                Pricing
              </Link>
            </li>
            <li>
              <Link to="/portal" className={linkClass}>
                Client Portal
              </Link>
            </li>
          </ul>
        </div>

        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-900 dark:text-white">
            Platform
          </p>
          <ul className="mt-2.5 space-y-0.5 text-zinc-600 md:space-y-1.5 dark:text-zinc-400">
            <li>
              <Link to={cockpitDest} className={linkClass}>
                Cockpit
              </Link>
            </li>
            <li>
              <Link
                to="/"
                hash="surfaces"
                activeOptions={{ exact: true, includeHash: true }}
                className={linkClass}
              >
                Surfaces
              </Link>
            </li>
            <li>
              <Link to="/docs" className={linkClass}>
                Docs &amp; Quickstart
              </Link>
            </li>
            <li>
              <Link to="/security" className={linkClass}>
                Security
              </Link>
            </li>
            <li>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                GitHub
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
            <li>
              <a href="/llms.txt" className={linkClass}>
                llms.txt
              </a>
            </li>
          </ul>
        </div>

        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-900 dark:text-white">
            Company &amp; Legal
          </p>
          <ul className="mt-2.5 space-y-0.5 text-zinc-600 md:space-y-1.5 dark:text-zinc-400">
            <li>
              <a href={`mailto:${SALES_EMAIL}`} className={linkClass}>
                Contact
              </a>
            </li>
            <li>
              <Link to="/terms" className={linkClass}>
                Terms of Service
              </Link>
            </li>
            <li>
              <Link to="/privacy" className={linkClass}>
                Privacy Policy
              </Link>
            </li>
            <li>
              <Link to="/refunds" className={linkClass}>
                Refund Policy
              </Link>
            </li>
          </ul>
        </div>

        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-900 dark:text-white">
            Get started
          </p>
          <ul className="mt-2.5 space-y-0.5 text-zinc-600 md:space-y-1.5 dark:text-zinc-400">
            <li>
              <Link to="/sign-up" className={linkClass}>
                Create agency
              </Link>
            </li>
            <li>
              <Link to="/sign-in" className={linkClass}>
                Log in
              </Link>
            </li>
            {needsAgencySetup ? (
              <li>
                <Link to="/select-agency" className={linkClass}>
                  Select agency
                </Link>
              </li>
            ) : null}
          </ul>
        </div>
      </nav>
    </footer>
  );
}
