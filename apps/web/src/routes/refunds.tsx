import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal-page";
import { publicPageHead } from "@/lib/seo";

export const Route = createFileRoute("/refunds")({
  head: () =>
    publicPageHead({
      title: "Refund & Cancellation Policy · Mission Control OS",
      description:
        "Subscription cancellation, plan change, and refund terms for Mission Control OS agency plans.",
      path: "/refunds",
    }),
  component: RefundsPage,
});

function RefundsPage() {
  return (
    <LegalPage title="Refund & Cancellation Policy" updatedAt="December 6, 2026">
      <p>
        Mission Control OS offers recurring agency subscriptions managed through Stripe Checkout
        and the Stripe Customer Billing Portal. This policy explains how cancellations, plan
        changes, and refund requests are handled.
      </p>

      <h2>1. Cancellations</h2>
      <p>
        Workspace administrators may cancel a subscription at any time from{" "}
        <strong>Billing &amp; Settings</strong> or via the Stripe Customer Billing Portal. Once
        canceled, your subscription will not renew on the next billing date.
      </p>

      <h2>2. Upgrades and Downgrades</h2>
      <p>
        Plan tier changes are managed directly through the Stripe Customer Billing Portal. Any
        proration or credit adjustment is calculated transparently by Stripe before you confirm the
        change.
      </p>

      <h2>3. Refund Requests</h2>
      <p>
        If you were billed in error, experienced a duplicate charge, or ran into an unresolved
        onboarding issue within fourteen (14) days of your initial paid charge, contact{" "}
        <a href="mailto:billing@hustlelaunch.com" className="underline">
          billing@hustlelaunch.com
        </a>{" "}
        with your agency name and invoice details. Approved refunds are issued back to the
        original payment method via Stripe.
      </p>

      <h2>4. Billing Support</h2>
      <p>
        For invoice receipts, tax updates, or billing assistance, email{" "}
        <a href="mailto:billing@hustlelaunch.com" className="underline">
          billing@hustlelaunch.com
        </a>
        .
      </p>
    </LegalPage>
  );
}
