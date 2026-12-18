import { createFileRoute } from "@tanstack/react-router";
import { UseCaseDetailView } from "@/components/marketing/use-case-detail-view";
import { useMarketingAuth } from "@/lib/marketing-auth";
import { USE_CASE_SPECS } from "@/lib/marketing-content";
import { validateStrictPlanSearch } from "@/lib/plan-intent";
import { buildUseCaseDetailJsonLd, publicPageHead } from "@/lib/seo";

const SPEC = USE_CASE_SPECS["dual-agency-and-client-crm"];
const JSON_LD = buildUseCaseDetailJsonLd("dual-agency-and-client-crm");

export const Route = createFileRoute("/use-cases_/dual-agency-and-client-crm")({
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
  component: DualAgencyAndClientCrmUseCasePage,
});

function DualAgencyAndClientCrmUseCasePage() {
  const search = Route.useSearch();
  const auth = useMarketingAuth();
  return <UseCaseDetailView spec={SPEC} auth={auth} selectedPlan={search.plan ?? null} />;
}
