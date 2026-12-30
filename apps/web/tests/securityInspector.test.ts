import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as convexSecurity from "../convex/lib/security";
import * as clientSecurity from "../src/lib/security-inspector";
import { PLANS } from "../convex/lib/plans";

describe("Zero-Login Interactive Security Inspector (#security-inspector) 1:1 Convex Parity", () => {
  test("1:1 differential parity: parseIpv4Numeric across valid, alternate, boundary, and malformed vectors", () => {
    const vectors = [
      "",
      "   ",
      "0.0.0.0",
      "127.0.0.1",
      "127.1",
      "127.0.1",
      "2130706433",
      "0x7f000001",
      "0X7F.0.0.1",
      "0177.0.0.1",
      "08.0.0.1", // leading-zero non-octal falls through to decimal 8
      "09.0.0.1",
      "0xffffffff",
      "0x100000000", // 32-bit overflow -> null
      "4294967295",
      "4294967296",
      "256.1", // 2-part overflow
      "127.16777216", // 2-part b > 0xffffff
      "127.0.65536", // 3-part c > 0xffff
      "127.0.0.256", // 4-part overflow
      "1.2.3.4.5",
      "10.0.0.1",
      "100.64.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "192.0.0.1",
      "192.0.2.10",
      "192.168.1.1",
      "198.18.0.1",
      "198.19.255.255",
      "198.51.100.5",
      "203.0.113.9",
      "224.0.0.1",
      "255.255.255.255",
      "93.184.216.34",
      "1.1.1.1",
      "::1",
      "hooks.example.com",
      "127.0.0.1%eth0",
      "-1.0.0.1",
    ];

    for (const v of vectors) {
      expect(clientSecurity.parseIpv4Numeric(v)).toBe(convexSecurity.parseIpv4Numeric(v));
    }
  });

  test("1:1 differential parity: parseIpv6Groups & isPrivateOrReservedIp across IPv4/IPv6 edge vectors", () => {
    const ipv6Vectors = [
      "",
      "   ",
      "::",
      "::1",
      "[::1]",
      "::ffff:127.0.0.1",
      "[::ffff:10.0.0.1]",
      "::ffff:7f00:1",
      "::ffff:a9fe:a9fe",
      "::ffff:0:127.0.0.1",
      "64:ff9b::127.0.0.1",
      "100::1",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "fe80::1%eth0",
      "ff02::1",
      "2001:0000::1",
      "2001:0002::1",
      "2001:0010::1",
      "2001:0020::1",
      "2001:0db8::1",
      "2001:db8::1",
      "2002::1",
      "2606:2800:220:1:248:1893:25c8:1946",
      "[2606:2800:220:1:248:1893:25c8:1946]",
      "1::2::3",
      "1:2:3:4:5:6:7:8:9",
      "gggg::1",
      "127.0.0.1",
    ];

    for (const v of ipv6Vectors) {
      expect(clientSecurity.parseIpv6Groups(v)).toEqual(convexSecurity.parseIpv6Groups(v));
    }

    const ipVectors = [
      ...ipv6Vectors,
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "100.127.255.254",
      "100.128.0.1",
      "127.0.0.1",
      "127.1",
      "2130706433",
      "0x7f000001",
      "0177.0.0.1",
      "08.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.254",
      "172.32.0.1",
      "192.0.0.1",
      "192.0.2.10",
      "192.168.0.1",
      "198.18.0.1",
      "198.19.255.255",
      "198.20.0.1",
      "198.51.100.5",
      "203.0.113.9",
      "224.0.0.1",
      "240.0.0.1",
      "255.255.255.255",
      "1.1.1.1",
      "93.184.216.34",
      "not-an-ip",
      "127.0.0.1%eth0",
    ];

    for (const ip of ipVectors) {
      expect(clientSecurity.isPrivateOrReservedIp(ip)).toBe(
        convexSecurity.isPrivateOrReservedIp(ip),
      );
    }
  });

  test("1:1 differential parity: validateOutboundWebhookUrl exact ok, hostname, url.href, and error strings", () => {
    const urlVectors = [
      "",
      "   ",
      "not-a-url",
      "https://hooks.example.com/mc-events",
      "https://hooks.example.com:443/cb?event=done",
      "https://hooks.example.com./cb", // trailing dot on public FQDN -> allowed
      "https://1.1.1.1/hook", // non-reserved public IPv4 -> allowed by Stage 1
      "https://[2606:2800:220:1:248:1893:25c8:1946]/hook", // raw IPv6 rejected even if global unicast
      "http://hooks.example.com/mc-events",
      "ftp://hooks.example.com/mc-events",
      "https://user:pass@hooks.example.com/hook",
      "https://user@hooks.example.com/hook",
      "https://hooks.example.com:8443/hook",
      "https://localhost/hook",
      "https://sub.localhost/hook",
      "https://metadata/hook",
      "https://metadata.google.internal/computeMetadata/v1/",
      "https://metadata.goog/hook",
      "https://instance-data/hook",
      "https://printer.local/hook",
      "https://service.internal./hook",
      "https://host.arpa/hook",
      "https://node.localdomain/hook",
      "https://127.0.0.1/hook",
      "https://127.0.0.1./cb",
      "http://127.0.0.1/hook",
      "http://169.254.169.254/latest/meta-data",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/hook",
      "https://[::ffff:10.0.0.1]/hook",
      "https://[::ffff:127.0.0.1]/hook",
      "https://0x7f000001/hook",
      "https://2130706433/hook",
      "https://0177.0.0.1/hook",
      "https://127.1/hook",
      "https://10.0.0.1/hook",
      "https://192.0.2.10/hook",
      "https://198.51.100.1/hook",
      "https://203.0.113.1/hook",
      "https://198.18.0.1/hook",
      "https://redis/hook",
      "https://..../hook",
      "https://bad%25host.example.com/hook",
      ...clientSecurity.WEBHOOK_SSRF_PRESETS.map((p) => p.url),
    ];

    for (const u of urlVectors) {
      const actual = clientSecurity.validateOutboundWebhookUrl(u);
      const expected = convexSecurity.validateOutboundWebhookUrl(u);
      expect(actual.ok).toBe(expected.ok);
      if (actual.ok && expected.ok) {
        expect(actual.hostname).toBe(expected.hostname);
        expect(actual.url.href).toBe(expected.url.href);
      } else if (!actual.ok && !expected.ok) {
        expect(actual.error).toBe(expected.error);
      }
    }

    // Verify preset expectations match Stage 1 verdicts 1:1
    expect(clientSecurity.WEBHOOK_SSRF_PRESETS).toHaveLength(10);
    for (const preset of clientSecurity.WEBHOOK_SSRF_PRESETS) {
      const inspected = clientSecurity.inspectOutboundWebhook(preset.url);
      expect(inspected.stage1Verdict).toBe(preset.expectedVerdict);
    }
  });

  test("1:1 differential parity: validateSameOriginUrl, validateWebhookIdempotencyKey, isValidEmail, validateResendFromAddress, extractValidatedAgencyId", () => {
    const allowedSets: ReadonlyArray<{
      origins: string[];
      opts?: { exactPathname?: string };
    }> = [
      { origins: ["https://mc.hustlelaunch.com"] },
      { origins: ["https://mc.hustlelaunch.com"], opts: { exactPathname: "/portal" } },
      { origins: ["http://127.0.0.1:5173", "http://localhost:5173", "not-an-origin"] },
      { origins: ["http://mc.hustlelaunch.com"] },
    ];
    const sameOriginVectors = [
      "",
      "   ",
      "//mc.hustlelaunch.com/app",
      "//evil.example/app",
      "not-a-url",
      "https://mc.hustlelaunch.com/app/settings?billing=success&session_id={CHECKOUT_SESSION_ID}",
      "https://mc.hustlelaunch.com/portal",
      "https://mc.hustlelaunch.com/other",
      "https://user:pass@mc.hustlelaunch.com/app",
      "https://evil.example/app/settings",
      "http://mc.hustlelaunch.com/app/settings",
      "http://127.0.0.1:5173/portal",
      "http://localhost:5173/app",
    ];
    for (const cfg of allowedSets) {
      for (const raw of sameOriginVectors) {
        expect(clientSecurity.validateSameOriginUrl(raw, cfg.origins, cfg.opts)).toEqual(
          convexSecurity.validateSameOriginUrl(raw, cfg.origins, cfg.opts),
        );
      }
    }

    // validateWebhookIdempotencyKey
    const idempotencyVectors = [
      "",
      "a",
      "auto:northwind-demo:step-1",
      "k".repeat(128),
      "k".repeat(129),
      "bad\r\nX-Inject: 1",
      "has space",
      "unicode-\u00e9",
      "valid_09.-:AZ",
    ];
    for (const key of idempotencyVectors) {
      expect(clientSecurity.validateWebhookIdempotencyKey(key)).toBe(
        convexSecurity.validateWebhookIdempotencyKey(key),
      );
    }

    // isValidEmail & validateResendFromAddress
    const emailVectors = [
      "",
      "   ",
      "owner@example.com",
      "OWNER@EXAMPLE.COM",
      "a@b.c",
      "a@b.com, evil@c.com",
      "bad\nemail@example.com",
      `${"a".repeat(245)}@example.com`,
      "no-at-symbol.example.com",
    ];
    for (const e of emailVectors) {
      expect(clientSecurity.isValidEmail(e)).toBe(convexSecurity.isValidEmail(e));
    }

    const fromVectors: ReadonlyArray<string | null | undefined> = [
      undefined,
      null,
      "",
      "   ",
      "Northwind Reports <reports@mail.example.com>",
      "  Northwind Reports < reports@mail.example.com >  ",
      "reports@mail.example.com",
      "Bad\r\nBcc: x@example.net <a@example.com>",
      "Bad\x00 <a@example.com>",
      "Bad\x7f <a@example.com>",
      "not-an-email",
      "<reports@mail.example.com>",
      "Name <>",
      "<a@example.com><b@example.com>",
      "Name <a@example.com> extra",
      "Bad,Name <a@example.com>",
      "Bad;Name <a@example.com>",
      "Bad@Name <a@example.com>",
      "Mission Control <onboarding@resend.dev>",
      "onboarding@RESEND.DEV",
    ];
    for (const f of fromVectors) {
      expect(clientSecurity.validateResendFromAddress(f)).toEqual(
        convexSecurity.validateResendFromAddress(f),
      );
    }

    // extractValidatedAgencyId
    const agencyVectors: ReadonlyArray<[string | null, string | undefined]> = [
      [null, undefined],
      ["", ""],
      ["   ", "   "],
      ["ag_northwind_demo", undefined],
      [null, "ag_northwind_demo"],
      [" ag_northwind_demo ", "ag_northwind_demo"],
      ["ag_northwind_demo", "ag_beacon_demo"],
    ];
    for (const [h, b] of agencyVectors) {
      expect(clientSecurity.extractValidatedAgencyId(h, b)).toEqual(
        convexSecurity.extractValidatedAgencyId(h, b),
      );
    }
  });

  test("pure inspector wrappers enforce MAX_INSPECTOR_INPUT_LEN fail-closed and linear dot trimming without ReDoS", () => {
    const overlong = `https://hooks.example.com/${"a".repeat(clientSecurity.MAX_INSPECTOR_INPUT_LEN)}`;
    expect(clientSecurity.inspectOutboundWebhook(overlong).stage1Verdict).toBe("blocked");
    expect(clientSecurity.inspectSameOriginRedirect(overlong).ok).toBe(false);
    expect(clientSecurity.inspectWebhookIdempotency("k".repeat(clientSecurity.MAX_INSPECTOR_INPUT_LEN + 1)).ok).toBe(false);
    expect(clientSecurity.inspectResendFrom(`${"a".repeat(clientSecurity.MAX_INSPECTOR_INPUT_LEN)}@example.com`).ok).toBe(false);
    expect(clientSecurity.inspectOperatorAgencyIdBinding("a".repeat(clientSecurity.MAX_INSPECTOR_INPUT_LEN + 1), "").ok).toBe(false);

    // Passing webhook URL explicitly states Stage 1 pre-flight + Stage 2 server DNS check
    const passing = clientSecurity.inspectOutboundWebhook("https://hooks.example.com/mc-events");
    expect(passing.stage1Verdict).toBe("pass_preflight");
    expect(passing.verdictBadge).toBe("PASSES URL PRE-FLIGHT (SERVER DNS CHECK AT DELIVERY)");
    expect(passing.checks.some((c) => c.status === "server_only")).toBe(true);
    expect(passing.serverStage2Note).toContain("not HMAC-signed");

    // Plans parity inside security inspector
    expect(clientSecurity.PLANS).toEqual(PLANS);
    expect(clientSecurity.resolveSecurityInspectorPlan("starter")).toBe("starter");
    expect(clientSecurity.resolveSecurityInspectorPlan(" ENTERPRISE ")).toBe("enterprise");
    expect(clientSecurity.resolveSecurityInspectorPlan(null)).toBe("pro");
    expect(clientSecurity.resolveSecurityInspectorPlan("__proto__")).toBe("pro");

    // Closed-allowlist scenario lookup guards fail closed on prototype/unknown keys
    for (const bad of ["__proto__", "constructor", "prototype", "toString", "unknown", "", null, 42]) {
      expect(clientSecurity.isSecurityInspectorTabId(bad)).toBe(false);
      expect(clientSecurity.isWebhookSsrfPresetId(bad)).toBe(false);
      expect(clientSecurity.isAuxVerifierMode(bad)).toBe(false);
      expect(clientSecurity.isTenantActorId(bad)).toBe(false);
      expect(clientSecurity.isAgencyIdBindingPresetId(bad)).toBe(false);
      expect(clientSecurity.getWebhookSsrfPreset(bad)).toBeNull();
      expect(clientSecurity.getTenantActorProfile(bad)).toBeNull();
      expect(clientSecurity.getAgencyIdBindingPreset(bad)).toBeNull();
    }
    // Cross-mode auxPresetId mismatch fails closed to the resolved mode's first canonical preset
    expect(clientSecurity.getAuxVerifierPreset("idempotency", "stripe_callback").id).toBe(
      clientSecurity.IDEMPOTENCY_PRESETS[0]!.id,
    );
    expect(clientSecurity.getAuxVerifierPreset("resend_from", "crlf_inject").id).toBe(
      clientSecurity.RESEND_FROM_PRESETS[0]!.id,
    );
  });

  test("formatSecurityInspectorMarkdown covers all synthetic presets, both tabs, custom-input omission, PLANS parity, and zero PII/XSS/control-char leaks", () => {
    const controlCharsRe = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r]/;
    const htmlTagRe = /<[a-z!/]|<\/?[a-z][^>]*>/i;
    const inlineAngleRe = /<|(?:^|[^^])(?<=.)>/m;
    const mdLinkRe = /\[[^\]]*\]\([^)]*\)/;
    const excludedClientsRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const internalMetricsRe = /\b(wrr|mrr|arr)\b/i;
    const unshippedCertsRe = /\b(soc\s*2|iso\s*27001|hipaa|pci[\s-]*dss|fedramp|hitrust)\b/i;
    const secretShapeRe =
      /(sk_(?:live|test)_[A-Za-z0-9]{10,}|pk_(?:live|test)_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{10,}|mc_agent_[0-9a-f]{8,}|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b)/;

    function assertSafeSecurityMarkdown(md: string) {
      expect(controlCharsRe.test(md)).toBe(false);
      expect(htmlTagRe.test(md)).toBe(false);
      expect(inlineAngleRe.test(md)).toBe(false);
      expect(mdLinkRe.test(md)).toBe(false);
      expect(excludedClientsRe.test(md)).toBe(false);
      expect(internalMetricsRe.test(md)).toBe(false);
      expect(unshippedCertsRe.test(md)).toBe(false);
      expect(secretShapeRe.test(md)).toBe(false);
      expect(md).not.toContain("signed HTTPS webhooks");
      expect(md).toContain("not HMAC-signed");
      expect(md).toContain("convex/lib/security.ts");
      expect(md).toContain("validateOutboundWebhookUrl");
      expect(md).toContain(
        `Starter: $${PLANS.starter.priceMonthly}/mo — up to ${PLANS.starter.seats} agency staff seats`,
      );
      expect(md).toContain(
        `Agency Pro: $${PLANS.pro.priceMonthly}/mo — up to ${PLANS.pro.seats} agency staff seats`,
      );
      expect(md).toContain(
        `Enterprise: $${PLANS.enterprise.priceMonthly}/mo — up to ${PLANS.enterprise.seats} agency staff seats`,
      );
      expect(md).toContain("- Reopen this synthetic security scenario: https://mc.hustlelaunch.com/security?");
      expect(md).toContain("#security-inspector");
      expect(md).not.toMatch(/Reopen this synthetic security scenario:[^\n]*[?&]src=/);
      expect(md).not.toMatch(
        /Reopen this synthetic security scenario:[^\n]*[?&](?:url|host|hostname|email|token|apiKey|workspaceId|path|plan)=/i,
      );
      expect(md).toContain("https://mc.hustlelaunch.com/security");
      expect(md).toContain("https://github.com/Hustle-Launch/mission-control-os");
    }

    // 1. All 10 SSRF presets on Tab 1
    for (const preset of clientSecurity.WEBHOOK_SSRF_PRESETS) {
      const md = clientSecurity.formatSecurityInspectorMarkdown({
        activeTab: "ssrf_guard",
        webhookPresetId: preset.id,
        planId: "starter",
      });
      assertSafeSecurityMarkdown(md);
      expect(md).toContain(preset.label);
      expect(md).toContain(preset.url);
      if (preset.expectedVerdict === "pass_preflight") {
        expect(md).toContain("PASSES URL PRE-FLIGHT (SERVER DNS CHECK AT DELIVERY)");
      } else {
        expect(md).toContain("BLOCKED AT URL PRE-FLIGHT");
      }
    }

    // 2. All 3 companion verifier modes & every preset (including CRLF & Resend From angle brackets)
    for (const p of clientSecurity.SAME_ORIGIN_PRESETS) {
      const md = clientSecurity.formatSecurityInspectorMarkdown({
        activeTab: "ssrf_guard",
        auxMode: "same_origin",
        auxPresetId: p.id,
      });
      assertSafeSecurityMarkdown(md);
      expect(md).toContain("Verifier: Same-Origin Redirect");
      expect(md).toContain(p.label);
    }
    for (const p of clientSecurity.IDEMPOTENCY_PRESETS) {
      const md = clientSecurity.formatSecurityInspectorMarkdown({
        activeTab: "ssrf_guard",
        auxMode: "idempotency",
        auxPresetId: p.id,
      });
      assertSafeSecurityMarkdown(md);
      expect(md).toContain("Verifier: Idempotency Key");
      expect(md).toContain(p.label);
      if (p.id === "crlf_inject") {
        expect(md).toContain("bad\\r\\nX-Inject: 1");
      }
    }
    for (const p of clientSecurity.RESEND_FROM_PRESETS) {
      const md = clientSecurity.formatSecurityInspectorMarkdown({
        activeTab: "ssrf_guard",
        auxMode: "resend_from",
        auxPresetId: p.id,
      });
      assertSafeSecurityMarkdown(md);
      expect(md).toContain("Verifier: Resend From Header");
      expect(md).toContain(p.label);
    }

    // 3. All 5 synthetic tenant actors & all 3 operator agencyId binding presets on Tab 2
    for (const actor of clientSecurity.TENANT_ACTOR_PROFILES) {
      for (const binding of clientSecurity.AGENCY_ID_BINDING_PRESETS) {
        const md = clientSecurity.formatSecurityInspectorMarkdown({
          activeTab: "tenant_scope",
          actorId: actor.id,
          agencyBindingPresetId: binding.id,
          planId: "enterprise",
        });
        assertSafeSecurityMarkdown(md);
        expect(md).toContain(actor.title);
        expect(md).toContain(binding.label);
        expect(md).toContain(`Selected flat tier: Enterprise — $${PLANS.enterprise.priceMonthly}/mo`);
        if (binding.id === "missing") {
          expect(md).toContain("X-MC-Agency-Id header: (empty)");
          expect(md).toContain("Request body agencyId: (empty)");
        }
      }
    }

    // 4. Explicit customInputOmitted notice & strict zero-leakage across all 6 free-text fields + adversarial payloads
    const omittedMd = clientSecurity.formatSecurityInspectorMarkdown({
      activeTab: "ssrf_guard",
      webhookPresetId: "blocked_metadata",
      customInputOmitted: true,
    });
    assertSafeSecurityMarkdown(omittedMd);
    expect(omittedMd).toContain("Custom Input Excluded");
    expect(omittedMd).toContain("Cloud Metadata");

    const adversarialPayload = JSON.parse(
      JSON.stringify({
        activeTab: "<script>alert(1)</script>",
        webhookPresetId: "https://admin:hunter2@corp.internal/hook",
        auxMode: "__proto__",
        auxPresetId: "ceo@realagency.com",
        actorId: "[evil](https://evil.example)",
        agencyBindingPresetId: "bad\r\nX-Inject: 1",
        planId: "constructor",
        customInputOmitted: "true",
        webhookUrlInput: "https://secret:token@internal.corp.local/api",
        sameOriginInput: "https://evil.example/steal?email=ceo@realagency.com",
        idempotencyInput: "leak\r\nAuthorization: Bearer supersecret",
        resendFromInput: "CEO <ceo@realagency.com>",
        agencyHeaderInput: "ag_real_customer_999",
        agencyBodyInput: "ag_other_customer_888",
      }),
    ) as Record<string, unknown>;

    const adversarialMd = clientSecurity.formatSecurityInspectorMarkdown(adversarialPayload as never);
    assertSafeSecurityMarkdown(adversarialMd);
    expect(adversarialMd).not.toContain("Custom Input Excluded");
    for (const leaked of [
      "hunter2",
      "corp.internal",
      "internal.corp.local",
      "realagency.com",
      "supersecret",
      "ag_real_customer_999",
      "ag_other_customer_888",
      "evil.example",
      "script",
    ]) {
      expect(adversarialMd).not.toContain(leaked);
    }
    expect(adversarialMd).toContain("Valid RFC-2606");
    expect(adversarialMd).toContain(`Selected flat tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo`);
  });

  test("Tab 2 tenant policy matrix references real convex/lib/auth.ts, convex/lib/tenant.ts & convex/http.ts guards", () => {
    const authSrc = readFileSync(new URL("../convex/lib/auth.ts", import.meta.url), "utf8");
    const tenantSrc = readFileSync(new URL("../convex/lib/tenant.ts", import.meta.url), "utf8");
    const httpSrc = readFileSync(new URL("../convex/http.ts", import.meta.url), "utf8");
    const webhooksSrc = readFileSync(new URL("../convex/webhooks.ts", import.meta.url), "utf8");

    expect(clientSecurity.TENANT_ACTOR_PROFILES).toHaveLength(5);

    for (const symbol of [
      "requireAgencyOrg",
      "requireAgency",
      "requireAgencyAdmin",
      "requireActionAgencyAdmin",
      "isAdminRole",
      "extractVerifiedIdentityEmail",
      "getActivePortalGrants",
      "hasPortalGrantForClient",
    ]) {
      expect(authSrc).toContain(symbol);
    }
    for (const symbol of ["collectAgencyTasks", "findCrmWorkspace", "ensureCrmWorkspace"]) {
      expect(tenantSrc).toContain(symbol);
    }
    expect(httpSrc).toContain("agency_mismatch");
    expect(httpSrc).toContain("trigger_secret_required");
    expect(httpSrc).toContain("extractValidatedAgencyId");
    expect(webhooksSrc).toContain("isPrivateOrReservedIp");
    expect(webhooksSrc).toContain("validateOutboundWebhookUrl");
    expect(webhooksSrc).toContain("validateWebhookIdempotencyKey");
  });

  test("enforces zero network/XSS/storage sinks, zero excluded names, zero secret shapes, and clean route cross-links", () => {
    const libSrc = readFileSync(
      new URL("../src/lib/security-inspector.ts", import.meta.url),
      "utf8",
    );
    const widgetSrc = readFileSync(
      new URL("../src/components/marketing/security-inspector-widget.tsx", import.meta.url),
      "utf8",
    );
    const securityRouteSrc = readFileSync(
      new URL("../src/routes/security.tsx", import.meta.url),
      "utf8",
    );
    const docsRouteSrc = readFileSync(new URL("../src/routes/docs.tsx", import.meta.url), "utf8");
    const forAgenciesSrc = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
      "utf8",
    );

    const forbiddenSinks = [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bsendBeacon\b/,
      /\bWebSocket\b/,
      /\bEventSource\b/,
      /\bwindow\.open\b/,
      /\blocation\.(?:href|assign|replace)\b/,
      /\b(?:window|globalThis|self|document)\.location\b/,
      /\bdocument\.execCommand\b/,
      /\bdocument\.referrer\b/,
      /\bnew\s+Image\b/,
      /node:(?:dns|https?|tls)/,
      /\bdangerouslySetInnerHTML\b/,
      /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/,
      /\bdocument\.write\b/,
      /\beval\s*\(/,
      /\bnew\s+Function\b/,
      /\bnew\s+RegExp\s*\(/,
      /javascript:/i,
      /\bsrcDoc\b/i,
      /\b(?:localStorage|sessionStorage|indexedDB)\b/,
      /\bdocument\.cookie\b/,
      /\bhistory\.(?:pushState|replaceState)\b/,
      /\bconsole\./,
      /@clerk\//,
      /convex\/_generated/,
      /convex\/react/,
    ];
    for (const sink of forbiddenSinks) {
      expect(libSrc).not.toMatch(sink);
      expect(widgetSrc).not.toMatch(sink);
    }

    const excludedClientsRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const internalMetricsRe = /\b(wrr|mrr|arr)\b/i;
    const unshippedCertsRe = /\b(soc\s*2|iso\s*27001|hipaa|pci[\s-]*dss|fedramp|hitrust)\b/i;
    const secretShapeRe =
      /(sk_(?:live|test)_[A-Za-z0-9]{10,}|pk_(?:live|test)_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{10,}|mc_agent_[0-9a-f]{8,}|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b)/;

    for (const src of [libSrc, widgetSrc, securityRouteSrc, docsRouteSrc, forAgenciesSrc]) {
      expect(src).not.toMatch(excludedClientsRe);
      expect(src).not.toMatch(internalMetricsRe);
      expect(src).not.toMatch(unshippedCertsRe);
      expect(src).not.toMatch(secretShapeRe);
      expect(src).not.toContain("signed HTTPS webhooks");
    }

    // Keep loopback literals strictly inside security-inspector.ts (never in security.tsx)
    expect(securityRouteSrc).not.toContain("127.0.0.1");
    expect(securityRouteSrc).not.toContain("localhost");

    // Widget accessibility, typography, scroll-mt, deep-link export UI, and zero `inert=""` checks
    expect(libSrc).not.toContain("@/");
    expect(widgetSrc).toContain('id="security-inspector"');
    expect(widgetSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(widgetSrc).toContain('autoComplete="off"');
    expect(widgetSrc).toContain("spellCheck={false}");
    expect(widgetSrc).toContain("formatSecurityInspectorMarkdown");
    expect(widgetSrc).toContain("buildSecurityInspectorShareUrl");
    expect(widgetSrc).toContain("buildSecurityInspectorBridgeSearches");
    expect(widgetSrc).toContain("resolveWidgetAttributionSource");
    expect(widgetSrc).toContain("Copy inspector scenario link");
    expect(widgetSrc).toContain("Copied inspector scenario link to clipboard");
    expect(widgetSrc).toContain("Copy security summary");
    expect(widgetSrc).toContain("Preview Markdown");
    expect(widgetSrc).toContain("Hide link");
    expect(widgetSrc).toContain("aria-expanded={linkFallbackOpen}");
    expect(widgetSrc).toContain("aria-controls={shareLinkPanelId}");
    expect(widgetSrc).toContain("requestAnimationFrame");
    expect(widgetSrc).toContain("cancelAnimationFrame");
    expect(widgetSrc).toContain("markdownCopyTimerRef");
    expect(widgetSrc).toContain("linkCopyTimerRef");
    expect(widgetSrc).toContain("!e.relatedTarget");
    expect(widgetSrc).toContain('e.key === "Escape"');
    expect(widgetSrc).toContain("border-zinc-500");
    expect(widgetSrc).toContain("dark:border-zinc-400");
    expect(widgetSrc).toContain("whitespace-normal");
    expect(widgetSrc).toContain("customInputOmitted");
    expect(widgetSrc).toContain("<textarea");
    expect(widgetSrc).toContain("readOnly");
    expect(widgetSrc).toContain('aria-live="polite"');
    expect(widgetSrc).toContain('hash="plan-estimator"');
    expect(widgetSrc).toContain('hash="roi-worksheet"');
    expect(widgetSrc).toContain('hash="onboarding-timeline"');
    expect(widgetSrc).toContain("focus-visible:outline-[#0284c7]");
    expect(widgetSrc).toContain("dark:focus-visible:outline-sky-400");
    expect(widgetSrc).not.toContain('inert=""');
    expect(widgetSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);

    // Mounted on /security with validateSecuritySearch + re-validation + cross-links from /docs and /for-agencies
    expect(securityRouteSrc).toContain("validateSearch: validateSecuritySearch");
    expect(securityRouteSrc).toContain("validateSecuritySearch(Route.useSearch()");
    expect(securityRouteSrc).toContain("<SecurityInspectorWidget");
    expect(securityRouteSrc).toContain('attributionSource="security_inspector"');
    expect(securityRouteSrc).toContain("incomingAttributionSource={search.src ?? null}");
    expect(securityRouteSrc).toContain('genericHubSource="security"');
    expect(securityRouteSrc).toContain("seats={search.seats ?? null}");
    expect(securityRouteSrc).toContain("prevUrlPlanRef");
    expect(securityRouteSrc).toContain("prevUrlSeatsRef");
    expect(securityRouteSrc).toContain('href="#security-inspector"');
    expect(docsRouteSrc).toContain('hash="security-inspector"');
    expect(forAgenciesSrc).toContain('hash="security-inspector"');
  });

  test("strictly validates /security#security-inspector closed-allowlist queries, share URLs, active-tab scoping & ?seats= bridges fail-closed", () => {
    expect(clientSecurity.SECURITY_INSPECTOR_SHARE_BASE_URL).toBe(
      "https://mc.hustlelaunch.com/security",
    );
    expect(clientSecurity.SECURITY_INSPECTOR_HASH).toBe("security-inspector");

    // Canonical lowercase enum acceptance
    for (const tab of clientSecurity.SECURITY_INSPECTOR_TABS) {
      expect(clientSecurity.normalizeSecurityTabQuery(tab)).toBe(tab);
    }
    for (const preset of clientSecurity.WEBHOOK_SSRF_PRESET_IDS) {
      expect(clientSecurity.normalizeSecurityPresetQuery(preset)).toBe(preset);
    }
    for (const actor of clientSecurity.TENANT_ACTOR_IDS) {
      expect(clientSecurity.normalizeSecurityActorQuery(actor)).toBe(actor);
    }
    for (const aux of clientSecurity.AUX_VERIFIER_MODES) {
      expect(clientSecurity.normalizeSecurityAuxQuery(aux)).toBe(aux);
    }
    for (const validSeats of [1, 3, 12, 25, 100, 150, 500, "1", "12", "500"]) {
      expect(clientSecurity.normalizeSecuritySeatsQuery(validSeats)).toBe(Number(validSeats));
    }

    // Strict rejection of uppercase, whitespace, arbitrary URLs/hosts/emails/tokens, floats, negatives, leading zeros, scientific, out-of-range, arrays, control chars, prototype keys
    const badEnums: ReadonlyArray<unknown> = [
      "",
      "   ",
      "SSRF_GUARD",
      " ssrf_guard ",
      "ssrf_guard\n",
      "portal_client",
      "http://169.254.169.254",
      "https://hooks.example.com/mc-events",
      "https://user:pass@corp.internal/hook",
      "owner@realagency.com",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "<script>alert(1)</script>",
      ["ssrf_guard"],
      123,
      true,
      null,
      undefined,
      {},
      Object.create(null),
      Symbol("bad"),
    ];
    for (const bad of badEnums) {
      expect(clientSecurity.normalizeSecurityTabQuery(bad)).toBeNull();
      expect(clientSecurity.normalizeSecurityPresetQuery(bad)).toBeNull();
      expect(clientSecurity.normalizeSecurityActorQuery(bad)).toBeNull();
      expect(clientSecurity.normalizeSecurityAuxQuery(bad)).toBeNull();
    }

    const badSeats: ReadonlyArray<unknown> = [
      0,
      "0",
      -0,
      -5,
      "-5",
      12.5,
      "12.5",
      "012",
      "1e2",
      "+12",
      " 12 ",
      "12\n",
      501,
      "501",
      "evil",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      Number.NaN,
      Number.POSITIVE_INFINITY,
      [12],
      null,
      undefined,
      true,
      {},
      Object.create(null),
      Symbol("seats"),
    ];
    for (const bad of badSeats) {
      expect(clientSecurity.normalizeSecuritySeatsQuery(bad)).toBeNull();
    }

    // resolveInitialSecurityInspectorTab
    expect(clientSecurity.resolveInitialSecurityInspectorTab()).toBe("ssrf_guard");
    expect(
      clientSecurity.resolveInitialSecurityInspectorTab({ tab: "tenant_scope" }),
    ).toBe("tenant_scope");
    expect(
      clientSecurity.resolveInitialSecurityInspectorTab({ actor: "client_portal_verified" }),
    ).toBe("tenant_scope");
    expect(
      clientSecurity.resolveInitialSecurityInspectorTab({
        preset: "blocked_metadata",
        actor: "client_portal_verified",
      }),
    ).toBe("ssrf_guard");
    expect(
      clientSecurity.resolveInitialSecurityInspectorTab({ tab: "__proto__", actor: "bad" }),
    ).toBe("ssrf_guard");

    // validateSecuritySearch round-trip, idempotence & hostile rejection
    const fakeSecretKey = ["sk", "live", "secret1234567890"].join("_");
    const validSearch = clientSecurity.validateSecuritySearch({
      plan: "PRO",
      src: "security_inspector",
      seats: "12",
      tab: "ssrf_guard",
      preset: "blocked_metadata",
      actor: "client_portal_verified",
      aux: "idempotency",
      url: "https://secret.corp.internal/hook",
      hostname: "internal.local",
      email: "owner@agency.com",
      apiKey: fakeSecretKey,
      workspaceId: "org_real_999",
      path: "/etc/passwd",
      TAB: "tenant_scope",
      SEATS: "99",
    });
    expect(validSearch).toEqual({
      plan: "pro",
      src: "security_inspector",
      seats: 12,
      tab: "ssrf_guard",
      preset: "blocked_metadata",
      actor: "client_portal_verified",
      aux: "idempotency",
    });
    expect(clientSecurity.validateSecuritySearch(validSearch)).toEqual(validSearch);

    const hostilePayload = JSON.parse(
      '{"__proto__":{"tab":"tenant_scope","seats":12,"plan":"pro","polluted":true},"constructor":"bad","prototype":"bad","toString":"bad","tab":"__proto__","preset":"http://169.254.169.254","actor":"portal_client","aux":"http://evil.invalid","seats":"-5","plan":"__proto__","src":"owner@agency.com","webhookUrl":"https://secret:pass@corp.local/hook","redirectUrl":"https://evil.invalid"}',
    ) as Record<string, unknown>;
    const sanitized = clientSecurity.validateSecuritySearch(hostilePayload);
    expect(sanitized).toEqual({});
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();
    expect(clientSecurity.validateSecuritySearch(null as never)).toEqual({});
    expect(clientSecurity.validateSecuritySearch([] as never)).toEqual({});

    const throwingSearch = Object.defineProperty({}, "plan", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    }) as Record<string, unknown>;
    Object.defineProperty(throwingSearch, "tab", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    expect(clientSecurity.validateSecuritySearch(throwingSearch)).toEqual({});

    // buildSecuritySearch parity
    expect(
      clientSecurity.buildSecuritySearch({
        plan: "enterprise",
        src: "security",
        seats: 25,
        tab: "tenant_scope",
        actor: "agent_auth_paths",
      }),
    ).toEqual({
      plan: "enterprise",
      src: "security",
      seats: 25,
      tab: "tenant_scope",
      actor: "agent_auth_paths",
    });
    expect(clientSecurity.buildSecuritySearch(null)).toEqual({});

    // buildSecurityInspectorShareUrl active-tab scoping, zero custom URLs/PII, zero dangling `?`
    const ssrfShare = clientSecurity.buildSecurityInspectorShareUrl({
      tab: "ssrf_guard",
      preset: "blocked_metadata",
      actor: "client_portal_verified", // MUST be stripped when tab === ssrf_guard
      aux: "idempotency",
      seats: 12,
      src: "security_inspector",
    });
    expect(ssrfShare).toBe(
      "https://mc.hustlelaunch.com/security?tab=ssrf_guard&preset=blocked_metadata&aux=idempotency&seats=12&src=security_inspector#security-inspector",
    );
    expect(ssrfShare).not.toContain("actor=");

    const tenantShare = clientSecurity.buildSecurityInspectorShareUrl({
      tab: "tenant_scope",
      preset: "blocked_metadata", // MUST be stripped when tab === tenant_scope
      aux: "idempotency", // MUST be stripped when tab === tenant_scope
      actor: "client_portal_verified",
      seats: 12,
      src: "security_inspector",
    });
    expect(tenantShare).toBe(
      "https://mc.hustlelaunch.com/security?tab=tenant_scope&actor=client_portal_verified&seats=12&src=security_inspector#security-inspector",
    );
    expect(tenantShare).not.toContain("preset=");
    expect(tenantShare).not.toContain("aux=");

    // Empty / hostile inputs produce bare canonical hash URL with zero dangling `?` and zero leaked strings
    expect(clientSecurity.buildSecurityInspectorShareUrl()).toBe(
      "https://mc.hustlelaunch.com/security#security-inspector",
    );
    expect(clientSecurity.buildSecurityInspectorShareUrl(null)).toBe(
      "https://mc.hustlelaunch.com/security#security-inspector",
    );
    expect(clientSecurity.buildSecurityInspectorShareUrl(hostilePayload as never)).toBe(
      "https://mc.hustlelaunch.com/security#security-inspector",
    );
    const leakedAttempt = clientSecurity.buildSecurityInspectorShareUrl({
      tab: "https://internal.corp.local",
      preset: "http://169.254.169.254/latest/meta-data",
      actor: "ceo@realagency.com",
      aux: fakeSecretKey,
      seats: -5,
      src: "evil@attacker.example" as never,
      ...({
        plan: "enterprise",
        webhookUrlInput: "https://admin:hunter2@corp.internal/hook",
        sameOriginInput: "https://evil.example/steal",
        idempotencyInput: "bad\r\nX-Inject: 1",
        resendFromInput: "CEO <ceo@realagency.com>",
        agencyHeaderInput: "ag_customer_999",
        agencyBodyInput: "ag_customer_888",
      } as Record<string, unknown>),
    });
    expect(leakedAttempt).toBe("https://mc.hustlelaunch.com/security#security-inspector");

    // Markdown reopen URL parity with aligned seats & zero src leak
    const ssrfMdWithSeats = clientSecurity.formatSecurityInspectorMarkdown({
      activeTab: "ssrf_guard",
      webhookPresetId: "blocked_hex_ip",
      auxMode: "resend_from",
      planId: "pro",
      seats: 12,
    });
    expect(ssrfMdWithSeats).toContain(
      "- Reopen this synthetic security scenario: https://mc.hustlelaunch.com/security?tab=ssrf_guard&preset=blocked_hex_ip&aux=resend_from&seats=12#security-inspector",
    );
    const tenantMdAlignedSeats = clientSecurity.formatSecurityInspectorMarkdown({
      activeTab: "tenant_scope",
      actorId: "client_portal_verified",
      planId: "starter",
      seats: 25, // mismatched with starter -> aligned to 3
    });
    expect(tenantMdAlignedSeats).toContain(
      `- Reopen this synthetic security scenario: https://mc.hustlelaunch.com/security?tab=tenant_scope&actor=client_portal_verified&seats=${PLANS.starter.seats}#security-inspector`,
    );

    // buildSecurityInspectorBridgeSearches: seats-free ctaSearch, aligned ?seats= pass-through
    const bridgeUnset = clientSecurity.buildSecurityInspectorBridgeSearches({
      planId: "pro",
      src: "security_inspector",
      seats: null,
    });
    expect(bridgeUnset.forwardedSeats).toBeNull();
    expect(bridgeUnset.ctaSearch).toEqual({ plan: "pro", src: "security_inspector" });
    expect(bridgeUnset.pricingEstimatorSearch).toEqual({ plan: "pro", src: "security_inspector" });
    expect(bridgeUnset.compareRoiSearch).toEqual({ plan: "pro", src: "security_inspector" });
    expect(bridgeUnset.forAgenciesSearch).toEqual({ plan: "pro", src: "security_inspector" });

    const bridge12 = clientSecurity.buildSecurityInspectorBridgeSearches({
      planId: "pro",
      src: "security_inspector",
      seats: 12,
    });
    expect(bridge12.forwardedSeats).toBe(12);
    expect(bridge12.ctaSearch).toEqual({ plan: "pro", src: "security_inspector" });
    expect("seats" in bridge12.ctaSearch).toBe(false);
    expect(bridge12.pricingEstimatorSearch).toEqual({
      plan: "pro",
      src: "security_inspector",
      seats: 12,
    });
    expect(bridge12.compareRoiSearch).toEqual({
      plan: "pro",
      src: "security_inspector",
      seats: 12,
    });
    expect(bridge12.forAgenciesSearch).toEqual({
      plan: "pro",
      src: "security_inspector",
      seats: 12,
    });

    // Preserves >100 seats on Enterprise; aligns mismatched seats to selected plan
    const bridgeEnt150 = clientSecurity.buildSecurityInspectorBridgeSearches({
      planId: "enterprise",
      src: "security_inspector",
      seats: 150,
    });
    expect(bridgeEnt150.forwardedSeats).toBe(150);
    expect(bridgeEnt150.pricingEstimatorSearch.seats).toBe(150);

    const bridgeMismatch = clientSecurity.buildSecurityInspectorBridgeSearches({
      planId: "starter",
      src: "security_inspector",
      seats: 25,
    });
    expect(bridgeMismatch.forwardedSeats).toBe(PLANS.starter.seats);
    expect(bridgeMismatch.compareRoiSearch.seats).toBe(PLANS.starter.seats);
    expect(bridgeMismatch.forAgenciesSearch.seats).toBe(PLANS.starter.seats);
  });
});
