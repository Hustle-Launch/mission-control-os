import { describe, expect, test } from "bun:test";
import {
  escapeHtml,
  extractValidatedAgencyId,
  generateAgentRefreshToken,
  isPrivateOrReservedIp,
  isSyntheticStripeId,
  isValidEmail,
  normalizeEmailDomain,
  sha256Hex,
  stripCrlf,
  timingSafeEqual,
  validateOutboundWebhookUrl,
  validateQaAgencyPurgeGuard,
  validateResendFromAddress,
  validateSameOriginUrl,
  validateWebhookIdempotencyKey,
  verifySecretToken,
} from "../convex/lib/security";
import {
  extractVerifiedIdentityEmail,
  orgClaims,
  requireActionAgencyAdmin,
} from "../convex/lib/auth";

describe("timingSafeEqual & verifySecretToken", () => {
  test("compares equal and unequal strings of same and different lengths", () => {
    expect(timingSafeEqual("secret-123", "secret-123")).toBe(true);
    expect(timingSafeEqual("secret-123", "secret-124")).toBe(false);
    expect(timingSafeEqual("short", "much-longer-secret")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(true);
  });

  test("verifySecretToken fails closed when unconfigured or wrong", () => {
    expect(verifySecretToken("Bearer anything", undefined)).toEqual({
      ok: false,
      status: 503,
      error: "service_secret_unconfigured",
    });
    expect(verifySecretToken("Bearer anything", "   ")).toEqual({
      ok: false,
      status: 503,
      error: "service_secret_unconfigured",
    });
    expect(verifySecretToken(null, "top-secret").ok).toBe(false);
    expect(verifySecretToken("Basic top-secret", "top-secret").ok).toBe(false);
    expect(verifySecretToken("Bearer wrong", "top-secret")).toEqual({
      ok: false,
      status: 401,
      error: "unauthorized",
    });
    expect(verifySecretToken("Bearer top-secret", "top-secret")).toEqual({ ok: true });
  });

  test("extractValidatedAgencyId rejects missing or conflicting header/body values", () => {
    expect(extractValidatedAgencyId(null, undefined).ok).toBe(false);
    expect(extractValidatedAgencyId("ag_1", "ag_2").ok).toBe(false);
    expect(extractValidatedAgencyId("ag_1", "ag_1")).toEqual({ ok: true, agencyId: "ag_1" });
    expect(extractValidatedAgencyId(" ag_1 ", undefined)).toEqual({ ok: true, agencyId: "ag_1" });
  });
});

describe("SSRF defense: isPrivateOrReservedIp & validateOutboundWebhookUrl", () => {
  test("blocks private, loopback, metadata, CGNAT, multicast, alternate IPv4, and IPv6 literals", () => {
    const blockedIps = [
      "127.0.0.1",
      "127.0.1.1",
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.254",
      "192.168.1.1",
      "192.0.2.1",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
      // Alternate numeric IPv4 encodings
      "2130706433", // 127.0.0.1 decimal
      "0x7f000001", // 127.0.0.1 hex
      "0177.0.0.1", // 127.0.0.1 octal
      "127.1", // shorthand
      // IPv6 loopback, unspecified, ULA, link-local, mapped, NAT64, zone ID
      "::1",
      "::",
      "[::1]",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:a9fe:a9fe",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "fe80::1%eth0",
      "64:ff9b::127.0.0.1",
      "::ffff:0:127.0.0.1",
      "2001:db8::1",
      "ff02::1",
      // Malformed / unparseable IP strings must fail closed
      "127.0.0.1%eth0",
      "not-an-ip",
    ];
    for (const ip of blockedIps) {
      expect(isPrivateOrReservedIp(ip)).toBe(true);
    }

    // Public global unicast IPs are allowed
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);
    expect(isPrivateOrReservedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
  });

  test("validateOutboundWebhookUrl enforces https, port 443, public FQDN, no creds/internal hosts", () => {
    const badUrls = [
      "http://hooks.example.com/test",
      "https://user:pass@hooks.example.com/test",
      "https://hooks.example.com:8443/test",
      "https://localhost/hook",
      "https://sub.localhost/hook",
      "https://metadata.google.internal/computeMetadata/v1/",
      "https://169.254.169.254/latest/meta-data/",
      "https://127.0.0.1/hook",
      "https://0x7f000001/hook",
      "https://[::1]/hook",
      "https://[::ffff:127.0.0.1]/hook",
      "https://redis/hook",
      "https://service.internal./hook",
    ];
    for (const u of badUrls) {
      expect(validateOutboundWebhookUrl(u).ok).toBe(false);
    }

    const ok = validateOutboundWebhookUrl("https://hooks.example.com/mission-control");
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.hostname).toBe("hooks.example.com");
    }
    expect(validateOutboundWebhookUrl("https://hooks.example.com:443/cb").ok).toBe(true);
  });

  test("validateWebhookIdempotencyKey rejects CRLF/whitespace/overlong keys", () => {
    expect(validateWebhookIdempotencyKey("auto:123:step-1")).toBe(true);
    expect(validateWebhookIdempotencyKey("bad\r\nX-Inject: 1")).toBe(false);
    expect(validateWebhookIdempotencyKey("")).toBe(false);
    expect(validateWebhookIdempotencyKey("a".repeat(129))).toBe(false);
  });
});

describe("URL, email, HTML, domain, & token crypto helpers", () => {
  test("validateSameOriginUrl prevents open redirects while preserving Stripe placeholders", () => {
    const allowed = ["https://mc.hustlelaunch.com"];
    const good = validateSameOriginUrl(
      "https://mc.hustlelaunch.com/app/settings?billing=success&session_id={CHECKOUT_SESSION_ID}",
      allowed,
    );
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.url).toContain("{CHECKOUT_SESSION_ID}");
    }

    expect(validateSameOriginUrl("https://evil.example/app/settings", allowed).ok).toBe(false);
    expect(validateSameOriginUrl("//evil.example/app/settings", allowed).ok).toBe(false);
    expect(validateSameOriginUrl("http://mc.hustlelaunch.com/app/settings", allowed).ok).toBe(false);
    expect(
      validateSameOriginUrl("https://mc.hustlelaunch.com/other", allowed, {
        exactPathname: "/portal",
      }).ok,
    ).toBe(false);
    expect(
      validateSameOriginUrl("https://mc.hustlelaunch.com/portal", allowed, {
        exactPathname: "/portal",
      }).ok,
    ).toBe(true);
    // Allows http only for localhost allowlist
    expect(validateSameOriginUrl("http://127.0.0.1:5173/portal", ["http://127.0.0.1:5173"]).ok).toBe(
      true,
    );
  });

  test("escapeHtml, stripCrlf, normalizeEmailDomain, and isValidEmail", () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;",
    );
    expect(stripCrlf("Hello\r\nBcc: evil@x.com")).toBe("Hello Bcc: evil@x.com");

    expect(normalizeEmailDomain("MAIL.Agency.COM.")).toEqual({
      ok: true,
      domain: "mail.agency.com",
    });
    expect(normalizeEmailDomain("https://mail.agency.com").ok).toBe(false);
    expect(normalizeEmailDomain("localhost").ok).toBe(false);
    expect(normalizeEmailDomain("bad domain.com").ok).toBe(false);
    expect(normalizeEmailDomain("hustlelaunch.com").ok).toBe(false);
    expect(normalizeEmailDomain("HUSTLELAUNCH.COM.").ok).toBe(false);
    expect(normalizeEmailDomain("mc.hustlelaunch.com").ok).toBe(false);
    expect(normalizeEmailDomain("myhustlelaunch.com")).toEqual({
      ok: true,
      domain: "myhustlelaunch.com",
    });

    expect(validateResendFromAddress("Mission Control <noreply@hustlelaunch.com>")).toEqual({
      ok: true,
      from: "Mission Control <noreply@hustlelaunch.com>",
    });
    expect(validateResendFromAddress("  Mission Control < noreply@hustlelaunch.com >  ")).toEqual({
      ok: true,
      from: "Mission Control <noreply@hustlelaunch.com>",
    });
    expect(validateResendFromAddress("noreply@mail.agency.com")).toEqual({
      ok: true,
      from: "noreply@mail.agency.com",
    });
    for (const badFrom of [
      undefined,
      null,
      "",
      "   ",
      "Bad\r\nBcc: x@y.com <a@b.com>",
      "Bad\n <a@b.com>",
      "Bad\r <a@b.com>",
      "Bad\x00 <a@b.com>",
      "not-an-email",
      "<noreply@hustlelaunch.com>",
      "Name <>",
      "<a@b.com><c@d.com>",
      "Name <a@b.com> extra",
      "a@b.com, c@d.com",
      "evil@attacker.com, Mission Control <noreply@hustlelaunch.com>",
      "Mission Control <onboarding@resend.dev>",
      "onboarding@resend.dev",
    ]) {
      expect(validateResendFromAddress(badFrom).ok).toBe(false);
    }

    expect(isValidEmail("owner@agency.com")).toBe(true);
    expect(isValidEmail("a@b.com, evil@c.com")).toBe(false);
    expect(isValidEmail("bad\nemail@x.com")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });

  test("isSyntheticStripeId & validateQaAgencyPurgeGuard fail closed on real IDs or mismatched orgs", () => {
    expect(isSyntheticStripeId(undefined, "sub")).toBe(true);
    expect(isSyntheticStripeId(null, "sub")).toBe(true);
    expect(isSyntheticStripeId("", "sub")).toBe(true);
    expect(isSyntheticStripeId("   ", "sub")).toBe(false);
    expect(isSyntheticStripeId("sub_qa_123", "sub")).toBe(true);
    expect(isSyntheticStripeId("sub_mock_abc", "sub")).toBe(true);
    expect(isSyntheticStripeId("cus_qa_123", "cus")).toBe(true);
    expect(isSyntheticStripeId("sub_qa_", "sub")).toBe(false);
    expect(isSyntheticStripeId("cus_qa_123", "sub")).toBe(false);
    expect(isSyntheticStripeId("sub_1RealLive", "sub")).toBe(false);
    expect(isSyntheticStripeId("cus_1RealLive", "cus")).toBe(false);

    const validGuard = {
      expectedClerkOrgId: "org_qa_123",
      expectedNamePrefix: "[QA] ",
      agency: { clerkOrgId: "org_qa_123", name: "[QA] Test Agency" },
      subscriptions: [{ stripeSubscriptionId: "sub_qa_1", stripeCustomerId: "cus_qa_1" }],
      emailDomains: [{ resendDomainId: "mock_example.com" }],
    };
    expect(validateQaAgencyPurgeGuard(validGuard)).toEqual({ ok: true });
    expect(validateQaAgencyPurgeGuard({ ...validGuard, expectedClerkOrgId: "   " }).ok).toBe(false);
    expect(validateQaAgencyPurgeGuard({ ...validGuard, expectedNamePrefix: "[QA]" }).ok).toBe(false);
    expect(validateQaAgencyPurgeGuard({ ...validGuard, expectedNamePrefix: "QA " }).ok).toBe(false);
    expect(
      validateQaAgencyPurgeGuard({
        ...validGuard,
        agency: { clerkOrgId: "org_other", name: "[QA] Test Agency" },
      }).ok,
    ).toBe(false);
    expect(
      validateQaAgencyPurgeGuard({
        ...validGuard,
        agency: { clerkOrgId: "org_qa_123", name: "Real Agency" },
      }).ok,
    ).toBe(false);
    expect(
      validateQaAgencyPurgeGuard({
        ...validGuard,
        subscriptions: [
          { stripeSubscriptionId: "sub_qa_1", stripeCustomerId: "cus_qa_1" },
          { stripeSubscriptionId: "sub_1Real", stripeCustomerId: "cus_qa_2" },
        ],
      }).ok,
    ).toBe(false);
    expect(
      validateQaAgencyPurgeGuard({
        ...validGuard,
        emailDomains: [{ resendDomainId: "d1234567-live-resend-id" }],
      }).ok,
    ).toBe(false);
  });

  test("generateAgentRefreshToken & sha256Hex produce 256-bit tokens and deterministic hashes", async () => {
    const t1 = generateAgentRefreshToken();
    const t2 = generateAgentRefreshToken();
    expect(t1).toMatch(/^mc_agent_[0-9a-f]{64}$/);
    expect(t1).not.toBe(t2);
    const h1 = await sha256Hex(t1);
    const h2 = await sha256Hex(t1);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
  });
});

describe("Clerk orgClaims & requireActionAgencyAdmin", () => {
  test("extracts flat and Clerk JWT v2 nested org claims while trimming whitespace", () => {
    expect(orgClaims({ org_id: " org_1 ", org_role: " org:admin ", org_name: " Acme " })).toEqual({
      orgId: "org_1",
      orgRole: "org:admin",
      orgName: "Acme",
    });
    expect(orgClaims({ org_id: "   ", o: { id: "org_v2", rol: "admin" } })).toEqual({
      orgId: "org_v2",
      orgRole: "admin",
      orgName: undefined,
    });
  });

  test("extractVerifiedIdentityEmail fails closed unless email_verified is explicitly true", () => {
    expect(
      extractVerifiedIdentityEmail({ email: "Owner@Acme.com", email_verified: true }),
    ).toBe("owner@acme.com");
    expect(
      extractVerifiedIdentityEmail({ email: "Owner@Acme.com", email_verified: "true" }),
    ).toBe("owner@acme.com");
    expect(
      extractVerifiedIdentityEmail({ email: "Owner@Acme.com", emailVerified: true }),
    ).toBe("owner@acme.com");
    expect(extractVerifiedIdentityEmail({ email: "Owner@Acme.com" })).toBeUndefined();
    expect(
      extractVerifiedIdentityEmail({ email: "owner@acme.com", emailVerified: false }),
    ).toBeUndefined();
    expect(
      extractVerifiedIdentityEmail({ email: "owner@acme.com", email_verified: false }),
    ).toBeUndefined();
    expect(
      extractVerifiedIdentityEmail({ email: "owner@acme.com", email_verified: "false" }),
    ).toBeUndefined();
    expect(extractVerifiedIdentityEmail({ email: 12345, email_verified: true })).toBeUndefined();
    expect(extractVerifiedIdentityEmail({})).toBeUndefined();
  });

  test("requireActionAgencyAdmin blocks unauthenticated, no-org, and non-admin callers", async () => {
    const mkCtx = (identity: unknown) => ({
      auth: { getUserIdentity: async () => identity as any },
    });

    await expect(requireActionAgencyAdmin(mkCtx(null))).rejects.toThrow("Unauthenticated");
    await expect(requireActionAgencyAdmin(mkCtx({ subject: "u_1" }))).rejects.toThrow(
      "No active Agency organization",
    );
    await expect(
      requireActionAgencyAdmin(mkCtx({ subject: "u_1", org_id: "org_1", org_role: "org:member" })),
    ).rejects.toThrow("Admin only");

    const ok = await requireActionAgencyAdmin(
      mkCtx({ subject: "u_1", o: { id: "org_2", rol: "org:admin" }, email: "a@b.com" }),
    );
    expect(ok.clerkOrgId).toBe("org_2");
    expect(ok.isAdmin).toBe(true);
    expect(ok.email).toBe("a@b.com");
  });
});
