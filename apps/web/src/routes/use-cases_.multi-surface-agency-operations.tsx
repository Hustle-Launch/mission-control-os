import { createFileRoute } from "@tanstack/react-router";
import { MultiSurfacePreviewWidget } from "@/components/marketing/aeo-surfaces-preview-widget";
import { UseCaseDetailView } from "@/components/marketing/use-case-detail-view";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import { USE_CASE_SPECS } from "@/lib/marketing-content";
import { recommendAgencyPlan } from "@/lib/plan-estimator";
import { buildUseCaseDetailJsonLd, publicPageHead } from "@/lib/seo";
import { validateUseCaseDetailSearch } from "@/lib/workflow-preview-export";

const SPEC = USE_CASE_SPECS["multi-surface-agency-operations"];
const JSON_LD = buildUseCaseDetailJsonLd("multi-surface-agency-operations");

export const Route = createFileRoute("/use-cases_/multi-surface-agency-operations")({
  validateSearch: validateUseCaseDetailSearch,
  head: () =>
    publicPageHead({
      title: SPEC.metaTitle,
      description: SPEC.metaDescription,
      path: SPEC.path,
      ogImage: SPEC.ogImage,
      ogImageAlt: SPEC.ogImageAlt,
      jsonLd: JSON_LD,
    }),
  component: MultiSurfaceAgencyOperationsUseCasePage,
});

function MultiSurfaceAgencyOperationsUseCasePage() {
  // Re-validate through validateUseCaseDetailSearch so rejected query keys from __root's
  // parentSearch merge can never leak into route state.
  const search = validateUseCaseDetailSearch(Route.useSearch() as Record<string, unknown>);
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  const effectiveSelectedPlan =
    search.seats !== undefined ? recommendAgencyPlan(search.seats).planId : (search.plan ?? null);
  return (
    <UseCaseDetailView
      spec={SPEC}
      auth={auth}
      selectedPlan={effectiveSelectedPlan}
      seats={search.seats ?? null}
      incomingAttributionSource={search.src ?? null}
      previewSlot={
        <MultiSurfacePreviewWidget
          auth={auth}
          selectedPlan={effectiveSelectedPlan}
          initialSeats={search.seats ?? null}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="use_case_surfaces_preview"
          incomingAttributionSource={search.src ?? null}
          genericHubSource={SPEC.attributionSource}
          className="border-b border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />
      }
    />
  );
}
