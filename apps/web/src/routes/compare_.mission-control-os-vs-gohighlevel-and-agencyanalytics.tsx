import { createFileRoute } from "@tanstack/react-router";
import { CompareDetailView } from "@/components/marketing/compare-detail-view";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import { COMPARE_SPECS } from "@/lib/marketing-content";
import { validateStrictPlanSearch } from "@/lib/plan-intent";
import { buildCompareDetailJsonLd, publicPageHead } from "@/lib/seo";

const SPEC = COMPARE_SPECS["mission-control-os-vs-gohighlevel-and-agencyanalytics"];
const JSON_LD = buildCompareDetailJsonLd("mission-control-os-vs-gohighlevel-and-agencyanalytics");

export const Route = createFileRoute(
  "/compare_/mission-control-os-vs-gohighlevel-and-agencyanalytics",
)({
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
  component: CompareAgencyCrmPortalsPage,
});

function CompareAgencyCrmPortalsPage() {
  const search = Route.useSearch();
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  return (
    <CompareDetailView
      spec={SPEC}
      auth={auth}
      selectedPlan={search.plan ?? null}
      activePlan={activePlan}
      hasActiveSubscription={hasActiveSubscription}
    />
  );
}
