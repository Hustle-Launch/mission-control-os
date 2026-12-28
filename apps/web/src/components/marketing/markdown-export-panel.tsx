import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, FileText } from "lucide-react";

type ExportCopyState = "idle" | "copied" | "manual";

/**
 * Pure-client zero-CLS partner-ready Markdown export panel shared across all 6 interactive
 * workflow preview widgets and `/for-agencies#onboarding-timeline`.
 *
 * - Zero outbound network calls, zero storage writes, zero PII.
 * - Explicit pixel typography throughout (safe under 21px–28px `:root` font scaling).
 * - All status badges & button labels stay permanently mounted inside CSS Grid overlap stacks
 *   so 2200ms timer resets produce mathematical 0.0px CLS (`hadRecentInput: false`).
 * - Graceful clipboard-denied `<textarea readOnly>` fallback with deterministic post-commit
 *   focus/select and an isolated `aria-live="polite"` status region.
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
  className?: string;
}) {
  const baseId = useId();
  const markdownPanelId = `${baseId}-markdown-panel`;
  const [copyState, setCopyState] = useState<ExportCopyState>("idle");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [manualFocusTick, setManualFocusTick] = useState<number>(0);
  const [exportAnnouncement, setExportAnnouncement] = useState<string>("");

  const mountedRef = useRef<boolean>(true);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingManualFocusRef = useRef<boolean>(false);
  const markdownTextareaRef = useRef<HTMLTextAreaElement | null>(null);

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
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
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

  // Reset stale copy feedback whenever active preview state or selected tier changes
  useEffect(() => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    cancelPendingRaf();
    setCopyState("idle");
    setExportAnnouncement("");
  }, [markdown]);

  async function handleCopyMarkdown() {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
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
      setCopyState("copied");
      schedulePoliteAnnouncement(copiedAnnouncement);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) {
          setCopyState("idle");
          setExportAnnouncement("");
        }
      }, 2200);
    } else {
      pendingManualFocusRef.current = true;
      setCopyState("manual");
      setPreviewOpen(true);
      setManualFocusTick((n) => n + 1);
      schedulePoliteAnnouncement(manualAnnouncement);
    }
  }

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
            aria-hidden={copyState !== "idle" ? "true" : undefined}
            className={`col-start-1 row-start-1 text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400 ${
              copyState === "idle" ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            Markdown for Slack or Notion
          </span>
          <span
            aria-hidden={copyState !== "copied" ? "true" : undefined}
            className={`col-start-1 row-start-1 text-[11px] font-semibold leading-[16px] text-emerald-700 dark:text-emerald-400 ${
              copyState === "copied" ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            Copied Markdown to clipboard
          </span>
          <span
            aria-hidden={copyState !== "manual" ? "true" : undefined}
            className={`col-start-1 row-start-1 text-[11px] font-medium leading-[16px] text-zinc-700 dark:text-zinc-300 ${
              copyState === "manual" ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            Select &amp; copy below
          </span>
        </div>
      </div>

      <div className="mt-[8px] grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-2">
        <button
          type="button"
          aria-label={copyState === "copied" ? copiedAriaLabel : copyAriaLabel}
          onClick={() => void handleCopyMarkdown()}
          className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-black/15 bg-[#FCFCF9] px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
        >
          <span className="grid grid-cols-1 place-items-center">
            <span
              aria-hidden={copyState === "copied" ? "true" : undefined}
              className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                copyState === "copied" ? "invisible pointer-events-none select-none" : "visible"
              }`}
            >
              <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>{copyButtonLabel}</span>
            </span>
            <span
              aria-hidden={copyState !== "copied" ? "true" : undefined}
              className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
                copyState === "copied" ? "visible" : "invisible pointer-events-none select-none"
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
          className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-black/15 bg-white px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
        >
          <span className="grid grid-cols-1 place-items-center">
            <span
              aria-hidden={previewOpen ? "true" : undefined}
              className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                previewOpen ? "invisible pointer-events-none select-none" : "visible"
              }`}
            >
              <FileText className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Preview Markdown</span>
            </span>
            <span
              aria-hidden={!previewOpen ? "true" : undefined}
              className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                previewOpen ? "visible" : "invisible pointer-events-none select-none"
              }`}
            >
              <FileText className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Hide Markdown</span>
            </span>
          </span>
        </button>
      </div>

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
          className="block w-full min-w-0 resize-y rounded-xl border border-black/15 bg-[#FCFCF9] p-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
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
