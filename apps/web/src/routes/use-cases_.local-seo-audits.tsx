import { createFileRoute } from "@tanstack/react-router";
import { PortalCrawlPreviewWidget } from "@/components/marketing/portal-crawl-preview-widget";
import { UseCaseDetailView } from "@/components/marketing/use-case-detail-view";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import { USE_CASE_SPECS } from "@/lib/marketing-content";
import { validateStrictPlanSearch } from "@/lib/plan-intent";
import { buildUseCaseDetailJsonLd, publicPageHead } from "@/lib/seo";

const SPEC = USE_CASE_SPECS["local-seo-audits"];
const JSON_LD = buildUseCaseDetailJsonLd("local-seo-audits");

export const Route = createFileRoute("/use-cases_/local-seo-audits")({
  validateSearch: validateStrictPlanSearch,
  head: () =>
    publicPageHead({
      title: SPEC.metaTitle,
      description: SPEC.metaDescription,
      path: SPEC.path,
      ogImage: SPEC.ogImage,
      ogImageAlt: SPEC.ogImageAlt,
      jsonLd: JSON_LD,
    }),
  component: LocalSeoAuditsUseCasePage,
});

function LocalSeoAuditsUseCasePage() {
  const search = Route.useSearch();
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  return (
    <UseCaseDetailView
      spec={SPEC}
      auth={auth}
      selectedPlan={search.plan ?? null}
      showCliBuilderLink
      previewSlot={
        <PortalCrawlPreviewWidget
          auth={auth}
          sectionId="crawl-preview"
          defaultTab="crawl_diff_aeo"
          selectedPlan={search.plan ?? null}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="use_case_crawl_preview"
          className="border-b border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />
      }
    />
  );
}
