/**
 * Pure, zero-Convex-import security, URL, IP, domain, and crypto helpers.
 * Safe to run in Convex V8 isolates, Node actions, and unit tests.
 */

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

/**
 * Constant-time UTF-8 string comparison without length-based early return.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ba[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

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
 * Parse canonical dotted-quad OR alternate numeric IPv4 forms (decimal, hex, octal, shorthand).
 * Returns unsigned 32-bit integer or null if not an IPv4 literal.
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
  // 0.0.0.0/8 (this network / unspecified)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC 1918)
  if (a === 10) return true;
  // 100.64.0.0/10 (RFC 6598 CGNAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC 1918)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 0 && c === 0) return true;
  // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 0 && c === 2) return true;
  // 192.168.0.0/16 (RFC 1918)
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 (benchmark)
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 198.51.100.0/24 (TEST-NET-2)
  if (a === 198 && b === 51 && c === 100) return true;
  // 203.0.113.0/24 (TEST-NET-3)
  if (a === 203 && b === 0 && c === 113) return true;
  // 224.0.0.0/4 (multicast) and 240.0.0.0/4 (reserved / broadcast)
  if (a >= 224) return true;
  return false;
}

/**
 * Parse IPv6 string (with or without [brackets]) into 8 16-bit groups.
 * Returns null if invalid or contains zone ID (`%`).
 */
export function parseIpv6Groups(raw: string): number[] | null {
  let s = raw.trim().toLowerCase();
  if (s.startsWith("[") && s.endsWith("]")) {
    s = s.slice(1, -1);
  }
  if (!s || !s.includes(":") || s.includes("%")) return null;

  // Handle trailing dotted IPv4 embedded in IPv6 (e.g. ::ffff:127.0.0.1)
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
  // Strictly allow only Global Unicast (2000::/3); blocks ::, ::1, ::ffff:0:0/96,
  // ::ffff:0:0:0/96 (IPv4-translated), 64:ff9b::/96, 100::/64, fc00::/7, fe80::/10, ff00::/8, etc.
  if ((g0 & 0xe000) !== 0x2000) return true;
  // Block special-purpose ranges inside 2000::/3:
  // 2001:0000::/32 (Teredo), 2001:0002::/48 (benchmarking), 2001:0010::/28 & 2001:0020::/28 (ORCHID),
  // 2001:0db8::/32 (documentation), 2002::/16 (6to4)
  if (g0 === 0x2001) {
    if (g1 === 0x0000 || g1 === 0x0002 || g1 === 0x0db8) return true;
    if ((g1 & 0xfff0) === 0x0010 || (g1 & 0xfff0) === 0x0020) return true;
  }
  if (g0 === 0x2002) return true;
  return false;
}

/**
 * Returns true if the given IPv4 or IPv6 literal is loopback, private, link-local,
 * metadata, reserved, non-global, or malformed (fail-closed).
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

/**
 * Validate outbound webhook target URLs (SSRF defense).
 * Enforces HTTPS, port 443 only, no embedded credentials, no internal hostnames,
 * and no private/reserved IPv4 or IPv6 literals.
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
  // Reject raw IPv6 literals on outbound webhooks
  if (rawHostname.startsWith("[") || rawHostname.includes(":")) {
    return { ok: false, error: "IPv6 literal hosts are not allowed for webhooks" };
  }

  const hostname = rawHostname.replace(/\.+$/, "");
  if (!hostname) {
    return { ok: false, error: "Invalid webhook hostname" };
  }
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((s) => hostname.endsWith(s))
  ) {
    return { ok: false, error: "Internal or local hostnames are not allowed" };
  }

  // Check canonical and alternate numeric IPv4 forms (decimal, hex, octal, shorthand)
  const v4 = parseIpv4Numeric(hostname);
  if (v4 !== null) {
    if (isBlockedIpv4Uint32(v4)) {
      return { ok: false, error: "Private or reserved IP addresses are not allowed" };
    }
  } else if (!hostname.includes(".")) {
    // Single-label internal hostnames (e.g. "redis", "db")
    return { ok: false, error: "Webhook hostname must be a public FQDN" };
  }

  return { ok: true, url: parsed, hostname };
}

export function validateWebhookIdempotencyKey(key: string): boolean {
  return /^[A-Za-z0-9._:-]{1,128}$/.test(key);
}

/**
 * Resolve primary app URL from Convex env (single source of truth).
 */
export function getAppUrl(env: Record<string, string | undefined> = process.env): string {
  return (env.MC_APP_URL ?? env.VITE_APP_URL ?? "http://127.0.0.1:5173")
    .trim()
    .replace(/\/$/, "");
}

/**
 * Resolve allowed app origins (primary MC_APP_URL + optional comma-separated MC_ALLOWED_ORIGINS).
 */
export function getAllowedOrigins(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const out = new Set<string>();
  const primary = getAppUrl(env);
  if (primary) {
    try {
      out.add(new URL(primary).origin);
    } catch {
      /* ignore */
    }
  }
  const extra = env.MC_ALLOWED_ORIGINS ?? "";
  for (const part of extra.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      out.add(new URL(trimmed).origin);
    } catch {
      /* ignore */
    }
  }
  return [...out];
}

function isLocalhostHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1";
}

/**
 * Validate redirect/callback URLs against an explicit list of allowed origins.
 * Preserves Stripe `{CHECKOUT_SESSION_ID}` placeholders in query params.
 */
export function validateSameOriginUrl(
  raw: string,
  allowedOrigins: string[],
  options?: { exactPathname?: string },
): { ok: true; url: string } | { ok: false; error: string } {
  const input = raw.trim();
  if (!input) return { ok: false, error: "URL is required" };
  if (/^\s*\/\//.test(input)) {
    return { ok: false, error: "Protocol-relative URLs are not allowed" };
  }

  // Temporarily replace Stripe placeholder token so URL parsing doesn't percent-encode braces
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

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function stripCrlf(input: string): string {
  return input.replace(/[\r\n]+/g, " ").trim();
}

/**
 * Validate and normalize an FQDN for Resend email domain provisioning.
 */
export function normalizeEmailDomain(
  raw: string,
): { ok: true; domain: string } | { ok: false; error: string } {
  const domain = raw.trim().toLowerCase().replace(/\.$/, "");
  if (!domain || domain.length > 253) {
    return { ok: false, error: "Enter a valid sending domain (e.g. mail.youragency.com)" };
  }
  if (/[:/\s@]/.test(domain)) {
    return { ok: false, error: "Domain must not include protocol, path, spaces, or @" };
  }
  const labels = domain.split(".");
  if (labels.length < 2) {
    return { ok: false, error: "Domain must include a top-level domain (e.g. mail.youragency.com)" };
  }
  for (const label of labels) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
      return { ok: false, error: "Invalid domain label format" };
    }
  }
  const tld = labels[labels.length - 1]!;
  if (!/^[a-z]{2,63}$/.test(tld)) {
    return { ok: false, error: "Invalid top-level domain" };
  }
  if (domain === "hustlelaunch.com" || domain.endsWith(".hustlelaunch.com")) {
    return { ok: false, error: "Platform sending domains are reserved and cannot be provisioned by tenants" };
  }
  return { ok: true, domain };
}

/**
 * Validate configured Resend `From` header (supports `Name <addr@domain>` or `addr@domain`).
 * Rejects control characters, sandbox `@resend.dev`, multi-address spoofing, and malformed
 * addresses so live email sends fail closed with normalized output.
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
      return { ok: false, error: "RESEND_FROM display name is missing or contains invalid characters" };
    }
  }

  if (!isValidEmail(email)) {
    return { ok: false, error: "RESEND_FROM must contain a valid sender email address" };
  }
  const lowerEmail = email.toLowerCase();
  if (lowerEmail.endsWith("@resend.dev")) {
    return { ok: false, error: "RESEND_FROM cannot use Resend's sandbox resend.dev domain in live sends" };
  }

  return {
    ok: true,
    from: displayName ? `${displayName} <${email}>` : email,
  };
}

export const QA_AGENCY_NAME_PREFIX = "[QA] ";

/**
 * Strict synthetic Stripe ID allowlist for QA cleanup guards.
 * Missing/empty `""` is allowed; whitespace-only or bare prefix (`sub_qa_`) is rejected.
 */
export function isSyntheticStripeId(
  id: string | undefined | null,
  kind: "sub" | "cus",
): boolean {
  if (id === undefined || id === null || id === "") return true;
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  if (!trimmed) return false;
  const pattern = kind === "sub" ? /^sub_(?:mock|qa)_[A-Za-z0-9_-]+$/ : /^cus_(?:mock|qa)_[A-Za-z0-9_-]+$/;
  return pattern.test(trimmed);
}

/**
 * Pure safety guard validator for `agencies.purgeQaAgencyInternal`.
 * Refuses any purge unless prefix, Clerk org ID, subscriptions, and live email domains are all strictly synthetic.
 */
export function validateQaAgencyPurgeGuard(opts: {
  expectedClerkOrgId: string;
  expectedNamePrefix: string;
  agency: { clerkOrgId: string; name: string };
  subscriptions: ReadonlyArray<{
    stripeSubscriptionId?: string | null;
    stripeCustomerId?: string | null;
  }>;
  emailDomains?: ReadonlyArray<{ resendDomainId?: string | null }>;
}): { ok: true } | { ok: false; error: string } {
  const expectedOrgId = opts.expectedClerkOrgId.trim();
  if (!expectedOrgId) {
    return { ok: false, error: "expectedClerkOrgId must be non-empty" };
  }
  if (!opts.expectedNamePrefix.startsWith(QA_AGENCY_NAME_PREFIX)) {
    return { ok: false, error: `expectedNamePrefix must start with "${QA_AGENCY_NAME_PREFIX}"` };
  }
  if (opts.agency.clerkOrgId !== expectedOrgId) {
    return { ok: false, error: "clerkOrgId mismatch — refusing to purge agency" };
  }
  if (!opts.agency.name.startsWith(opts.expectedNamePrefix)) {
    return { ok: false, error: "Agency name does not match QA prefix — refusing to purge" };
  }
  for (const sub of opts.subscriptions) {
    if (
      !isSyntheticStripeId(sub.stripeSubscriptionId, "sub") ||
      !isSyntheticStripeId(sub.stripeCustomerId, "cus")
    ) {
      return {
        ok: false,
        error: "Refusing to purge agency with a real Stripe customer or subscription ID",
      };
    }
  }
  for (const dom of opts.emailDomains ?? []) {
    const resendId = dom.resendDomainId?.trim();
    if (resendId && !resendId.startsWith("mock_")) {
      return {
        ok: false,
        error: "Refusing to purge agency with a live Resend sending domain ID",
      };
    }
  }
  return { ok: true };
}

export function isValidEmail(raw: string): boolean {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254) return false;
  if (/[\s,<>;"'\r\n]/.test(email)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/**
 * Strictly fail-closed Bearer token check (no dev open bypass).
 */
export function verifySecretToken(
  authHeader: string | null,
  expectedSecret: string | undefined,
): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const secret = expectedSecret?.trim();
  if (!secret) {
    return { ok: false, status: 503, error: "service_secret_unconfigured" };
  }
  const header = authHeader ?? "";
  if (!header.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "unauthorized" };
  }
  const token = header.slice(7).trim();
  if (!token || !timingSafeEqual(token, secret)) {
    return { ok: false, status: 401, error: "unauthorized" };
  }
  return { ok: true };
}

/**
 * Extract and validate required agencyId from header/body (rejects missing or conflicting values).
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

/**
 * Cryptographically strong 256-bit Agent refresh token (ADR-0016).
 */
export function generateAgentRefreshToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `mc_agent_${hex}`;
}

/**
 * Lowercase hex SHA-256 digest via Web Crypto.
 */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
