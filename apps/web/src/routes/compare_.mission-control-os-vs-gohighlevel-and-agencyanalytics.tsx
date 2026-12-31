import { createFileRoute } from "@tanstack/react-router";
import { CompareDetailView } from "@/components/marketing/compare-detail-view";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import { COMPARE_SPECS } from "@/lib/marketing-content";
import { validateCompareDetailSearch } from "@/lib/compare-guide-export";
import { buildCompareDetailJsonLd, publicPageHead } from "@/lib/seo";

const SPEC = COMPARE_SPECS["mission-control-os-vs-gohighlevel-and-agencyanalytics"];
const JSON_LD = buildCompareDetailJsonLd("mission-control-os-vs-gohighlevel-and-agencyanalytics");

export const Route = createFileRoute(
  "/compare_/mission-control-os-vs-gohighlevel-and-agencyanalytics",
)({
  validateSearch: validateCompareDetailSearch,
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
  // Re-validate through validateCompareDetailSearch so rejected query keys from __root's
  // parentSearch merge (`{ ...parentSearch, ...strictSearch }`) can never leak into route state.
  const search = validateCompareDetailSearch(Route.useSearch() as Record<string, unknown>);
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  return (
    <CompareDetailView
      spec={SPEC}
      auth={auth}
      selectedPlan={search.plan ?? null}
      seats={search.seats ?? null}
      incomingAttributionSource={search.src ?? null}
      activePlan={activePlan}
      hasActiveSubscription={hasActiveSubscription}
    />
  );
}
