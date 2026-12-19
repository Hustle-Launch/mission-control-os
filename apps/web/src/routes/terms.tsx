import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal-page";
import { LEGAL_PAGE_META } from "@/lib/marketing-content";
import { buildLegalPageJsonLd, publicPageHead } from "@/lib/seo";

const META = LEGAL_PAGE_META.terms;
const JSON_LD = buildLegalPageJsonLd("terms");

export const Route = createFileRoute("/terms")({
  head: () =>
    publicPageHead({
      title: META.metaTitle,
      description: META.metaDescription,
      path: META.path,
      ogImage: META.ogImage,
      ogImageAlt: META.ogImageAlt,
      jsonLd: JSON_LD,
    }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage
      title={META.heading}
      breadcrumbLabel={META.breadcrumbLabel}
      updatedAt={META.updatedAt}
    >
      <p>
        These Terms of Service govern your access to and use of Mission Control OS, operated by
        Hustle Launch (&ldquo;we,&rdquo; &ldquo;us,&rdquo; or &ldquo;our&rdquo;). By creating an
        agency workspace, inviting client portal users, or subscribing to a plan, you agree to
        these terms on behalf of yourself and your organization.
      </p>

      <h2>1. Agency Workspaces and Accounts</h2>
      <p>
        Each agency operates inside an isolated workspace. Workspace administrators are responsible
        for managing team seats, safeguarding agent credentials, and granting or revoking access
        to external Client Portal users. You must provide accurate registration details and keep
        account access confidential.
      </p>

      <h2>2. Acceptable Use and Authorized Crawling</h2>
      <p>
        Mission Control OS includes technical SEO auditing tools and an optional local crawler
        agent. You agree that you will only crawl, monitor, or transmit notifications to domains,
        websites, and recipients for which you have proper legal authorization. You may not use
        the service to disrupt third-party infrastructure, send unsolicited bulk communications,
        or attempt to bypass tenant isolation or security controls.
      </p>

      <h2>3. Subscriptions and Billing</h2>
      <p>
        Paid subscriptions are billed on a recurring flat-rate basis according to the plan tier
        selected at Stripe Checkout. Authoritative plan rates, billing intervals, and applicable
        taxes are displayed prior to confirmation during checkout and inside the Stripe Customer
        Billing Portal. Subscriptions renew automatically unless canceled prior to the next
        billing date.
      </p>

      <h2>4. Customer Data and Ownership</h2>
      <p>
        You retain ownership of all client records, audit findings, social content, and workspace
        data you submit to Mission Control OS. Local agent crawl artifacts remain on your own
        machine while structured findings and metrics sync to your agency workspace.
      </p>

      <h2>5. Service Availability and Disclaimers</h2>
      <p>
        Mission Control OS is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo;
        basis. While we work to maintain high reliability, we do not warrant uninterrupted
        operation or guarantee specific search ranking outcomes.
      </p>

      <h2>6. Termination</h2>
      <p>
        You may cancel your subscription at any time from Billing &amp; Settings. We may suspend or
        terminate accounts that violate these terms, abuse infrastructure, or fail to resolve
        past-due invoices after notice.
      </p>

      <h2>7. Contact</h2>
      <p>
        Questions about these terms may be sent to{" "}
        <a href="mailto:sales@hustlelaunch.com" className="underline">
          sales@hustlelaunch.com
        </a>{" "}
        or{" "}
        <a href="mailto:billing@hustlelaunch.com" className="underline">
          billing@hustlelaunch.com
        </a>
        .
      </p>
    </LegalPage>
  );
}
