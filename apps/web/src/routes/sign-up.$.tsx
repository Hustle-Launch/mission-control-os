import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "@/components/auth-screen";
import { privatePageHead } from "@/lib/seo";

/** Catch-all for Clerk path routing (/sign-up/* multi-step + OAuth callbacks). */
export const Route = createFileRoute("/sign-up/$")({
  head: () => privatePageHead("Create Agency"),
  component: () => <AuthScreen mode="sign-up" />,
});
