import { createFileRoute } from "@tanstack/react-router";
import { PortalCrawlPreviewWidget } from "@/components/marketing/portal-crawl-preview-widget";
import { UseCaseDetailView } from "@/components/marketing/use-case-detail-view";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import { USE_CASE_SPECS } from "@/lib/marketing-content";
import { validateStrictPlanSearch } from "@/lib/plan-intent";
import { buildUseCaseDetailJsonLd, publicPageHead } from "@/lib/seo";

const SPEC = USE_CASE_SPECS["agency-client-portal"];
const JSON_LD = buildUseCaseDetailJsonLd("agency-client-portal");

export const Route = createFileRoute("/use-cases_/agency-client-portal")({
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
  component: AgencyClientPortalUseCasePage,
});

function AgencyClientPortalUseCasePage() {
  const search = Route.useSearch();
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  return (
    <UseCaseDetailView
      spec={SPEC}
      auth={auth}
      selectedPlan={search.plan ?? null}
      previewSlot={
        <PortalCrawlPreviewWidget
          auth={auth}
          sectionId="portal-preview"
          defaultTab="shared_findings"
          selectedPlan={search.plan ?? null}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="use_case_portal_preview"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="use_case_client_portal"
          className="border-b border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />
      }
    />
  );
}
