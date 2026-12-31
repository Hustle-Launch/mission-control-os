import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Copy, FileText, Link2, X } from "lucide-react";

type ExportCopyState = "idle" | "copied" | "manual";
type ExportStatusHeader =
  | "idle"
  | "copied_link"
  | "copied_markdown"
  | "manual_link"
  | "manual_markdown";

const SHARE_URL_ORIGIN = "https://mc.hustlelaunch.com" as const;
const SHARE_URL_PREFIX = "https://mc.hustlelaunch.com/" as const;
const SHARE_URL_FORBIDDEN_CHARS_RE =
  /[\s\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;

function sanitizeCanonicalShareUrl(raw: unknown): string | null {
  if (
    typeof raw !== "string" ||
    raw.length === 0 ||
    !raw.startsWith(SHARE_URL_PREFIX) ||
    SHARE_URL_FORBIDDEN_CHARS_RE.test(raw)
  ) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (
      parsed.origin !== SHARE_URL_ORIGIN ||
      parsed.username.length > 0 ||
      parsed.password.length > 0
    ) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

export type MarkdownExportShareLinkConfig = {
  readonly url: string;
  readonly buttonLabel: string;
  readonly copiedButtonLabel: string;
  readonly copyAriaLabel: string;
  readonly copiedAriaLabel: string;
  readonly copiedHeaderText: string;
  readonly inputAriaLabel: string;
  readonly copiedAnnouncement: string;
  readonly manualAnnouncement: string;
  readonly helperText: string;
  readonly manualHelpText: string;
  readonly layout?: "wide" | "compact";
};

/**
 * Pure-client zero-CLS partner-ready Markdown export panel (with optional Tier-3 canonical
 * share-link control) shared across workflow previews, `/for-agencies#onboarding-timeline`,
 * and `/compare/*#compare-brief`.
 *
 * - Zero outbound network calls, zero storage writes, zero PII.
 * - Explicit pixel typography throughout (safe under 21px–28px `:root` font scaling).
 * - All status badges & button labels stay permanently mounted inside CSS Grid overlap stacks
 *   so 2200ms timer resets produce mathematical 0.0px CLS (`hadRecentInput: false`).
 * - Optional `shareLink` validates strictly against `https://mc.hustlelaunch.com/` fail-closed
 *   (falling back cleanly to the 2-button Markdown layout if absent or malformed), isolates link
 *   and Markdown copy timers, renders a WCAG 2.4.11 Tier-3 `<input readOnly>` fallback with
 *   container-level `Escape` & `"Hide link"` focus restore and window-blur-safe `onBlur`, and
 *   uses an isolated rAF-scheduled `aria-live="polite"` status region.
 */
export function MarkdownExportPanel({
  markdown,
  copyButtonLabel,
  copiedButtonLabel,
  copyAriaLabel,
  copiedAriaLabel,
  textareaAriaLabel,
  copiedAnnouncement,
  manualAnnouncement,
  heading = "Share internally with partners",
  footnote = "Pure-client Markdown export grounded in verified product capabilities and live PLANS tiers — zero network requests, zero PII.",
  shareLink = null,
  className = "",
}: {
  markdown: string;
  copyButtonLabel: string;
  copiedButtonLabel: string;
  copyAriaLabel: string;
  copiedAriaLabel: string;
  textareaAriaLabel: string;
  copiedAnnouncement: string;
  manualAnnouncement: string;
  heading?: string;
  footnote?: string;
  shareLink?: MarkdownExportShareLinkConfig | null;
  className?: string;
}) {
  const baseId = useId();
  const shareLinkPanelId = `${baseId}-share-link-panel`;
  const markdownPanelId = `${baseId}-markdown-panel`;

  const validShareUrl = useMemo(
    () => (shareLink ? sanitizeCanonicalShareUrl(shareLink.url) : null),
    [shareLink],
  );
  const activeShareLink = shareLink && validShareUrl ? shareLink : null;
  const shareLayout = activeShareLink?.layout ?? "wide";

  const [markdownCopyState, setMarkdownCopyState] = useState<ExportCopyState>("idle");
  const [linkCopyState, setLinkCopyState] = useState<ExportCopyState>("idle");
  const [statusHeader, setStatusHeader] = useState<ExportStatusHeader>("idle");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [linkFallbackOpen, setLinkFallbackOpen] = useState<boolean>(false);
  const [manualFocusTick, setManualFocusTick] = useState<number>(0);
  const [linkManualFocusTick, setLinkManualFocusTick] = useState<number>(0);
  const [exportAnnouncement, setExportAnnouncement] = useState<string>("");

  const mountedRef = useRef<boolean>(true);
  const markdownCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const linkCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingManualFocusRef = useRef<boolean>(false);
  const linkPendingFocusRef = useRef<boolean>(false);
  const markdownTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const linkFallbackContainerRef = useRef<HTMLDivElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);

  function cancelPendingRaf() {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }

  function schedulePoliteAnnouncement(message: string) {
    cancelPendingRaf();
    setExportAnnouncement("");
    if (typeof requestAnimationFrame === "function") {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (mountedRef.current) {
          setExportAnnouncement(message);
        }
      });
    } else if (mountedRef.current) {
      setExportAnnouncement(message);
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingManualFocusRef.current = false;
      linkPendingFocusRef.current = false;
      if (markdownCopyTimerRef.current) {
        clearTimeout(markdownCopyTimerRef.current);
        markdownCopyTimerRef.current = null;
      }
      if (linkCopyTimerRef.current) {
        clearTimeout(linkCopyTimerRef.current);
        linkCopyTimerRef.current = null;
      }
      cancelPendingRaf();
    };
  }, []);

  // Deterministic one-shot post-commit focus & selection after clipboard-denied fallback reveals textarea
  useEffect(() => {
    if (manualFocusTick > 0 && pendingManualFocusRef.current && previewOpen) {
      pendingManualFocusRef.current = false;
      markdownTextareaRef.current?.focus();
      markdownTextareaRef.current?.select();
    }
  }, [manualFocusTick, previewOpen]);

  // Deterministic one-shot post-commit focus & selection after clipboard-denied fallback reveals share URL input
  useEffect(() => {
    if (linkManualFocusTick > 0 && linkPendingFocusRef.current && linkFallbackOpen) {
      linkPendingFocusRef.current = false;
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
    }
  }, [linkManualFocusTick, linkFallbackOpen]);

  // Reset stale copy feedback & close manual link fallback whenever active preview state, tier, or share URL changes
  useEffect(() => {
    pendingManualFocusRef.current = false;
    linkPendingFocusRef.current = false;
    if (markdownCopyTimerRef.current) {
      clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
    if (linkCopyTimerRef.current) {
      clearTimeout(linkCopyTimerRef.current);
      linkCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    setMarkdownCopyState("idle");
    setLinkCopyState("idle");
    setLinkFallbackOpen(false);
    setStatusHeader("idle");
    setExportAnnouncement("");
  }, [markdown, validShareUrl]);

  function dismissLinkFallback(restoreFocus: boolean) {
    linkPendingFocusRef.current = false;
    setLinkFallbackOpen(false);
    setLinkCopyState("idle");
    setStatusHeader((curr) => (curr === "manual_link" ? "idle" : curr));
    if (restoreFocus) {
      copyLinkButtonRef.current?.focus();
    }
  }

  async function handleCopyShareLink() {
    if (!activeShareLink || !validShareUrl) return;
    if (linkCopyTimerRef.current) {
      clearTimeout(linkCopyTimerRef.current);
      linkCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(validShareUrl);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;

    if (ok) {
      setLinkCopyState("copied");
      setLinkFallbackOpen(false);
      setStatusHeader("copied_link");
      schedulePoliteAnnouncement(activeShareLink.copiedAnnouncement);
      linkCopyTimerRef.current = setTimeout(() => {
        linkCopyTimerRef.current = null;
        if (mountedRef.current) {
          setLinkCopyState("idle");
          setStatusHeader((curr) => (curr === "copied_link" ? "idle" : curr));
          setExportAnnouncement("");
        }
      }, 2200);
    } else {
      linkPendingFocusRef.current = true;
      setLinkCopyState("manual");
      setLinkFallbackOpen(true);
      setStatusHeader("manual_link");
      setLinkManualFocusTick((n) => n + 1);
      schedulePoliteAnnouncement(activeShareLink.manualAnnouncement);
    }
  }

  async function handleCopyMarkdown() {
    if (markdownCopyTimerRef.current) {
      clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(markdown);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;

    if (ok) {
      setMarkdownCopyState("copied");
      setStatusHeader("copied_markdown");
      schedulePoliteAnnouncement(copiedAnnouncement);
      markdownCopyTimerRef.current = setTimeout(() => {
        markdownCopyTimerRef.current = null;
        if (mountedRef.current) {
          setMarkdownCopyState("idle");
          setStatusHeader((curr) => (curr === "copied_markdown" ? "idle" : curr));
          setExportAnnouncement("");
        }
      }, 2200);
    } else {
      pendingManualFocusRef.current = true;
      setMarkdownCopyState("manual");
      setPreviewOpen(true);
      setStatusHeader("manual_markdown");
      setManualFocusTick((n) => n + 1);
      schedulePoliteAnnouncement(manualAnnouncement);
    }
  }

  const buttonGridClass = activeShareLink
    ? shareLayout === "compact"
      ? "mt-[8px] grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-1"
      : "mt-[8px] grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-3"
    : "mt-[8px] grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-2";

  const copyLinkSpanClass =
    shareLayout === "compact" ? "sm:col-span-2 lg:col-span-1" : "";

  const fallbackRowClass =
    shareLayout === "compact"
      ? "flex min-w-0 flex-col gap-[6px] sm:flex-row sm:items-center lg:flex-col lg:items-stretch"
      : "flex min-w-0 flex-col gap-[6px] sm:flex-row sm:items-center";

  const hideLinkButtonWidthClass =
    shareLayout === "compact" ? "w-full sm:w-auto lg:w-full" : "w-full sm:w-auto";

  return (
    <div
      className={`min-w-0 rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900 ${className}`}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-[6px]">
        <p className="text-[12px] font-semibold leading-[16px] text-zinc-900 dark:text-zinc-100">
          {heading}
        </p>
        <div className="grid min-w-0 grid-cols-1 text-left sm:text-right">
          <span
            aria-hidden={statusHeader !== "idle" ? "true" : undefined}
            className={`col-start-1 row-start-1 text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400 ${
              statusHeader === "idle" ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            {activeShareLink ? "Link or Markdown for Slack" : "Markdown for Slack or Notion"}
          </span>
          {activeShareLink ? (
            <span
              aria-hidden={statusHeader !== "copied_link" ? "true" : undefined}
              className={`col-start-1 row-start-1 text-[11px] font-semibold leading-[16px] text-emerald-700 dark:text-emerald-400 ${
                statusHeader === "copied_link"
                  ? "visible"
                  : "invisible pointer-events-none select-none"
              }`}
            >
              {activeShareLink.copiedHeaderText}
            </span>
          ) : null}
          <span
            aria-hidden={statusHeader !== "copied_markdown" ? "true" : undefined}
            className={`col-start-1 row-start-1 text-[11px] font-semibold leading-[16px] text-emerald-700 dark:text-emerald-400 ${
              statusHeader === "copied_markdown"
                ? "visible"
                : "invisible pointer-events-none select-none"
            }`}
          >
            {activeShareLink ? "Copied Markdown summary" : "Copied Markdown to clipboard"}
          </span>
          {activeShareLink ? (
            <span
              aria-hidden={statusHeader !== "manual_link" ? "true" : undefined}
              className={`col-start-1 row-start-1 text-[11px] font-medium leading-[16px] text-zinc-700 dark:text-zinc-300 ${
                statusHeader === "manual_link"
                  ? "visible"
                  : "invisible pointer-events-none select-none"
              }`}
            >
              Select &amp; copy link below
            </span>
          ) : null}
          <span
            aria-hidden={statusHeader !== "manual_markdown" ? "true" : undefined}
            className={`col-start-1 row-start-1 text-[11px] font-medium leading-[16px] text-zinc-700 dark:text-zinc-300 ${
              statusHeader === "manual_markdown"
                ? "visible"
                : "invisible pointer-events-none select-none"
            }`}
          >
            Select &amp; copy below
          </span>
        </div>
      </div>

      <div className={buttonGridClass}>
        {activeShareLink ? (
          <button
            ref={copyLinkButtonRef}
            type="button"
            aria-expanded={linkFallbackOpen}
            aria-controls={shareLinkPanelId}
            aria-label={
              linkCopyState === "copied"
                ? activeShareLink.copiedAriaLabel
                : activeShareLink.copyAriaLabel
            }
            onClick={() => void handleCopyShareLink()}
            className={`scroll-mt-28 lg:scroll-mt-20 ${copyLinkSpanClass} inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-[#FCFCF9] px-[12px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400`}
          >
            <span className="grid min-w-0 grid-cols-1 place-items-center">
              <span
                aria-hidden={linkCopyState === "copied" ? "true" : undefined}
                className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                  linkCopyState === "copied"
                    ? "invisible pointer-events-none select-none"
                    : "visible"
                }`}
              >
                <Link2 className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                <span>{activeShareLink.buttonLabel}</span>
              </span>
              <span
                aria-hidden={linkCopyState !== "copied" ? "true" : undefined}
                className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
                  linkCopyState === "copied"
                    ? "visible"
                    : "invisible pointer-events-none select-none"
                }`}
              >
                <Check className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                <span>{activeShareLink.copiedButtonLabel}</span>
              </span>
            </span>
          </button>
        ) : null}

        <button
          type="button"
          aria-label={markdownCopyState === "copied" ? copiedAriaLabel : copyAriaLabel}
          onClick={() => void handleCopyMarkdown()}
          className={`scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border ${
            activeShareLink
              ? "border-zinc-500 dark:border-zinc-400"
              : "border-black/15 dark:border-white/15"
          } bg-[#FCFCF9] px-[12px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400`}
        >
          <span className="grid min-w-0 grid-cols-1 place-items-center">
            <span
              aria-hidden={markdownCopyState === "copied" ? "true" : undefined}
              className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                markdownCopyState === "copied"
                  ? "invisible pointer-events-none select-none"
                  : "visible"
              }`}
            >
              <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>{copyButtonLabel}</span>
            </span>
            <span
              aria-hidden={markdownCopyState !== "copied" ? "true" : undefined}
              className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
                markdownCopyState === "copied"
                  ? "visible"
                  : "invisible pointer-events-none select-none"
              }`}
            >
              <Check className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>{copiedButtonLabel}</span>
            </span>
          </span>
        </button>

        <button
          type="button"
          aria-expanded={previewOpen}
          aria-controls={markdownPanelId}
          onClick={() => setPreviewOpen((prev) => !prev)}
          className={`scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border ${
            activeShareLink
              ? "border-zinc-500 dark:border-zinc-400"
              : "border-black/15 dark:border-white/15"
          } bg-white px-[12px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-800 whitespace-normal transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400`}
        >
          <span className="grid min-w-0 grid-cols-1 place-items-center">
            <span
              aria-hidden={previewOpen ? "true" : undefined}
              className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                previewOpen ? "invisible pointer-events-none select-none" : "visible"
              }`}
            >
              <FileText className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Preview Markdown</span>
            </span>
            <span
              aria-hidden={!previewOpen ? "true" : undefined}
              className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                previewOpen ? "visible" : "invisible pointer-events-none select-none"
              }`}
            >
              <FileText className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Hide Markdown</span>
            </span>
          </span>
        </button>
      </div>

      {activeShareLink ? (
        <p className="mt-[8px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
          {activeShareLink.helperText}
        </p>
      ) : null}

      {/* Tier-3 clipboard-denied canonical share-URL fallback (rendered below entire button grid) */}
      {activeShareLink && validShareUrl ? (
        <div
          id={shareLinkPanelId}
          ref={linkFallbackContainerRef}
          hidden={!linkFallbackOpen}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              dismissLinkFallback(true);
            }
          }}
          onBlur={(e) => {
            if (
              !e.relatedTarget ||
              linkFallbackContainerRef.current?.contains(e.relatedTarget as Node)
            ) {
              return;
            }
            dismissLinkFallback(false);
          }}
          className={linkFallbackOpen ? "mt-[10px] min-w-0 space-y-[6px]" : "hidden"}
        >
          <div className={fallbackRowClass}>
            <input
              ref={linkInputRef}
              type="text"
              readOnly
              autoComplete="off"
              spellCheck={false}
              aria-label={activeShareLink.inputAriaLabel}
              value={validShareUrl}
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
              className="scroll-mt-28 lg:scroll-mt-20 block min-h-[44px] w-full min-w-0 flex-1 rounded-xl border border-zinc-500 bg-[#FCFCF9] px-[10px] py-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
            />
            <button
              type="button"
              onClick={() => dismissLinkFallback(true)}
              className={`scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] ${hideLinkButtonWidthClass} shrink-0 items-center justify-center gap-[4px] rounded-xl border border-zinc-500 bg-white px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400`}
            >
              <X className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Hide link</span>
            </button>
          </div>
          <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
            {activeShareLink.manualHelpText}
          </p>
        </div>
      ) : null}

      <div
        id={markdownPanelId}
        hidden={!previewOpen}
        className={previewOpen ? "mt-[10px] min-w-0" : "hidden"}
      >
        <textarea
          ref={markdownTextareaRef}
          readOnly
          rows={10}
          autoComplete="off"
          spellCheck={false}
          aria-label={textareaAriaLabel}
          value={markdown}
          onFocus={(e) => e.currentTarget.select()}
          className={`scroll-mt-28 lg:scroll-mt-20 block w-full min-w-0 resize-y rounded-xl border ${
            activeShareLink
              ? "border-zinc-500 dark:border-zinc-400"
              : "border-black/15 dark:border-white/15"
          } bg-[#FCFCF9] p-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:bg-zinc-950 dark:text-zinc-100 dark:focus-visible:outline-sky-400`}
        />
        <p className="mt-[6px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
          {footnote}
        </p>
      </div>

      {/* Isolated polite status region — never collides with parent widget tab/filter/tier announcements */}
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {exportAnnouncement}
      </p>
    </div>
  );
}
