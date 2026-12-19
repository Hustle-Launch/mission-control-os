import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal-page";
import { LEGAL_PAGE_META } from "@/lib/marketing-content";
import { buildLegalPageJsonLd, publicPageHead } from "@/lib/seo";

const META = LEGAL_PAGE_META.privacy;
const JSON_LD = buildLegalPageJsonLd("privacy");

export const Route = createFileRoute("/privacy")({
  head: () =>
    publicPageHead({
      title: META.metaTitle,
      description: META.metaDescription,
      path: META.path,
      ogImage: META.ogImage,
      ogImageAlt: META.ogImageAlt,
      jsonLd: JSON_LD,
    }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage
      title={META.heading}
      breadcrumbLabel={META.breadcrumbLabel}
      updatedAt={META.updatedAt}
    >
      <p>
        This Privacy Policy explains how Hustle Launch collects, uses, and protects information
        when agencies and invited client portal users access Mission Control OS.
      </p>

      <h2>1. Information We Collect</h2>
      <ul>
        <li>
          <strong>Account &amp; Organization Data:</strong> Name, email address, authentication
          identifiers, and agency membership roles managed through our authentication provider.
        </li>
        <li>
          <strong>Workspace &amp; Operational Data:</strong> Clients, locations, website origins,
          technical SEO findings, CRM contacts, tasks, scheduled social posts, and client portal
          access grants entered by your team.
        </li>
        <li>
          <strong>Billing Metadata:</strong> Subscription plan tier, status, renewal timestamps,
          and Stripe customer/subscription identifiers. Full payment card details are handled
          exclusively by Stripe and never stored on our servers.
        </li>
      </ul>

      <h2>2. Tenant Isolation and Client Portal Separation</h2>
      <p>
        Agency workspaces are logically isolated by organization identifier. Client Portal users
        authenticate outside your agency staff organization and can only view findings, metrics,
        and contacts explicitly granted and shared for their assigned client record.
      </p>

      <h2>3. Local Crawler Artifacts</h2>
      <p>
        When you run the optional local crawler agent on your own hardware, raw crawl artifacts
        stay on your device; only structured findings, site graph summaries, and health metrics
        are streamed to your agency workspace.
      </p>

      <h2>4. Subprocessors</h2>
      <p>
        We rely on trusted infrastructure providers to deliver authentication, real-time database
        hosting, web hosting, subscription billing, and transactional email delivery. We do not
        sell customer data or share workspace records across agencies.
      </p>

      <h2>5. Data Retention and Deletion</h2>
      <p>
        Agency administrators may delete client records (which removes dependent crawl runs,
        portal grants, and workspace items) or request full workspace deletion by emailing{" "}
        <a href="mailto:sales@hustlelaunch.com" className="underline">
          sales@hustlelaunch.com
        </a>
        .
      </p>

      <h2>6. Contact</h2>
      <p>
        For privacy inquiries or deletion requests, contact{" "}
        <a href="mailto:sales@hustlelaunch.com" className="underline">
          sales@hustlelaunch.com
        </a>
        .
      </p>
    </LegalPage>
  );
}
