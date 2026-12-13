import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "@/components/auth-screen";
import { validatePlanSearch } from "@/lib/plan-intent";
import { privatePageHead } from "@/lib/seo";

export const Route = createFileRoute("/sign-in")({
  validateSearch: validatePlanSearch,
  head: () => privatePageHead("Sign In"),
  component: () => <AuthScreen mode="sign-in" />,
});
