import {
  MarketingBreadcrumb,
  PublicFooter,
  PublicHeader,
} from "@/components/marketing/public-chrome";
import { useMarketingAuth } from "@/lib/marketing-auth";

export function LegalPage({
  title,
  breadcrumbLabel,
  updatedAt,
  children,
}: {
  title: string;
  breadcrumbLabel?: string;
  updatedAt: string;
  children: React.ReactNode;
}) {
  const auth = useMarketingAuth();

  return (
    <div className="mc-light-surface min-h-dvh bg-[#FCFCF9] text-[#0b0b0f] dark:bg-[#09090b] dark:text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-[#0b0b0f] focus:px-4 focus:py-2 focus:text-[14px] focus:font-semibold focus:text-white dark:focus:bg-white dark:focus:text-zinc-900"
      >
        Skip to content
      </a>

      <PublicHeader auth={auth} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-[760px] px-4 pb-10 pt-5 focus:outline-none sm:px-6 sm:py-14"
      >
        <MarketingBreadcrumb
          items={[{ label: "Home", to: "/" }, { label: breadcrumbLabel ?? title }]}
        />

        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-600 dark:text-zinc-400">
          Legal · Mission Control OS
        </p>
        <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-zinc-900 sm:text-[36px] dark:text-white">
          {title}
        </h1>
        <p className="mt-2 text-[13px] text-zinc-600 dark:text-zinc-400">
          Last updated: {updatedAt}
        </p>

        <div className="mt-8 space-y-6 text-[15px] leading-7 text-zinc-700 dark:text-zinc-300 [&_h2]:mt-8 [&_h2]:text-[19px] [&_h2]:font-semibold [&_h2]:text-zinc-900 dark:[&_h2]:text-white [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
          {children}
        </div>
      </main>

      <PublicFooter auth={auth} />
    </div>
  );
}
