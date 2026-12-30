/**
 * Pure, framework-free, zero-network client mirror of `apps/web/convex/lib/security.ts`
 * plus structured inspection wrappers & multi-tenant policy matrix grounded strictly in
 * `apps/web/convex/lib/auth.ts`, `apps/web/convex/lib/tenant.ts`, `apps/web/convex/webhooks.ts`,
 * and `apps/web/convex/http.ts`.
 *
 * ZERO Convex runtime imports, ZERO React imports, ZERO outbound network calls.
 * All 9 mirrored security validators are 1:1 differential-parity tested against
 * `apps/web/convex/lib/security.ts` in `apps/web/tests/securityInspector.test.ts`.
 */

import { PLAN_ORDER, PLANS, type PlanCatalogEntry, type PlanId } from "../../convex/lib/plans";
import { buildCompareHubSearch, type CompareHubSearch } from "./compare-switcher";
import {
  buildPricingHubSearch,
  initialStaffSeatsForPlan,
  MAX_STAFF_SEATS_INPUT,
  MIN_STAFF_SEATS,
  parseStrictBoundedInt,
  recommendAgencyPlan,
  type PricingSearch,
} from "./plan-estimator";
import {
  buildMarketingSearch,
  normalizePlanAttributionSource,
  validateStrictPlanSearch,
  type PlanAttributionSource,
} from "./plan-intent";
import { buildForAgenciesSearch, type ForAgenciesSearch } from "./stack-consolidation";

export { PLAN_ORDER, PLANS };
export type { PlanCatalogEntry, PlanId };

export const SECURITY_INSPECTOR_SHARE_BASE_URL = "https://mc.hustlelaunch.com/security" as const;
export const SECURITY_INSPECTOR_HASH = "security-inspector" as const;

/** Hard input length guardrail enforced fail-closed inside pure inspector entrypoints. */
export const MAX_INSPECTOR_INPUT_LEN = 512;

/** Static canonical allowlist for the in-browser Same-Origin redirect verifier. */
export const INSPECTOR_ALLOWED_ORIGINS: ReadonlyArray<string> = [
  "https://mc.hustlelaunch.com",
] as const;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".arpa",
  ".localdomain",
];

function parseIpv4Part(part: string): number | null {
  if (!part) return null;
  if (/^0x[0-9a-f]+$/i.test(part)) {
    const v = Number.parseInt(part.slice(2), 16);
    return Number.isSafeInteger(v) ? v : null;
  }
  if (/^0[0-7]+$/.test(part)) {
    const v = Number.parseInt(part, 8);
    return Number.isSafeInteger(v) ? v : null;
  }
  if (/^\d+$/.test(part)) {
    const v = Number.parseInt(part, 10);
    return Number.isSafeInteger(v) ? v : null;
  }
  return null;
}

/**
 * 1:1 mirror of `parseIpv4Numeric` in `apps/web/convex/lib/security.ts`.
 * Parse canonical dotted-quad OR alternate numeric IPv4 forms (decimal, hex, octal, shorthand).
 */
export function parseIpv4Numeric(rawHost: string): number | null {
  const host = rawHost.trim().toLowerCase();
  if (!host || host.includes(":")) return null;
  const parts = host.split(".");
  if (parts.length < 1 || parts.length > 4) return null;

  const nums: number[] = [];
  for (const p of parts) {
    const n = parseIpv4Part(p);
    if (n === null || n < 0) return null;
    nums.push(n);
  }

  if (nums.length === 1) {
    const v = nums[0]!;
    return v <= 0xffffffff ? v >>> 0 : null;
  }
  if (nums.length === 2) {
    const [a, b] = nums as [number, number];
    if (a > 0xff || b > 0xffffff) return null;
    return (((a << 24) >>> 0) + b) >>> 0;
  }
  if (nums.length === 3) {
    const [a, b, c] = nums as [number, number, number];
    if (a > 0xff || b > 0xff || c > 0xffff) return null;
    return (((a << 24) >>> 0) + (b << 16) + c) >>> 0;
  }
  const [a, b, c, d] = nums as [number, number, number, number];
  if (a > 0xff || b > 0xff || c > 0xff || d > 0xff) return null;
  return (((a << 24) >>> 0) + (b << 16) + (c << 8) + d) >>> 0;
}

function isBlockedIpv4Uint32(n: number): boolean {
  const a = (n >>> 24) & 0xff;
  const b = (n >>> 16) & 0xff;
  const c = (n >>> 8) & 0xff;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 0 && c === 2) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

/**
 * 1:1 mirror of `parseIpv6Groups` in `apps/web/convex/lib/security.ts`.
 * Parse IPv6 string (with or without [brackets]) into 8 16-bit groups.
 */
export function parseIpv6Groups(raw: string): number[] | null {
  let s = raw.trim().toLowerCase();
  if (s.startsWith("[") && s.endsWith("]")) {
    s = s.slice(1, -1);
  }
  if (!s || !s.includes(":") || s.includes("%")) return null;

  const lastColon = s.lastIndexOf(":");
  const tail = s.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = parseIpv4Numeric(tail);
    if (v4 === null) return null;
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    s = `${s.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = s.split("::");
  if (halves.length > 2) return null;

  const parseChunk = (chunk: string): number[] | null => {
    if (!chunk) return [];
    const parts = chunk.split(":");
    const out: number[] = [];
    for (const p of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      out.push(Number.parseInt(p, 16));
    }
    return out;
  };

  if (halves.length === 1) {
    const groups = parseChunk(halves[0]!);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseChunk(halves[0]!);
  const right = parseChunk(halves[1]!);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6Groups(g: number[]): boolean {
  const [g0, g1] = g as [number, number];
  if ((g0 & 0xe000) !== 0x2000) return true;
  if (g0 === 0x2001) {
    if (g1 === 0x0000 || g1 === 0x0002 || g1 === 0x0db8) return true;
    if ((g1 & 0xfff0) === 0x0010 || (g1 & 0xfff0) === 0x0020) return true;
  }
  if (g0 === 0x2002) return true;
  return false;
}

/**
 * 1:1 mirror of `isPrivateOrReservedIp` in `apps/web/convex/lib/security.ts`.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const trimmed = ip.trim();
  if (!trimmed) return true;
  if (trimmed.includes(":") || trimmed.startsWith("[")) {
    const groups = parseIpv6Groups(trimmed);
    if (!groups) return true;
    return isBlockedIpv6Groups(groups);
  }
  const v4 = parseIpv4Numeric(trimmed);
  if (v4 === null) return true;
  return isBlockedIpv4Uint32(v4);
}

function stripTrailingDotsLinear(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 46) {
    end -= 1;
  }
  return end === value.length ? value : value.slice(0, end);
}

/**
 * 1:1 mirror of `validateOutboundWebhookUrl` in `apps/web/convex/lib/security.ts`.
 * Uses linear trailing-dot trimming (O(n)) with identical semantics and exact error strings.
 */
export function validateOutboundWebhookUrl(
  raw: string,
): { ok: true; url: URL; hostname: string } | { ok: false; error: string } {
  const input = raw.trim();
  if (!input) return { ok: false, error: "Webhook URL is required" };
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return { ok: false, error: "Invalid webhook URL" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Webhook URL must use https://" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Webhook URL must not include credentials" };
  }
  if (parsed.port !== "" && parsed.port !== "443") {
    return { ok: false, error: "Webhook URL must use standard HTTPS port 443" };
  }

  const rawHostname = parsed.hostname.toLowerCase();
  if (rawHostname.includes("%")) {
    return { ok: false, error: "Invalid webhook hostname" };
  }
  if (rawHostname.startsWith("[") || rawHostname.includes(":")) {
    return { ok: false, error: "IPv6 literal hosts are not allowed for webhooks" };
  }

  const hostname = stripTrailingDotsLinear(rawHostname);
  if (!hostname) {
    return { ok: false, error: "Invalid webhook hostname" };
  }
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((s) => hostname.endsWith(s))
  ) {
    return { ok: false, error: "Internal or local hostnames are not allowed" };
  }

  const v4 = parseIpv4Numeric(hostname);
  if (v4 !== null) {
    if (isBlockedIpv4Uint32(v4)) {
      return { ok: false, error: "Private or reserved IP addresses are not allowed" };
    }
  } else if (!hostname.includes(".")) {
    return { ok: false, error: "Webhook hostname must be a public FQDN" };
  }

  return { ok: true, url: parsed, hostname };
}

/**
 * 1:1 mirror of `validateWebhookIdempotencyKey` in `apps/web/convex/lib/security.ts`.
 */
export function validateWebhookIdempotencyKey(key: string): boolean {
  return /^[A-Za-z0-9._:-]{1,128}$/.test(key);
}

function isLocalhostHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1";
}

/**
 * 1:1 mirror of `validateSameOriginUrl` in `apps/web/convex/lib/security.ts`.
 */
export function validateSameOriginUrl(
  raw: string,
  allowedOrigins: ReadonlyArray<string>,
  options?: { exactPathname?: string },
): { ok: true; url: string } | { ok: false; error: string } {
  const input = raw.trim();
  if (!input) return { ok: false, error: "URL is required" };
  if (/^\s*\/\//.test(input)) {
    return { ok: false, error: "Protocol-relative URLs are not allowed" };
  }

  const PLACEHOLDER = "__MC_STRIPE_CHECKOUT_SESSION_ID__";
  const hasPlaceholder = input.includes("{CHECKOUT_SESSION_ID}");
  const parseable = hasPlaceholder
    ? input.replaceAll("{CHECKOUT_SESSION_ID}", PLACEHOLDER)
    : input;

  let parsed: URL;
  try {
    parsed = new URL(parseable);
  } catch {
    return { ok: false, error: "Invalid URL" };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "URL must not include credentials" };
  }

  const normalizedAllowed = new Map<string, URL>();
  for (const origin of allowedOrigins) {
    try {
      const u = new URL(origin);
      normalizedAllowed.set(u.origin, u);
    } catch {
      /* skip invalid allowed entry */
    }
  }

  const matched = normalizedAllowed.get(parsed.origin);
  if (!matched) {
    return { ok: false, error: "URL origin is not allowed" };
  }

  if (parsed.protocol !== "https:") {
    if (!(parsed.protocol === "http:" && isLocalhostHostname(matched.hostname))) {
      return { ok: false, error: "URL must use https://" };
    }
  }

  if (options?.exactPathname && parsed.pathname !== options.exactPathname) {
    return { ok: false, error: `URL path must be ${options.exactPathname}` };
  }

  const normalized = hasPlaceholder
    ? parsed.toString().replaceAll(PLACEHOLDER, "{CHECKOUT_SESSION_ID}")
    : parsed.toString();

  return { ok: true, url: normalized };
}

/**
 * 1:1 mirror of `isValidEmail` in `apps/web/convex/lib/security.ts`.
 */
export function isValidEmail(raw: string): boolean {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254) return false;
  if (/[\s,<>;"'\r\n]/.test(email)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/**
 * 1:1 mirror of `validateResendFromAddress` in `apps/web/convex/lib/security.ts`.
 */
export function validateResendFromAddress(
  raw: string | null | undefined,
): { ok: true; from: string } | { ok: false; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: "RESEND_FROM is not configured" };
  }
  if (/[\x00-\x1f\x7f]/.test(raw)) {
    return { ok: false, error: "RESEND_FROM must not contain control or newline characters" };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "RESEND_FROM is not configured" };
  }

  let displayName = "";
  let email = trimmed;
  if (trimmed.includes("<") || trimmed.includes(">")) {
    const angleMatch = trimmed.match(/^([^<>]+)<([^<>]+)>$/);
    if (!angleMatch) {
      return { ok: false, error: "RESEND_FROM must use `Name <email>` or `email` format" };
    }
    displayName = angleMatch[1]!.trim();
    email = angleMatch[2]!.trim();
    if (!displayName || /[,;@<>]/.test(displayName)) {
      return {
        ok: false,
        error: "RESEND_FROM display name is missing or contains invalid characters",
      };
    }
  }

  if (!isValidEmail(email)) {
    return { ok: false, error: "RESEND_FROM must contain a valid sender email address" };
  }
  const lowerEmail = email.toLowerCase();
  if (lowerEmail.endsWith("@resend.dev")) {
    return {
      ok: false,
      error: "RESEND_FROM cannot use Resend's sandbox resend.dev domain in live sends",
    };
  }

  return {
    ok: true,
    from: displayName ? `${displayName} <${email}>` : email,
  };
}

/**
 * 1:1 mirror of `extractValidatedAgencyId` in `apps/web/convex/lib/security.ts`.
 */
export function extractValidatedAgencyId(
  headerVal: string | null,
  bodyVal?: string,
): { ok: true; agencyId: string } | { ok: false; error: string } {
  const h = headerVal?.trim() || undefined;
  const b = bodyVal?.trim() || undefined;
  if (h && b && h !== b) {
    return { ok: false, error: "agencyId header and body mismatch" };
  }
  const resolved = h ?? b;
  if (!resolved) {
    return { ok: false, error: "agencyId required" };
  }
  return { ok: true, agencyId: resolved };
}

/* -------------------------------------------------------------------------- */
/* Structured Browser-Only Inspector Wrappers (Zero Network, Hard 512 Cap)    */
/* -------------------------------------------------------------------------- */

export type WebhookGuardCheckStatus = "pass" | "fail" | "server_only";

export type WebhookGuardCheck = {
  readonly id: string;
  readonly label: string;
  readonly stage: "stage_1_preflight" | "stage_2_server_delivery";
  readonly status: WebhookGuardCheckStatus;
  readonly sourceRef: string;
  readonly detail: string;
};

export type OutboundWebhookInspection = {
  readonly stage1Verdict: "pass_preflight" | "blocked";
  readonly verdictBadge: string;
  readonly exactError: string | null;
  readonly guardSymbol: string;
  readonly parsedHostname: string | null;
  readonly normalizedIpv4: string | null;
  readonly checks: ReadonlyArray<WebhookGuardCheck>;
  readonly serverStage2Note: string;
};

function formatIpv4Uint32(n: number): string {
  return `${(n >>> 24) & 0xff}.${(n >>> 16) & 0xff}.${(n >>> 8) & 0xff}.${n & 0xff}`;
}

/**
 * Evaluate an outbound webhook URL purely in browser memory (Stage 1 URL/literal guard).
 * Enforces `MAX_INSPECTOR_INPUT_LEN` fail-closed before URL parsing and cleanly separates
 * Stage 1 browser pre-flight from Stage 2 server-only DNS A/AAAA + IP-pinned delivery.
 */
export function inspectOutboundWebhook(rawInput: string): OutboundWebhookInspection {
  const serverStage2Note =
    "Stage 2 runs server-side on webhooks.fire (not queried in browser): dns.lookup(..., { all: true }), isPrivateOrReservedIp across every A/AAAA record, IP-pinned TLS socket, 3xx redirect block, 64 KB UTF-8 body cap, and 10s timeout. Outbound webhooks are SSRF-hardened HTTPS-only (not HMAC-signed).";

  if (rawInput.length > MAX_INSPECTOR_INPUT_LEN) {
    return {
      stage1Verdict: "blocked",
      verdictBadge: "BLOCKED AT URL PRE-FLIGHT",
      exactError: `Inspector input exceeds ${MAX_INSPECTOR_INPUT_LEN}-character safety bound`,
      guardSymbol: "inspectOutboundWebhook (length bound)",
      parsedHostname: null,
      normalizedIpv4: null,
      checks: [
        {
          id: "length",
          label: "Bounded URL input",
          stage: "stage_1_preflight",
          status: "fail",
          sourceRef: "security-inspector.ts",
          detail: `Exceeds ${MAX_INSPECTOR_INPUT_LEN} characters; rejected fail-closed before parsing.`,
        },
        {
          id: "server_dns",
          label: "Live DNS A/AAAA + IP-pinned TLS + no 3xx",
          stage: "stage_2_server_delivery",
          status: "server_only",
          sourceRef: "convex/webhooks.ts",
          detail: "Enforced server-side on fire (not queried in browser).",
        },
      ],
      serverStage2Note,
    };
  }

  const result = validateOutboundWebhookUrl(rawInput);

  let parsed: URL | null = null;
  const trimmed = rawInput.trim();
  if (trimmed) {
    try {
      parsed = new URL(trimmed);
    } catch {
      parsed = null;
    }
  }

  const rawHostname = parsed ? parsed.hostname.toLowerCase() : "";
  const cleanHost = rawHostname ? stripTrailingDotsLinear(rawHostname) : "";
  const isIpv6Literal = rawHostname.startsWith("[") || rawHostname.includes(":");
  const ipv4Num = cleanHost && !isIpv6Literal ? parseIpv4Numeric(cleanHost) : null;
  const ipv4Dotted = ipv4Num !== null ? formatIpv4Uint32(ipv4Num) : null;

  const isHttps = parsed !== null && parsed.protocol === "https:";
  const hasNoCreds = parsed !== null && !parsed.username && !parsed.password;
  const isPort443 = parsed !== null && (parsed.port === "" || parsed.port === "443");
  const isHostSyntaxSafe =
    parsed !== null && cleanHost.length > 0 && !rawHostname.includes("%") && !isIpv6Literal;
  const isPublicHost =
    isHostSyntaxSafe &&
    !BLOCKED_HOSTNAMES.has(cleanHost) &&
    !BLOCKED_HOSTNAME_SUFFIXES.some((s) => cleanHost.endsWith(s)) &&
    (ipv4Num !== null ? !isPrivateOrReservedIp(cleanHost) : cleanHost.includes("."));

  const checks: WebhookGuardCheck[] = [
    {
      id: "scheme_port",
      label: "HTTPS scheme & port 443",
      stage: "stage_1_preflight",
      status: isHttps && isPort443 ? "pass" : "fail",
      sourceRef: "convex/lib/security.ts · validateOutboundWebhookUrl",
      detail:
        parsed === null
          ? "Unparseable URL syntax."
          : !isHttps
            ? `Blocked scheme "${parsed.protocol}" — strictly https:// required.`
            : !isPort443
              ? `Blocked port "${parsed.port}" — only standard HTTPS port 443 allowed.`
              : "HTTPS on standard port 443.",
    },
    {
      id: "credentials",
      label: "No embedded URL credentials",
      stage: "stage_1_preflight",
      status: parsed !== null && hasNoCreds ? "pass" : "fail",
      sourceRef: "convex/lib/security.ts · validateOutboundWebhookUrl",
      detail:
        parsed === null
          ? "Requires valid URL before credential check."
          : hasNoCreds
            ? "No username or password embedded in URL."
            : "Blocked embedded userinfo credentials.",
    },
    {
      id: "host_ip",
      label: "Public FQDN & no private/reserved/IPv6 literal",
      stage: "stage_1_preflight",
      status: isPublicHost ? "pass" : "fail",
      sourceRef: "convex/lib/security.ts · parseIpv4Numeric / isPrivateOrReservedIp",
      detail:
        parsed === null
          ? "Requires valid URL."
          : isIpv6Literal
            ? `Blocked IPv6 literal host (${rawHostname}); isPrivateOrReservedIp=${String(
                isPrivateOrReservedIp(rawHostname),
              )}.`
            : ipv4Num !== null
              ? isPrivateOrReservedIp(cleanHost)
                ? `Blocked private/loopback/metadata/RFC-5737 IPv4 literal (${ipv4Dotted}).`
                : `Non-reserved IPv4 literal (${ipv4Dotted}); Stage 2 server check still applies.`
              : !isHostSyntaxSafe
                ? "Blocked malformed or zone-bearing hostname."
                : !isPublicHost
                  ? `Blocked internal, local, metadata, or single-label hostname (${cleanHost}).`
                  : `Public FQDN (${cleanHost}) passed Stage 1 pre-flight.`,
    },
    {
      id: "server_dns",
      label: "Live DNS A/AAAA + IP-pinned TLS + no 3xx",
      stage: "stage_2_server_delivery",
      status: "server_only",
      sourceRef: "convex/webhooks.ts · fire",
      detail:
        "Enforced server-side on fire (not queried in browser): rejects private/reserved A/AAAA records, pins TLS socket, blocks redirects, 64 KB / 10s caps.",
    },
  ];

  let guardSymbol = "validateOutboundWebhookUrl (Stage 1 passed)";
  if (!result.ok) {
    if (result.error.includes("Private or reserved IP")) {
      guardSymbol = "parseIpv4Numeric + isPrivateOrReservedIp";
    } else if (result.error.includes("IPv6")) {
      guardSymbol = "validateOutboundWebhookUrl + parseIpv6Groups";
    } else {
      guardSymbol = "validateOutboundWebhookUrl";
    }
  }

  return {
    stage1Verdict: result.ok ? "pass_preflight" : "blocked",
    verdictBadge: result.ok
      ? "PASSES URL PRE-FLIGHT (SERVER DNS CHECK AT DELIVERY)"
      : "BLOCKED AT URL PRE-FLIGHT",
    exactError: result.ok ? null : result.error,
    guardSymbol,
    parsedHostname: result.ok ? result.hostname : cleanHost || null,
    normalizedIpv4: ipv4Dotted,
    checks,
    serverStage2Note,
  };
}

export type AuxInspectorVerdict = {
  readonly ok: boolean;
  readonly badge: string;
  readonly detail: string;
  readonly sourceRef: string;
};

export function inspectSameOriginRedirect(
  rawUrl: string,
  exactPathname?: string,
): AuxInspectorVerdict {
  if (rawUrl.length > MAX_INSPECTOR_INPUT_LEN) {
    return {
      ok: false,
      badge: "BLOCKED",
      detail: `Input exceeds ${MAX_INSPECTOR_INPUT_LEN}-character safety bound`,
      sourceRef: "convex/lib/security.ts · validateSameOriginUrl",
    };
  }
  const res = validateSameOriginUrl(
    rawUrl,
    INSPECTOR_ALLOWED_ORIGINS,
    exactPathname ? { exactPathname } : undefined,
  );
  return res.ok
    ? {
        ok: true,
        badge: "ALLOWED (SAME ORIGIN)",
        detail: `Normalized callback URL: ${res.url}`,
        sourceRef: "convex/lib/security.ts · validateSameOriginUrl",
      }
    : {
        ok: false,
        badge: "BLOCKED",
        detail: res.error,
        sourceRef: "convex/lib/security.ts · validateSameOriginUrl",
      };
}

export function inspectWebhookIdempotency(rawKey: string): AuxInspectorVerdict {
  if (rawKey.length > MAX_INSPECTOR_INPUT_LEN) {
    return {
      ok: false,
      badge: "BLOCKED",
      detail: `Input exceeds ${MAX_INSPECTOR_INPUT_LEN}-character safety bound`,
      sourceRef: "convex/lib/security.ts · validateWebhookIdempotencyKey",
    };
  }
  const ok = validateWebhookIdempotencyKey(rawKey);
  return ok
    ? {
        ok: true,
        badge: "VALID HEADER KEY",
        detail: `Accepted (${rawKey.length}/128 ASCII [A-Za-z0-9._:-] characters).`,
        sourceRef: "convex/lib/security.ts · validateWebhookIdempotencyKey",
      }
    : {
        ok: false,
        badge: "BLOCKED",
        detail: "Invalid idempotencyKey format (requires 1–128 chars in [A-Za-z0-9._:-], zero CRLF/spaces).",
        sourceRef: "convex/lib/security.ts · validateWebhookIdempotencyKey",
      };
}

export function inspectResendFrom(rawFrom: string): AuxInspectorVerdict {
  if (rawFrom.length > MAX_INSPECTOR_INPUT_LEN) {
    return {
      ok: false,
      badge: "BLOCKED",
      detail: `Input exceeds ${MAX_INSPECTOR_INPUT_LEN}-character safety bound`,
      sourceRef: "convex/lib/security.ts · validateResendFromAddress",
    };
  }
  const res = validateResendFromAddress(rawFrom);
  return res.ok
    ? {
        ok: true,
        badge: "VALID SENDER HEADER",
        detail: `Normalized From header: ${res.from}`,
        sourceRef: "convex/lib/security.ts · validateResendFromAddress",
      }
    : {
        ok: false,
        badge: "BLOCKED",
        detail: res.error,
        sourceRef: "convex/lib/security.ts · validateResendFromAddress",
      };
}

export function inspectOperatorAgencyIdBinding(
  headerVal: string,
  bodyVal: string,
): AuxInspectorVerdict {
  if (headerVal.length > MAX_INSPECTOR_INPUT_LEN || bodyVal.length > MAX_INSPECTOR_INPUT_LEN) {
    return {
      ok: false,
      badge: "BLOCKED (HTTP 400)",
      detail: `Input exceeds ${MAX_INSPECTOR_INPUT_LEN}-character safety bound`,
      sourceRef: "convex/lib/security.ts · extractValidatedAgencyId",
    };
  }
  const res = extractValidatedAgencyId(headerVal || null, bodyVal || undefined);
  return res.ok
    ? {
        ok: true,
        badge: "BOUND AGENCY ID",
        detail: `Resolved agencyId: ${res.agencyId} (Path 2 operator-secret check passed).`,
        sourceRef: "convex/lib/security.ts · extractValidatedAgencyId",
      }
    : {
        ok: false,
        badge: "BLOCKED (HTTP 400)",
        detail: res.error,
        sourceRef: "convex/lib/security.ts · extractValidatedAgencyId",
      };
}

/* -------------------------------------------------------------------------- */
/* RFC-2606 / RFC-5737 / RFC-1918 / RFC-4291 Synthetic Presets                */
/* -------------------------------------------------------------------------- */

export const SECURITY_INSPECTOR_TABS = ["ssrf_guard", "tenant_scope"] as const;
export type SecurityInspectorTabId = (typeof SECURITY_INSPECTOR_TABS)[number];

export const WEBHOOK_SSRF_PRESET_IDS = [
  "valid_rfc2606",
  "blocked_http",
  "blocked_loopback",
  "blocked_metadata",
  "blocked_ipv4_mapped_v6",
  "blocked_hex_ip",
  "blocked_creds",
  "blocked_port",
  "blocked_internal_host",
  "blocked_rfc5737",
] as const;

export type WebhookSsrfPresetId = (typeof WEBHOOK_SSRF_PRESET_IDS)[number];

export type WebhookSsrfPreset = {
  readonly id: WebhookSsrfPresetId;
  readonly label: string;
  readonly expectedVerdict: "pass_preflight" | "blocked";
  readonly url: string;
  readonly category: string;
};

export const WEBHOOK_SSRF_PRESETS: ReadonlyArray<WebhookSsrfPreset> = [
  {
    id: "valid_rfc2606",
    label: "Valid RFC-2606",
    expectedVerdict: "pass_preflight",
    url: "https://hooks.example.com/mc-events",
    category: "Public FQDN",
  },
  {
    id: "blocked_http",
    label: "HTTP Scheme",
    expectedVerdict: "blocked",
    url: "http://hooks.example.com/mc-events",
    category: "Non-HTTPS",
  },
  {
    id: "blocked_loopback",
    label: "Loopback IP",
    expectedVerdict: "blocked",
    url: "http://127.0.0.1/hook",
    category: "127.0.0.0/8",
  },
  {
    id: "blocked_metadata",
    label: "Cloud Metadata",
    expectedVerdict: "blocked",
    url: "http://169.254.169.254/latest/meta-data",
    category: "169.254.0.0/16",
  },
  {
    id: "blocked_ipv4_mapped_v6",
    label: "IPv4-Mapped v6",
    expectedVerdict: "blocked",
    url: "https://[::ffff:10.0.0.1]/hook",
    category: "IPv6 Literal",
  },
  {
    id: "blocked_hex_ip",
    label: "Hex Loopback",
    expectedVerdict: "blocked",
    url: "https://0x7f000001/hook",
    category: "Obfuscated IP",
  },
  {
    id: "blocked_creds",
    label: "Embedded Creds",
    expectedVerdict: "blocked",
    url: "https://user:pass@hooks.example.com/hook",
    category: "Userinfo",
  },
  {
    id: "blocked_port",
    label: "Port 8443",
    expectedVerdict: "blocked",
    url: "https://hooks.example.com:8443/hook",
    category: "Non-443 Port",
  },
  {
    id: "blocked_internal_host",
    label: "Metadata Host",
    expectedVerdict: "blocked",
    url: "https://metadata.google.internal/computeMetadata/v1/",
    category: "Internal Host",
  },
  {
    id: "blocked_rfc5737",
    label: "RFC-5737 Test",
    expectedVerdict: "blocked",
    url: "https://192.0.2.10/hook",
    category: "TEST-NET-1",
  },
] as const;

export const AUX_VERIFIER_MODES = ["same_origin", "idempotency", "resend_from"] as const;
export type AuxVerifierMode = (typeof AUX_VERIFIER_MODES)[number];

export const SAME_ORIGIN_PRESETS = [
  {
    id: "stripe_callback",
    label: "Stripe Return + Placeholder",
    value:
      "https://mc.hustlelaunch.com/app/settings?billing=success&session_id={CHECKOUT_SESSION_ID}",
  },
  {
    id: "protocol_relative",
    label: "Protocol-Relative //evil",
    value: "//evil.example/app/settings",
  },
  {
    id: "off_origin",
    label: "Off-Origin Redirect",
    value: "https://evil.example/app/settings",
  },
  {
    id: "http_downgrade",
    label: "HTTP Downgrade",
    value: "http://mc.hustlelaunch.com/app/settings",
  },
] as const;

export const IDEMPOTENCY_PRESETS = [
  {
    id: "valid_key",
    label: "Valid Automation Key",
    value: "auto:northwind-demo:step-1",
  },
  {
    id: "crlf_inject",
    label: "CRLF Header Injection",
    value: "bad\r\nX-Inject: 1",
  },
  {
    id: "overlong_key",
    label: "Overlong (129 chars)",
    value: "k".repeat(129),
  },
] as const;

export const RESEND_FROM_PRESETS = [
  {
    id: "valid_from",
    label: "Valid Agency Sender",
    value: "Northwind Reports <reports@mail.example.com>",
  },
  {
    id: "sandbox_resend",
    label: "Blocked Sandbox resend.dev",
    value: "Mission Control <onboarding@resend.dev>",
  },
  {
    id: "multi_sender",
    label: "Multi-Address Spoof",
    value: "spoof@example.net, Northwind <reports@mail.example.com>",
  },
] as const;

export const AGENCY_ID_BINDING_PRESETS = [
  {
    id: "matching",
    label: "Matching Header & Body",
    headerVal: "ag_northwind_demo",
    bodyVal: "ag_northwind_demo",
  },
  {
    id: "mismatch",
    label: "Cross-Tenant Mismatch",
    headerVal: "ag_northwind_demo",
    bodyVal: "ag_beacon_demo",
  },
  {
    id: "missing",
    label: "Missing Both",
    headerVal: "",
    bodyVal: "",
  },
] as const;

/* -------------------------------------------------------------------------- */
/* Tab 2: Multi-Tenant Workspace & Role Scope Inspector                       */
/* Grounded strictly in convex/lib/auth.ts, convex/lib/tenant.ts & http.ts    */
/* -------------------------------------------------------------------------- */

export const TENANT_ACTOR_IDS = [
  "agency_admin",
  "agency_member",
  "client_portal_verified",
  "client_portal_unverified",
  "agent_auth_paths",
] as const;

export type TenantActorId = (typeof TENANT_ACTOR_IDS)[number];

export type TenantBoundaryRow = {
  readonly resource: string;
  readonly tenantScope: string;
  readonly verdict: "ALLOW" | "DENY";
  readonly serverGuard: string;
  readonly explanation: string;
};

export type TenantActorProfile = {
  readonly id: TenantActorId;
  readonly shortLabel: string;
  readonly title: string;
  readonly seatModel: string;
  readonly syntheticIdentity: string;
  readonly summary: string;
  readonly rows: ReadonlyArray<TenantBoundaryRow>;
};

export const TENANT_ACTOR_PROFILES: ReadonlyArray<TenantActorProfile> = [
  {
    id: "agency_admin",
    shortLabel: "Agency Admin",
    title: "Agency Admin (org:admin / admin)",
    seatModel: "Consumes 1 Clerk staff seat",
    syntheticIdentity: "Northwind Local Agency · org_northwind_demo · ag_northwind_demo",
    summary:
      "Verified Clerk Organization admin mapped 1:1 to Northwind via agencies.by_clerkOrg. Passes requireAgencyAdmin and requireActionAgencyAdmin; still strictly blocked from sibling tenant Beacon Ridge Agency.",
    rows: [
      {
        resource: "Northwind Agency CRM & Client CRM (Harbor Dental)",
        tenantScope: "ag_northwind_demo",
        verdict: "ALLOW",
        serverGuard: "requireAgency · findCrmWorkspace / ensureCrmWorkspace",
        explanation:
          "findCrmWorkspace reads scoped agency/client workspaces (returns null if uncreated); ensureCrmWorkspace auto-creates a missing owned client CRM row.",
      },
      {
        resource: "Stripe Checkout, Billing Portal & Outbound Webhooks",
        tenantScope: "ag_northwind_demo",
        verdict: "ALLOW",
        serverGuard: "requireAgencyAdmin / requireActionAgencyAdmin (isAdminRole)",
        explanation:
          "org:admin or admin satisfies Admin gates; webhooks.fire also enforces Stage 1 + Stage 2 DNS-pinned SSRF checks and idempotency validation.",
      },
      {
        resource: "Issue / Revoke /portal Grants & Per-Agency mc-agent Tokens",
        tenantScope: "ag_northwind_demo",
        verdict: "ALLOW",
        serverGuard: "requireAgencyAdmin · portal.revoke / agent.issueToken",
        explanation:
          "Revocation atomically deletes portalGrants + portalAllowlist; agent tokens store SHA-256 digests only.",
      },
      {
        resource: "Beacon Ridge Agency Tasks, Sites & CRM (Cross-Tenant)",
        tenantScope: "ag_beacon_demo",
        verdict: "DENY",
        serverGuard: "collectAgencyTasks · findCrmWorkspace · ensureCrmWorkspace",
        explanation:
          "Indexed by_agency / by_client / by_workspace lookups never return sibling rows; ensureCrmWorkspace throws \"workspace not found\" or \"client not found\".",
      },
    ],
  },
  {
    id: "agency_member",
    shortLabel: "Agency Member",
    title: "Agency Staff Member (org:member)",
    seatModel: "Consumes 1 Clerk staff seat",
    syntheticIdentity: "Northwind Local Agency · org_northwind_demo · role: org:member",
    summary:
      "Standard agency delivery staff inside Northwind's Clerk Organization. Operates day-to-day audits, tasks, and CRM inside Northwind; blocked from Admin-only billing, webhook, portal-grant, and token actions.",
    rows: [
      {
        resource: "Northwind Audits, Tasks & Delivery Projects",
        tenantScope: "ag_northwind_demo",
        verdict: "ALLOW",
        serverGuard: "requireAgency · collectAgencyTasks (by_client + by_workspace)",
        explanation:
          "Collects strictly Northwind-owned client and workspace tasks with zero full-table scans.",
      },
      {
        resource: "Northwind Agency CRM & Client CRM Workspaces",
        tenantScope: "ag_northwind_demo",
        verdict: "ALLOW",
        serverGuard: "requireAgency · findCrmWorkspace / ensureCrmWorkspace",
        explanation:
          "Active org membership authorizes reading and updating workspaces owned by ag_northwind_demo.",
      },
      {
        resource: "Stripe Billing, Outbound Webhooks & /portal Grant Admin",
        tenantScope: "ag_northwind_demo",
        verdict: "DENY",
        serverGuard: "requireAgencyAdmin (\"Admin role required\") · requireActionAgencyAdmin (\"Admin only\")",
        explanation:
          "Server-side isAdminRole checks reject org:member before billing sessions, webhooks.fire, Resend domain setup, or portal revocations.",
      },
      {
        resource: "Beacon Ridge Agency Records (Cross-Tenant)",
        tenantScope: "ag_beacon_demo",
        verdict: "DENY",
        serverGuard: "agencies.by_clerkOrg · findCrmWorkspace",
        explanation:
          "JWT org_id binds strictly to ag_northwind_demo; cross-tenant workspace or client IDs return null or throw not found.",
      },
    ],
  },
  {
    id: "client_portal_verified",
    shortLabel: "$0 Client Portal",
    title: "External Client Portal Stakeholder (Verified Email)",
    seatModel: "$0 extra · outside Clerk staff org",
    syntheticIdentity: "user_portal_demo · owner@harbordental.example.com (verified)",
    summary:
      "External stakeholder for Harbor Dental (example.com) with no Clerk orgId. Authorized exclusively via Convex portalGrants matched on subject or verified email.",
    rows: [
      {
        resource: "Harbor Dental Shared Findings (shared: true), Health & Contacts",
        tenantScope: "client: Harbor Dental",
        verdict: "ALLOW",
        serverGuard: "getActivePortalGrants · extractVerifiedIdentityEmail · hasPortalGrantForClient",
        explanation:
          "Matches by_clerkUser or verified-email by_email (where !g.clerkUserId || g.clerkUserId === userId) and drops deleted clients.",
      },
      {
        resource: "Harbor Dental Unshared Findings & Internal Agency Task Boards",
        tenantScope: "ag_northwind_demo",
        verdict: "DENY",
        serverGuard: "portal query filter (shared: true) · requireAgencyOrg",
        explanation:
          "Unshared internal audit issues and agency delivery boards are never returned by /portal queries.",
      },
      {
        resource: "Northwind Agency CRM (kind: \"agency\") & Billing Settings",
        tenantScope: "ag_northwind_demo",
        verdict: "DENY",
        serverGuard: "requireAgencyOrg (\"No active Agency organization\")",
        explanation:
          "External portal users have no Clerk staff orgId and cannot call any agency staff query or mutation.",
      },
      {
        resource: "Sibling Client Summit Plumbing (example.org)",
        tenantScope: "client: Summit Plumbing",
        verdict: "DENY",
        serverGuard: "hasPortalGrantForClient",
        explanation:
          "Grants are scoped per clientId; no active portalGrants row exists for Summit Plumbing.",
      },
    ],
  },
  {
    id: "client_portal_unverified",
    shortLabel: "Unverified / Revoked",
    title: "External User (Unverified Email or Revoked Grant)",
    seatModel: "$0 extra · fail-closed",
    syntheticIdentity: "user_unverified_demo · email_verified: false (or revoked grant)",
    summary:
      "Demonstrates fail-closed Client Portal defense: unverified Clerk emails cannot claim or match by_email grants, and Admin revocation deletes both portalGrants and portalAllowlist atomically.",
    rows: [
      {
        resource: "Email-Matched Portal Grant Lookup (by_email)",
        tenantScope: "client: Harbor Dental",
        verdict: "DENY",
        serverGuard: "extractVerifiedIdentityEmail (returns undefined)",
        explanation:
          "Requires emailVerified / email_verified to be true or \"true\"; unverified emails skip by_email lookup completely.",
      },
      {
        resource: "Grant Already Bound to Another Clerk Subject",
        tenantScope: "client: Harbor Dental",
        verdict: "DENY",
        serverGuard: "getActivePortalGrants (!g.clerkUserId || g.clerkUserId === userId)",
        explanation:
          "Prevents account takeover if an email matches a grant already bound to a different clerkUserId.",
      },
      {
        resource: "Previously Granted Client After Admin portal.revoke",
        tenantScope: "client: Harbor Dental",
        verdict: "DENY",
        serverGuard: "portal.revoke + getActivePortalGrants",
        explanation:
          "Admin revocation deletes both the grant row and matching portalAllowlist record immediately.",
      },
      {
        resource: "Agency Cockpit Routes (/app/*)",
        tenantScope: "ag_northwind_demo",
        verdict: "DENY",
        serverGuard: "requireAgencyOrg",
        explanation:
          "No active Clerk Organization claim; agency staff mutations and queries fail closed.",
      },
    ],
  },
  {
    id: "agent_auth_paths",
    shortLabel: "mc-agent HTTP",
    title: "Local Rust mc-agent HTTP Auth (Path 1 Token vs Path 2 Operator)",
    seatModel: "Per-agency 256-bit SHA-256 token · $0/page",
    syntheticIdentity: "convex/http.ts · /agent/* vs /trigger/handoffs*",
    summary:
      "Separates Path 1 per-agency mc-agent refresh tokens (authoritative agency binding via agentTokens.by_refreshHash) from Path 2 operator-secret routes validated by extractValidatedAgencyId.",
    rows: [
      {
        resource: "Path 1: Per-Agency mc-agent Token on /agent/* (Matching or Omitted Header)",
        tenantScope: "ag_northwind_demo",
        verdict: "ALLOW",
        serverGuard: "convex/http.ts · agentTokens.by_refreshHash (SHA-256)",
        explanation:
          "Token hash authoritatively resolves agencyId from Convex; matching optional X-MC-Agency-Id header or body succeeds.",
      },
      {
        resource: "Path 1: Per-Agency Token with Conflicting X-MC-Agency-Id",
        tenantScope: "ag_northwind_demo vs ag_beacon_demo",
        verdict: "DENY",
        serverGuard: "convex/http.ts (HTTP 403 \"agency_mismatch\")",
        explanation:
          "If a request sends an agencyId different from the token's bound agency, the HTTP handler fails closed with 403.",
      },
      {
        resource: "Path 1: Per-Agency Token Calling /trigger/handoffs*",
        tenantScope: "Trigger.dev worker endpoints",
        verdict: "DENY",
        serverGuard: "convex/http.ts (HTTP 403 \"trigger_secret_required\")",
        explanation:
          "Per-agency crawler tokens are rejected on Trigger.dev handoff routes, which require the dedicated trigger service secret.",
      },
      {
        resource: "Path 2: Operator Service Secret Header/Body Validation",
        tenantScope: "Interactive tester below",
        verdict: "ALLOW",
        serverGuard: "convex/lib/security.ts · extractValidatedAgencyId",
        explanation:
          "Requires at least one non-empty agencyId and returns HTTP 400 on missing or conflicting header/body values.",
      },
    ],
  },
] as const;

export type SameOriginPresetId = (typeof SAME_ORIGIN_PRESETS)[number]["id"];
export type IdempotencyPresetId = (typeof IDEMPOTENCY_PRESETS)[number]["id"];
export type ResendFromPresetId = (typeof RESEND_FROM_PRESETS)[number]["id"];
export type AgencyIdBindingPresetId = (typeof AGENCY_ID_BINDING_PRESETS)[number]["id"];
export type AuxVerifierPresetId =
  | SameOriginPresetId
  | IdempotencyPresetId
  | ResendFromPresetId;

const SECURITY_INSPECTOR_TAB_SET: ReadonlySet<string> = new Set(SECURITY_INSPECTOR_TABS);
const WEBHOOK_SSRF_PRESET_SET: ReadonlySet<string> = new Set(WEBHOOK_SSRF_PRESET_IDS);
const AUX_VERIFIER_MODE_SET: ReadonlySet<string> = new Set(AUX_VERIFIER_MODES);
const TENANT_ACTOR_SET: ReadonlySet<string> = new Set(TENANT_ACTOR_IDS);
const AGENCY_ID_BINDING_PRESET_SET: ReadonlySet<string> = new Set(
  AGENCY_ID_BINDING_PRESETS.map((p) => p.id),
);
const SAME_ORIGIN_PRESET_SET: ReadonlySet<string> = new Set(SAME_ORIGIN_PRESETS.map((p) => p.id));
const IDEMPOTENCY_PRESET_SET: ReadonlySet<string> = new Set(IDEMPOTENCY_PRESETS.map((p) => p.id));
const RESEND_FROM_PRESET_SET: ReadonlySet<string> = new Set(RESEND_FROM_PRESETS.map((p) => p.id));

/** Prototype-safe membership checks against closed security-inspector scenario allowlists. */
export function isSecurityInspectorTabId(value: unknown): value is SecurityInspectorTabId {
  return typeof value === "string" && SECURITY_INSPECTOR_TAB_SET.has(value);
}

export function isWebhookSsrfPresetId(value: unknown): value is WebhookSsrfPresetId {
  return typeof value === "string" && WEBHOOK_SSRF_PRESET_SET.has(value);
}

export function isAuxVerifierMode(value: unknown): value is AuxVerifierMode {
  return typeof value === "string" && AUX_VERIFIER_MODE_SET.has(value);
}

export function isTenantActorId(value: unknown): value is TenantActorId {
  return typeof value === "string" && TENANT_ACTOR_SET.has(value);
}

export function isAgencyIdBindingPresetId(value: unknown): value is AgencyIdBindingPresetId {
  return typeof value === "string" && AGENCY_ID_BINDING_PRESET_SET.has(value);
}

export function getWebhookSsrfPreset(rawId: unknown): WebhookSsrfPreset | null {
  if (!isWebhookSsrfPresetId(rawId)) return null;
  return WEBHOOK_SSRF_PRESETS.find((preset) => preset.id === rawId) ?? null;
}

export function getAuxVerifierPreset(
  mode: AuxVerifierMode,
  rawId: unknown,
): { readonly id: AuxVerifierPresetId; readonly label: string; readonly value: string } {
  if (mode === "same_origin") {
    if (typeof rawId === "string" && SAME_ORIGIN_PRESET_SET.has(rawId)) {
      const matched = SAME_ORIGIN_PRESETS.find((p) => p.id === rawId);
      if (matched) return matched;
    }
    return SAME_ORIGIN_PRESETS[0]!;
  }
  if (mode === "idempotency") {
    if (typeof rawId === "string" && IDEMPOTENCY_PRESET_SET.has(rawId)) {
      const matched = IDEMPOTENCY_PRESETS.find((p) => p.id === rawId);
      if (matched) return matched;
    }
    return IDEMPOTENCY_PRESETS[0]!;
  }
  if (typeof rawId === "string" && RESEND_FROM_PRESET_SET.has(rawId)) {
    const matched = RESEND_FROM_PRESETS.find((p) => p.id === rawId);
    if (matched) return matched;
  }
  return RESEND_FROM_PRESETS[0]!;
}

export function getTenantActorProfile(rawId: unknown): TenantActorProfile | null {
  if (!isTenantActorId(rawId)) return null;
  return TENANT_ACTOR_PROFILES.find((actor) => actor.id === rawId) ?? null;
}

export function getAgencyIdBindingPreset(
  rawId: unknown,
): (typeof AGENCY_ID_BINDING_PRESETS)[number] | null {
  if (!isAgencyIdBindingPresetId(rawId)) return null;
  return AGENCY_ID_BINDING_PRESETS.find((preset) => preset.id === rawId) ?? null;
}

export function resolveSecurityInspectorPlan(raw?: unknown): PlanId {
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    if (normalized === "starter" || normalized === "pro" || normalized === "enterprise") {
      return normalized;
    }
  }
  return "pro";
}

/* -------------------------------------------------------------------------- */
/* Closed-Allowlist Synthetic Deep-Linking & ?seats= Bridge Helpers           */
/* -------------------------------------------------------------------------- */

export type SecuritySearch = {
  plan?: PlanId;
  src?: PlanAttributionSource;
  seats?: number;
  tab?: SecurityInspectorTabId;
  preset?: WebhookSsrfPresetId;
  actor?: TenantActorId;
  aux?: AuxVerifierMode;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readSafeOwnField(source: unknown, key: string): unknown {
  if (!isPlainObject(source)) return undefined;
  try {
    return Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
  } catch {
    return undefined;
  }
}

/** Strictly validate `/security?tab=` against exact canonical lowercase `SECURITY_INSPECTOR_TABS`. */
export function normalizeSecurityTabQuery(raw: unknown): SecurityInspectorTabId | null {
  return isSecurityInspectorTabId(raw) ? raw : null;
}

/** Strictly validate `/security?preset=` against exact canonical lowercase `WEBHOOK_SSRF_PRESET_IDS`. */
export function normalizeSecurityPresetQuery(raw: unknown): WebhookSsrfPresetId | null {
  return isWebhookSsrfPresetId(raw) ? raw : null;
}

/** Strictly validate `/security?actor=` against exact canonical lowercase `TENANT_ACTOR_IDS`. */
export function normalizeSecurityActorQuery(raw: unknown): TenantActorId | null {
  return isTenantActorId(raw) ? raw : null;
}

/** Strictly validate `/security?aux=` against exact canonical lowercase `AUX_VERIFIER_MODES`. */
export function normalizeSecurityAuxQuery(raw: unknown): AuxVerifierMode | null {
  return isAuxVerifierMode(raw) ? raw : null;
}

/** Strictly validate `/security?seats=` inside `[MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT]` (`1..500`). */
export function normalizeSecuritySeatsQuery(raw: unknown): number | null {
  return parseStrictBoundedInt(raw, MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT);
}

/**
 * Resolve the initial active tab on `#security-inspector` from validated closed-allowlist
 * query parameters. Explicit `tab` wins; when `tab` is omitted and ONLY `actor` is set (with
 * neither `preset` nor `aux`), opens `"tenant_scope"`; otherwise defaults to `"ssrf_guard"`.
 */
export function resolveInitialSecurityInspectorTab(opts?: {
  readonly tab?: unknown;
  readonly preset?: unknown;
  readonly actor?: unknown;
  readonly aux?: unknown;
}): SecurityInspectorTabId {
  const tab = normalizeSecurityTabQuery(readSafeOwnField(opts, "tab"));
  if (tab !== null) return tab;
  const preset = normalizeSecurityPresetQuery(readSafeOwnField(opts, "preset"));
  const aux = normalizeSecurityAuxQuery(readSafeOwnField(opts, "aux"));
  const actor = normalizeSecurityActorQuery(readSafeOwnField(opts, "actor"));
  if (actor !== null && preset === null && aux === null) {
    return "tenant_scope";
  }
  return "ssrf_guard";
}

/**
 * Prototype-safe, fail-closed TanStack Router `validateSearch` validator for `/security`.
 * Preserves ONLY closed-allowlist `plan`, `src`, bounded integer `seats` (`1..500`), canonical
 * `tab`, synthetic `preset`, synthetic `actor`, and canonical `aux`.
 *
 * STRICT SECURITY BOUNDARY: NEVER accepts arbitrary hostnames, live webhook URLs, custom
 * redirect URLs, emails, API keys, workspace IDs, file paths, or free-form strings — discards
 * all unknown/malformed keys, floats, negatives, leading zeros, scientific notation, arrays,
 * control chars, throwing getters, and prototype-mutating payloads fail-closed.
 */
export function validateSecuritySearch(search: Record<string, unknown>): SecuritySearch {
  if (!isPlainObject(search)) {
    return {};
  }
  const base = validateStrictPlanSearch(search);
  const seats = normalizeSecuritySeatsQuery(readSafeOwnField(search, "seats"));
  const tab = normalizeSecurityTabQuery(readSafeOwnField(search, "tab"));
  const preset = normalizeSecurityPresetQuery(readSafeOwnField(search, "preset"));
  const actor = normalizeSecurityActorQuery(readSafeOwnField(search, "actor"));
  const aux = normalizeSecurityAuxQuery(readSafeOwnField(search, "aux"));
  return {
    ...base,
    ...(seats !== null ? { seats } : {}),
    ...(tab !== null ? { tab } : {}),
    ...(preset !== null ? { preset } : {}),
    ...(actor !== null ? { actor } : {}),
    ...(aux !== null ? { aux } : {}),
  };
}

/**
 * Prototype-safe builder for `/security` TanStack Router search objects containing only
 * closed-allowlist synthetic scenario IDs, `plan`, `src`, and bounded integer `seats`.
 */
export function buildSecuritySearch(
  opts?: {
    readonly plan?: PlanId | null;
    readonly src?: PlanAttributionSource | null;
    readonly seats?: unknown;
    readonly tab?: unknown;
    readonly preset?: unknown;
    readonly actor?: unknown;
    readonly aux?: unknown;
  } | null,
): SecuritySearch {
  if (!isPlainObject(opts)) {
    return {};
  }
  const rawPlan = readSafeOwnField(opts, "plan");
  const rawSrc = readSafeOwnField(opts, "src");
  const base = buildMarketingSearch(
    rawPlan as PlanId | null | undefined,
    rawSrc as PlanAttributionSource | null | undefined,
  );
  const seats = normalizeSecuritySeatsQuery(readSafeOwnField(opts, "seats"));
  const tab = normalizeSecurityTabQuery(readSafeOwnField(opts, "tab"));
  const preset = normalizeSecurityPresetQuery(readSafeOwnField(opts, "preset"));
  const actor = normalizeSecurityActorQuery(readSafeOwnField(opts, "actor"));
  const aux = normalizeSecurityAuxQuery(readSafeOwnField(opts, "aux"));
  return {
    ...base,
    ...(seats !== null ? { seats } : {}),
    ...(tab !== null ? { tab } : {}),
    ...(preset !== null ? { preset } : {}),
    ...(actor !== null ? { actor } : {}),
    ...(aux !== null ? { aux } : {}),
  };
}

/**
 * Pure canonical share-URL builder for `/security#security-inspector`.
 * Always anchors strictly to `https://mc.hustlelaunch.com/security#security-inspector`
 * (never dynamic host reflection) and enforces active-tab scoping fail-closed:
 * - When `tab === "ssrf_guard"`, emits only `tab`, optional synthetic `preset`, optional `aux`,
 *   optional bounded `seats`, and optional allowlisted `src` (never `actor`).
 * - When `tab === "tenant_scope"`, emits only `tab`, optional synthetic `actor`, optional
 *   bounded `seats`, and optional allowlisted `src` (never `preset` or `aux`).
 * - NEVER emits `plan`, arbitrary URLs/hosts, custom user-typed text, emails, API keys,
 *   workspace IDs, file paths, or PII; omits invalid/empty params with no dangling `?`.
 */
export function buildSecurityInspectorShareUrl(
  opts?: {
    readonly tab?: unknown;
    readonly preset?: unknown;
    readonly actor?: unknown;
    readonly aux?: unknown;
    readonly seats?: unknown;
    readonly src?: PlanAttributionSource | null;
  } | null,
): string {
  if (!isPlainObject(opts)) {
    return `${SECURITY_INSPECTOR_SHARE_BASE_URL}#${SECURITY_INSPECTOR_HASH}`;
  }
  const tab = normalizeSecurityTabQuery(readSafeOwnField(opts, "tab"));
  const preset = normalizeSecurityPresetQuery(readSafeOwnField(opts, "preset"));
  const actor = normalizeSecurityActorQuery(readSafeOwnField(opts, "actor"));
  const aux = normalizeSecurityAuxQuery(readSafeOwnField(opts, "aux"));
  const seats = normalizeSecuritySeatsQuery(readSafeOwnField(opts, "seats"));
  const src = normalizePlanAttributionSource(readSafeOwnField(opts, "src"));

  const params = new URLSearchParams();
  if (tab !== null) {
    params.set("tab", tab);
    if (tab === "ssrf_guard") {
      if (preset !== null) params.set("preset", preset);
      if (aux !== null) params.set("aux", aux);
    } else {
      if (actor !== null) params.set("actor", actor);
    }
  } else {
    // No explicit tab: keep scoped cleanly if only one tab's synthetic IDs are supplied
    const hasSsrfParams = preset !== null || aux !== null;
    if (hasSsrfParams) {
      if (preset !== null) params.set("preset", preset);
      if (aux !== null) params.set("aux", aux);
    } else if (actor !== null) {
      params.set("actor", actor);
    }
  }

  if (seats !== null) {
    params.set("seats", String(seats));
  }
  if (src !== null) {
    params.set("src", src);
  }

  const qs = params.toString();
  return qs
    ? `${SECURITY_INSPECTOR_SHARE_BASE_URL}?${qs}#${SECURITY_INSPECTOR_HASH}`
    : `${SECURITY_INSPECTOR_SHARE_BASE_URL}#${SECURITY_INSPECTOR_HASH}`;
}

export type SecurityInspectorBridgeSearchInput =
  | {
      readonly planId?: unknown;
      readonly src?: unknown;
      readonly seats?: unknown;
    }
  | null
  | undefined;

export type SecurityInspectorBridgeSearches = {
  readonly planId: PlanId;
  readonly src: PlanAttributionSource | null;
  readonly forwardedSeats: number | null;
  readonly ctaSearch: { plan?: PlanId; src?: PlanAttributionSource };
  readonly pricingEstimatorSearch: PricingSearch;
  readonly compareRoiSearch: CompareHubSearch;
  readonly forAgenciesSearch: ForAgenciesSearch;
};

/**
 * Pure, prototype-safe outbound bridge search builder for `/security#security-inspector`.
 * - Keeps `ctaSearch` strictly seats-free for auth routes (`/sign-up`, `/select-agency`,
 *   `/app/settings`) and `/docs`.
 * - Preserves exact validated `seats` (including `>100` on Enterprise) when matching `planId`,
 *   or aligns mismatched seats to `initialStaffSeatsForPlan(planId)` so outbound links to
 *   `/pricing#plan-estimator`, `/compare#roi-worksheet`, and `/for-agencies#onboarding-timeline`
 *   never contradict the selected tier.
 */
export function buildSecurityInspectorBridgeSearches(
  input?: SecurityInspectorBridgeSearchInput | unknown,
): SecurityInspectorBridgeSearches {
  const planId = resolveSecurityInspectorPlan(readSafeOwnField(input, "planId"));
  const src = normalizePlanAttributionSource(readSafeOwnField(input, "src"));
  const validatedSeats = normalizeSecuritySeatsQuery(readSafeOwnField(input, "seats"));
  const forwardedSeats =
    validatedSeats !== null
      ? recommendAgencyPlan(validatedSeats).planId === planId
        ? validatedSeats
        : initialStaffSeatsForPlan(planId)
      : null;

  const ctaSearch = buildMarketingSearch(planId, src);
  const pricingEstimatorSearch = buildPricingHubSearch({
    plan: planId,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });
  const compareRoiSearch = buildCompareHubSearch(
    planId,
    src,
    null,
    forwardedSeats !== null ? { seats: forwardedSeats } : undefined,
  );
  const forAgenciesSearch = buildForAgenciesSearch({
    plan: planId,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });

  return {
    planId,
    src,
    forwardedSeats,
    ctaSearch,
    pricingEstimatorSearch,
    compareRoiSearch,
    forAgenciesSearch,
  };
}

function sanitizeSecurityMarkdownText(raw: string): string {
  return raw
    .replaceAll("\r", "\\r")
    .replaceAll("\n", "\\n")
    .replaceAll("\t", "\\t")
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replaceAll("<", "(")
    .replaceAll(">", ")");
}

function sanitizeSecurityTableCell(raw: string): string {
  return sanitizeSecurityMarkdownText(raw).replaceAll("|", "\\|");
}

function pickOwnInspectorField(
  source: unknown,
  key: keyof SecurityInspectorMarkdownInput,
): unknown {
  return readSafeOwnField(source, key);
}

export type SecurityInspectorMarkdownInput = {
  readonly activeTab?: unknown;
  readonly webhookPresetId?: unknown;
  readonly auxMode?: unknown;
  readonly auxPresetId?: unknown;
  readonly actorId?: unknown;
  readonly agencyBindingPresetId?: unknown;
  readonly planId?: unknown;
  readonly seats?: unknown;
  readonly customInputOmitted?: unknown;
};

const AUX_MODE_DISPLAY_LABELS: Record<AuxVerifierMode, string> = {
  same_origin: "Same-Origin Redirect",
  idempotency: "Idempotency Key",
  resend_from: "Resend From Header",
};

/**
 * Pure, deterministic, zero-PII partner-ready Markdown verification summary generator for
 * `#security-inspector` (`/security`).
 *
 * Accepts strictly closed-allowlist synthetic scenario IDs only (never interpolating user-entered
 * free text, credentials, internal hosts, or PII). Every output string is sanitized against raw
 * control characters, angle brackets, and Markdown table injection, grounded 1:1 in
 * `convex/lib/security.ts`, `convex/lib/auth.ts`, `convex/lib/tenant.ts`, `convex/webhooks.ts`,
 * `convex/http.ts`, and `PLANS`.
 */
export function formatSecurityInspectorMarkdown(
  input: SecurityInspectorMarkdownInput = {},
): string {
  const rawTab = pickOwnInspectorField(input, "activeTab");
  const safeTab: SecurityInspectorTabId = isSecurityInspectorTabId(rawTab)
    ? rawTab
    : "ssrf_guard";

  const webhookPreset =
    getWebhookSsrfPreset(pickOwnInspectorField(input, "webhookPresetId")) ??
    WEBHOOK_SSRF_PRESETS[0]!;

  const rawAuxMode = pickOwnInspectorField(input, "auxMode");
  const safeAuxMode: AuxVerifierMode = isAuxVerifierMode(rawAuxMode)
    ? rawAuxMode
    : "same_origin";
  const auxPreset = getAuxVerifierPreset(
    safeAuxMode,
    pickOwnInspectorField(input, "auxPresetId"),
  );

  const actor =
    getTenantActorProfile(pickOwnInspectorField(input, "actorId")) ??
    TENANT_ACTOR_PROFILES[0]!;

  const agencyBindingPreset =
    getAgencyIdBindingPreset(pickOwnInspectorField(input, "agencyBindingPresetId")) ??
    AGENCY_ID_BINDING_PRESETS[0]!;

  const safePlanId = resolveSecurityInspectorPlan(pickOwnInspectorField(input, "planId"));
  const selectedPlan = PLANS[safePlanId];
  const validatedSeats = normalizeSecuritySeatsQuery(pickOwnInspectorField(input, "seats"));
  const alignedSeats =
    validatedSeats !== null
      ? recommendAgencyPlan(validatedSeats).planId === safePlanId
        ? validatedSeats
        : initialStaffSeatsForPlan(safePlanId)
      : null;
  const isCustomInputOmitted = pickOwnInspectorField(input, "customInputOmitted") === true;

  const lines: string[] = [
    "## Mission Control OS — Security & Multi-Tenant Verification Summary",
    "",
    "> Generated client-side from deterministic synthetic test scenarios mirroring `convex/lib/security.ts`, `convex/lib/auth.ts`, `convex/lib/tenant.ts`, `convex/webhooks.ts`, and `convex/http.ts` (zero live credentials, zero PII, zero outbound network requests).",
  ];

  if (isCustomInputOmitted) {
    lines.push(
      "> **Custom Input Excluded:** Browser-typed text is omitted to prevent leaking internal hostnames, credentials, or PII. The verdicts below reflect the active synthetic preset only.",
    );
  }

  if (safeTab === "ssrf_guard") {
    const webhookInspection = inspectOutboundWebhook(webhookPreset.url);
    const auxVerdict =
      safeAuxMode === "same_origin"
        ? inspectSameOriginRedirect(auxPreset.value)
        : safeAuxMode === "idempotency"
          ? inspectWebhookIdempotency(auxPreset.value)
          : inspectResendFrom(auxPreset.value);

    lines.push(
      "",
      "### Outbound Webhook SSRF Pre-Flight Verdict (Synthetic Scenario)",
      `- Synthetic preset: ${sanitizeSecurityMarkdownText(webhookPreset.label)} (${sanitizeSecurityMarkdownText(webhookPreset.category)})`,
      `- Synthetic target vector: \`${sanitizeSecurityMarkdownText(webhookPreset.url)}\``,
      `- Stage 1 verdict: **${sanitizeSecurityMarkdownText(webhookInspection.verdictBadge)}**`,
      `- Enforcing guard: \`${sanitizeSecurityMarkdownText(webhookInspection.guardSymbol)}\``,
    );

    if (webhookInspection.exactError) {
      lines.push(
        `- Rejection reason: ${sanitizeSecurityMarkdownText(webhookInspection.exactError)}`,
      );
    }
    if (webhookInspection.normalizedIpv4) {
      lines.push(
        `- Normalized IPv4 address: \`${sanitizeSecurityMarkdownText(webhookInspection.normalizedIpv4)}\``,
      );
    }

    lines.push(
      "",
      "| Guard Check | Stage | Status | Detail |",
      "| --- | --- | --- | --- |",
    );

    for (const check of webhookInspection.checks) {
      const stageText =
        check.stage === "stage_1_preflight" ? "Stage 1 Pre-Flight" : "Stage 2 Server";
      const statusText =
        check.status === "pass"
          ? "PASS"
          : check.status === "fail"
            ? "BLOCKED"
            : "SERVER-ONLY";
      lines.push(
        `| ${sanitizeSecurityTableCell(check.label)} | ${stageText} | ${statusText} | ${sanitizeSecurityTableCell(check.detail)} |`,
      );
    }

    lines.push(
      "",
      `- Stage 2 server delivery guard: ${sanitizeSecurityMarkdownText(webhookInspection.serverStage2Note)}`,
      "",
      "### Companion Guard Verifier (Synthetic Scenario)",
      `- Verifier: ${AUX_MODE_DISPLAY_LABELS[safeAuxMode]}`,
      `- Synthetic preset: ${sanitizeSecurityMarkdownText(auxPreset.label)}`,
      `- Synthetic input: \`${sanitizeSecurityMarkdownText(auxPreset.value)}\``,
      `- Verdict: **${sanitizeSecurityMarkdownText(auxVerdict.badge)}**`,
      `- Guard reference: \`${sanitizeSecurityMarkdownText(auxVerdict.sourceRef)}\``,
      `- Detail: ${sanitizeSecurityMarkdownText(auxVerdict.detail)}`,
    );
  } else {
    const bindingVerdict = inspectOperatorAgencyIdBinding(
      agencyBindingPreset.headerVal,
      agencyBindingPreset.bodyVal,
    );
    const headerDisplay = agencyBindingPreset.headerVal
      ? `\`${sanitizeSecurityMarkdownText(agencyBindingPreset.headerVal)}\``
      : "(empty)";
    const bodyDisplay = agencyBindingPreset.bodyVal
      ? `\`${sanitizeSecurityMarkdownText(agencyBindingPreset.bodyVal)}\``
      : "(empty)";

    lines.push(
      "",
      "### Multi-Tenant Workspace & Role Scope Matrix (Synthetic Actor)",
      `- Synthetic actor: ${sanitizeSecurityMarkdownText(actor.title)}`,
      `- Seat & isolation model: ${sanitizeSecurityMarkdownText(actor.seatModel)}`,
      `- Synthetic identity: \`${sanitizeSecurityMarkdownText(actor.syntheticIdentity)}\``,
      `- Scope summary: ${sanitizeSecurityMarkdownText(actor.summary)}`,
      "",
      "#### Authorization Boundary Checks",
    );

    for (const row of actor.rows) {
      lines.push(
        `- **[${row.verdict}] ${sanitizeSecurityMarkdownText(row.resource)}** (Scope: ${sanitizeSecurityMarkdownText(row.tenantScope)}) — Guard: \`${sanitizeSecurityMarkdownText(row.serverGuard)}\`. ${sanitizeSecurityMarkdownText(row.explanation)}`,
      );
    }

    lines.push(
      "",
      "### Path 2 Operator agencyId Binding Check (Synthetic Scenario)",
      `- Synthetic preset: ${sanitizeSecurityMarkdownText(agencyBindingPreset.label)}`,
      `- X-MC-Agency-Id header: ${headerDisplay}`,
      `- Request body agencyId: ${bodyDisplay}`,
      `- Verdict: **${sanitizeSecurityMarkdownText(bindingVerdict.badge)}**`,
      `- Guard reference: \`${sanitizeSecurityMarkdownText(bindingVerdict.sourceRef)}\``,
      `- Detail: ${sanitizeSecurityMarkdownText(bindingVerdict.detail)}`,
    );
  }

  lines.push(
    "",
    "### Shipped Server-Side Guardrails Summary",
    "- Outbound webhook SSRF defense (`convex/lib/security.ts` & `convex/webhooks.ts`): `validateOutboundWebhookUrl`, `parseIpv4Numeric`, `parseIpv6Groups`, and `isPrivateOrReservedIp` enforce HTTPS port 443 public FQDNs and reject loopback, RFC 1918 private, CGNAT, link-local/cloud metadata, RFC 5737, alternate numeric IP encodings, IPv6 literals, and embedded credentials; Stage 2 validates all DNS A/AAAA records, pins the TLS socket, blocks 3xx redirects, and caps payloads at 64 KB / 10s (SSRF-hardened HTTPS-only, not HMAC-signed).",
    "- Origin, header & binding validators (`convex/lib/security.ts`): `validateSameOriginUrl`, `validateWebhookIdempotencyKey`, `validateResendFromAddress`, and `extractValidatedAgencyId` enforce strict callback origins, CRLF-free idempotency keys, non-sandbox sender addresses, and fail-closed operator agencyId matching.",
    "- Multi-tenant isolation & crawler privacy (`convex/lib/auth.ts`, `convex/lib/tenant.ts`, `convex/http.ts`): 1:1 Clerk Organization isolation (`agencies.by_clerkOrg`), server-side Admin RBAC (`requireAgencyAdmin`), partitioned Dual CRM (`agency` vs `client`), verified-email `$0` `/portal` grants outside Clerk staff seats, SHA-256 hashed per-agency `mc-agent` tokens, and strict HTTP response headers (`HSTS`, `CSP frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`).",
    "",
    "### Plan Tier & Source Audit Links",
    `- Selected flat tier: ${selectedPlan.label} — $${selectedPlan.priceMonthly}/mo (up to ${selectedPlan.seats} Clerk-synced staff seats; every security control included on all tiers + unlimited $0 external Client Portal users)`,
  );

  for (const planId of PLAN_ORDER) {
    const plan = PLANS[planId];
    lines.push(
      `- ${plan.label}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats (${sanitizeSecurityMarkdownText(plan.summary)})`,
    );
  }
  const shareUrl = buildSecurityInspectorShareUrl(
    safeTab === "ssrf_guard"
      ? {
          tab: "ssrf_guard",
          preset: webhookPreset.id,
          aux: safeAuxMode,
          ...(alignedSeats !== null ? { seats: alignedSeats } : {}),
        }
      : {
          tab: "tenant_scope",
          actor: actor.id,
          ...(alignedSeats !== null ? { seats: alignedSeats } : {}),
        },
  );

  lines.push(
    `- Reopen this synthetic security scenario: ${shareUrl}`,
    "- Security architecture & inspector: https://mc.hustlelaunch.com/security",
    "- Open-source repository: https://github.com/Hustle-Launch/mission-control-os",
    "- Security & Enterprise (100+ seats) inquiries: sales@hustlelaunch.com",
  );

  return lines.join("\n");
}
