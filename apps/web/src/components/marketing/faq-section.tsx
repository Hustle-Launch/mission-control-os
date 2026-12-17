import { ChevronDown } from "lucide-react";
import type { FaqItem } from "@/lib/marketing-content";

/**
 * Accessible, SSR-rendered FAQ section using native `<details>`/`<summary>` so every
 * answer is always present in SSR HTML (matching `FAQPage` JSON-LD 1:1) and supports
 * browser Find-in-Page auto-expansion without JavaScript.
 */
export function FaqSection({
  id = "faq",
  eyebrow = "FAQ",
  heading,
  subheading,
  items,
  defaultOpenFirst = true,
  className = "",
}: {
  id?: string;
  eyebrow?: string;
  heading: string;
  subheading?: string;
  items: ReadonlyArray<FaqItem>;
  defaultOpenFirst?: boolean;
  className?: string;
}) {
  const headingId = `${id}-heading`;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={`scroll-mt-28 lg:scroll-mt-20 px-4 py-12 sm:px-6 sm:py-16 lg:px-8 ${className}`}
    >
      <div className="mx-auto max-w-[820px]">
        <div className="text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            {eyebrow}
          </p>
          <h2
            id={headingId}
            className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            {heading}
          </h2>
          {subheading ? (
            <p className="mx-auto mt-3 max-w-[600px] text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
              {subheading}
            </p>
          ) : null}
        </div>

        <div className="mt-8 divide-y divide-black/[0.08] overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:divide-white/10 dark:border-white/10 dark:bg-zinc-900">
          {items.map((item, idx) => (
            <details
              key={item.question}
              open={defaultOpenFirst && idx === 0 ? true : undefined}
              className="group"
            >
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left text-[15px] font-semibold leading-snug text-zinc-900 transition hover:bg-black/[0.02] [&::-webkit-details-marker]:hidden dark:text-zinc-100 dark:hover:bg-white/[0.03]">
                <span>{item.question}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-200 group-open:rotate-180 dark:text-zinc-400"
                />
              </summary>
              <div className="px-5 pb-5 pt-0.5 text-[14px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                <p>{item.answer}</p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
