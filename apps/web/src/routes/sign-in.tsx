import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "@/components/auth-screen";
import { privatePageHead } from "@/lib/seo";

export const Route = createFileRoute("/sign-in")({
  head: () => privatePageHead("Sign In"),
  component: () => <AuthScreen mode="sign-in" />,
});
