import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useConvexAuth, useQuery } from "convex/react";
import { useMcAuth } from "@/lib/clerk-auth";
import { api } from "../../../convex/_generated/api";
import { cn } from "cnfast";

/**
 * Command palette (⌘K / Ctrl+K).
 * Outer host mounts zero queries until opened so public pages pay zero overhead.
 */

const COMMANDS = [
  { id: "cockpit", label: "Go to Cockpit", to: "/app", keys: "g c" },
  { id: "clients", label: "Go to Clients", to: "/app/clients", keys: "g l" },
  { id: "crm", label: "Go to CRM", to: "/app/crm", keys: "g r" },
  { id: "pipeline", label: "Go to Pipeline", to: "/app/pipeline", keys: "g i" },
  { id: "tasks", label: "Go to Tasks", to: "/app/tasks", keys: "g t" },
  { id: "audit", label: "Go to Audit", to: "/app/audit", keys: "g a" },
  { id: "jobs", label: "Go to Agent jobs", to: "/app/jobs", keys: "g j" },
  { id: "reports", label: "Go to Reports", to: "/app/reports", keys: "g d" },
  { id: "social", label: "Go to Social", to: "/app/social", keys: "g s" },
  { id: "email", label: "Go to Email & Domains", to: "/app/email", keys: "g e" },
  { id: "auto", label: "Go to Automations", to: "/app/automations", keys: "g u" },
  { id: "activity", label: "Go to Activity", to: "/app/activity", keys: "g v" },
  { id: "portal", label: "Go to Portal setup", to: "/app/portal", keys: "g p" },
  { id: "onboarding", label: "Agency Onboarding", to: "/onboarding", keys: "g o" },
  { id: "client-portal", label: "Open Client Portal", to: "/portal", keys: "g x" },
  { id: "settings", label: "Billing & Settings", to: "/app/settings", keys: "g ," },
  { id: "connections", label: "Connected Accounts", to: "/app/connections", keys: "g n" },
] as const;

type PaletteItem = {
  id: string;
  label: string;
  to: string;
  keys?: string;
  kind?: string;
};

export function CommandPaletteHost() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onGlobalKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  if (!open) return null;
  return <CommandPaletteDialog onClose={() => setOpen(false)} />;
}

function CommandPaletteDialog({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [idx, setIdx] = useState(0);
  const navigate = useNavigate();
  const { orgId, isLoaded } = useMcAuth();
  const { isAuthenticated } = useConvexAuth();

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Save & restore focus across modal open/close
  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => {
      previousFocusRef.current?.focus?.();
    };
  }, []);

  // Debounce backend search by 250ms
  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setDebouncedQ("");
      return;
    }
    const timer = window.setTimeout(() => setDebouncedQ(trimmed), 250);
    return () => window.clearTimeout(timer);
  }, [q]);

  const search = useQuery(
    api.search.agencySearch,
    isLoaded && isAuthenticated && orgId && debouncedQ.length >= 2 ? { q: debouncedQ } : "skip",
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const cmds: PaletteItem[] = !needle
      ? [...COMMANDS]
      : COMMANDS.filter(
          (c) =>
            c.label.toLowerCase().includes(needle) ||
            c.keys.includes(needle) ||
            c.id.includes(needle),
        );
    const hits: PaletteItem[] = [];
    for (const c of search?.clients ?? []) {
      hits.push({
        id: `client-${c.id}`,
        label: `Client: ${c.name}`,
        to: "/app/clients",
        kind: "client",
      });
    }
    for (const t of search?.tasks ?? []) {
      hits.push({
        id: `task-${t.id}`,
        label: `Task: ${t.title}`,
        to: "/app/tasks",
        kind: "task",
      });
    }
    for (const c of search?.contacts ?? []) {
      hits.push({
        id: `contact-${c.id}`,
        label: `Contact: ${c.name}`,
        to: "/app/crm",
        kind: "contact",
      });
    }
    for (const o of search?.opportunities ?? []) {
      hits.push({
        id: `opp-${o.id}`,
        label: `Deal: ${o.name} (${o.stage})`,
        to: "/app/pipeline",
        kind: "opportunity",
      });
    }
    return [...hits, ...cmds];
  }, [q, search]);

  const clampedIdx = filtered.length === 0 ? -1 : Math.min(idx, filtered.length - 1);

  useEffect(() => {
    setIdx(0);
  }, [q]);

  useEffect(() => {
    if (clampedIdx < 0) return;
    const option = document.getElementById(`mc-palette-option-${clampedIdx}`);
    option?.scrollIntoView({ block: "nearest" });
  }, [clampedIdx]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab") {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'input, button:not([tabindex="-1"]), [href], [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (!container.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setIdx((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIdx((i) => Math.max(i - 1, 0));
      } else if (e.key === "j" && !e.metaKey && !e.ctrlKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          e.preventDefault();
          setIdx((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
        }
      } else if (e.key === "k" && !e.metaKey && !e.ctrlKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          e.preventDefault();
          setIdx((i) => Math.max(i - 1, 0));
        }
      } else if (e.key === "Enter" && clampedIdx >= 0 && filtered[clampedIdx]) {
        e.preventDefault();
        void navigate({ to: filtered[clampedIdx]!.to });
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filtered, clampedIdx, navigate, onClose]);

  const activeDescendant =
    clampedIdx >= 0 ? `mc-palette-option-${clampedIdx}` : undefined;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <button
        type="button"
        tabIndex={-1}
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        aria-label="Close command palette"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        className="relative w-full max-w-[32rem] mc-glass rounded-[var(--radius-lg)] shadow-2xl overflow-hidden border border-[var(--color-mocha-surface1)]"
      >
        <div className="px-3 py-2 border-b border-[var(--color-mocha-surface1)] flex items-center gap-2">
          <span className="text-xs text-[var(--color-brand-sky)]" aria-hidden="true">
            ⌘K
          </span>
          <input
            ref={inputRef}
            role="combobox"
            aria-label="Search commands and workspace"
            aria-expanded={filtered.length > 0}
            aria-controls="mc-palette-listbox"
            aria-activedescendant={activeDescendant}
            aria-autocomplete="list"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search commands, clients, tasks… (↑↓ · Enter · Esc)"
            className="flex-1 bg-transparent text-sm py-2 text-[var(--color-mocha-text)]"
          />
        </div>
        <div
          role="status"
          aria-live="polite"
          className={
            filtered.length === 0
              ? "px-4 py-3 text-sm text-[var(--color-mocha-subtext0)]"
              : "sr-only"
          }
        >
          {filtered.length === 0 ? "No matches" : `${filtered.length} commands available`}
        </div>
        <ul
          id="mc-palette-listbox"
          role="listbox"
          aria-label="Command results"
          className={filtered.length === 0 ? "hidden" : "max-h-72 overflow-y-auto py-1"}
        >
          {filtered.map((c, i) => (
            <li
              key={c.id}
              id={`mc-palette-option-${i}`}
              role="option"
              aria-selected={i === clampedIdx}
              className={cn(
                "w-full cursor-pointer text-left px-4 py-2.5 text-sm flex justify-between gap-3",
                i === clampedIdx
                  ? "bg-[color-mix(in_oklab,var(--color-brand-sky)_16%,transparent)] text-[var(--color-brand-sky)]"
                  : "hover:bg-[var(--color-mocha-surface0)]",
              )}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setIdx(i)}
              onClick={() => {
                void navigate({ to: c.to });
                onClose();
              }}
            >
              <span>{c.label}</span>
              {c.keys ? (
                <kbd className="text-[10px] text-[var(--color-mocha-subtext0)] font-mono">
                  {c.keys}
                </kbd>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
