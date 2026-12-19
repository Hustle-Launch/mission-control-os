import { createFileRoute } from "@tanstack/react-router";
import { UseCaseDetailView } from "@/components/marketing/use-case-detail-view";
import { SocialReportingPreviewWidget } from "@/components/marketing/workflow-preview-widget";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import { USE_CASE_SPECS } from "@/lib/marketing-content";
import { validateStrictPlanSearch } from "@/lib/plan-intent";
import { buildUseCaseDetailJsonLd, publicPageHead } from "@/lib/seo";

const SPEC = USE_CASE_SPECS["social-approvals-and-reporting"];
const JSON_LD = buildUseCaseDetailJsonLd("social-approvals-and-reporting");

export const Route = createFileRoute("/use-cases_/social-approvals-and-reporting")({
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
  component: SocialApprovalsAndReportingUseCasePage,
});

function SocialApprovalsAndReportingUseCasePage() {
  const search = Route.useSearch();
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  return (
    <UseCaseDetailView
      spec={SPEC}
      auth={auth}
      selectedPlan={search.plan ?? null}
      previewSlot={
        <SocialReportingPreviewWidget
          auth={auth}
          selectedPlan={search.plan ?? null}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="use_case_social_preview"
          className="border-b border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />
      }
    />
  );
}
