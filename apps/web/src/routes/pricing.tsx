import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { validateStrictPlanSearch } from "@/lib/plan-intent";

export const Route = createFileRoute("/pricing")({
  validateSearch: validateStrictPlanSearch,
  beforeLoad: () => {
    throw redirect({
      to: "/",
      hash: "pricing",
      statusCode: 302,
      replace: true,
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=3600",
      },
    });
  },
  component: PricingRedirectFallback,
});

function PricingRedirectFallback() {
  return (
    <main className="min-h-dvh flex flex-col items-center justify-center px-4 text-center gap-3">
      <h1 className="text-lg font-semibold text-[var(--color-mocha-text)]">
        Redirecting to Pricing…
      </h1>
      <p className="text-sm text-[var(--color-mocha-subtext0)]">
        <Link to="/" hash="pricing" className="text-[var(--color-brand-sky)] underline">
          View Mission Control OS pricing
        </Link>
      </p>
    </main>
  );
}
