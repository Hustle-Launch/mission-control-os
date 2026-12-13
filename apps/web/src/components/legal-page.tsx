import { Link } from "@tanstack/react-router";
import { LogoLockup } from "@/components/mc/logo";

export function LegalPage({
  title,
  updatedAt,
  children,
}: {
  title: string;
  updatedAt: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mc-light-surface min-h-dvh bg-[#FCFCF9] text-[#0b0b0f] dark:bg-[#09090b] dark:text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-[#0b0b0f] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white dark:focus:bg-white dark:focus:text-zinc-900"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-[#FCFCF9]/85 backdrop-blur-xl dark:border-white/10 dark:bg-[#09090b]/85">
        <div className="mx-auto flex h-14 max-w-[960px] items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="shrink-0">
            <LogoLockup className="scale-[0.72] origin-left [&_span]:!text-[#0b0b0f] dark:[&_span]:!text-white" />
          </Link>
          <nav
            aria-label="Legal navigation"
            className="flex items-center gap-3 text-xs font-medium text-zinc-600 sm:gap-5 sm:text-sm dark:text-zinc-400"
          >
            <Link to="/" hash="pricing" className="hover:text-zinc-900 dark:hover:text-white">
              Pricing
            </Link>
            <Link to="/terms" className="hover:text-zinc-900 dark:hover:text-white">
              Terms
            </Link>
            <Link to="/privacy" className="hover:text-zinc-900 dark:hover:text-white">
              Privacy
            </Link>
            <Link to="/refunds" className="hover:text-zinc-900 dark:hover:text-white">
              Refunds
            </Link>
            <Link
              to="/sign-up"
              className="rounded-full bg-[#0b0b0f] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
            >
              Create agency
            </Link>
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-[760px] px-4 py-12 focus:outline-none sm:px-6 sm:py-16"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500 dark:text-zinc-400">
          Legal · Mission Control OS
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl dark:text-white">
          {title}
        </h1>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Last updated: {updatedAt}
        </p>

        <div className="mt-8 space-y-6 text-sm leading-7 text-zinc-700 dark:text-zinc-300 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-zinc-900 dark:[&_h2]:text-white [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
          {children}
        </div>
      </main>

      <footer className="border-t border-black/[0.06] bg-white px-4 py-8 text-xs text-zinc-500 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-400 sm:px-6">
        <div className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-4">
          <p>© 2026 Hustle Launch · Mission Control OS</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/" className="hover:text-zinc-900 dark:hover:text-white">
              Home
            </Link>
            <Link to="/" hash="pricing" className="hover:text-zinc-900 dark:hover:text-white">
              Pricing
            </Link>
            <Link to="/terms" className="hover:text-zinc-900 dark:hover:text-white">
              Terms
            </Link>
            <Link to="/privacy" className="hover:text-zinc-900 dark:hover:text-white">
              Privacy
            </Link>
            <Link to="/refunds" className="hover:text-zinc-900 dark:hover:text-white">
              Refunds
            </Link>
            <a
              href="mailto:sales@hustlelaunch.com"
              className="hover:text-zinc-900 dark:hover:text-white"
            >
              sales@hustlelaunch.com
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
