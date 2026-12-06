import { useId, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * One card of the page-detail screen — `kept Page Screen.dc.html`'s
 * `<section>`: surface, hairline, 16px radius, a display-face heading with an
 * optional status at its right (the design's "SAVING… / SAVED" slot).
 */
export function Section({
  title,
  note,
  status,
  tone = "default",
  className,
  children,
  testId,
}: {
  title: string;
  /** Under the heading, quieter. */
  note?: ReactNode;
  /** Right of the heading — the save state, a range toggle. */
  status?: ReactNode;
  /** `danger` is the Danger zone's tinted hairline. */
  tone?: "default" | "danger";
  className?: string;
  children: ReactNode;
  testId?: string;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      data-testid={testId}
      className={cn(
        "flex flex-col gap-3 rounded-[var(--r-lg)] border bg-surface p-5",
        tone === "danger" ? "border-[color-mix(in_srgb,var(--danger)_30%,var(--border))]" : "border-border",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2
            id={headingId}
            className="font-display text-xl leading-[1.2] font-semibold tracking-[-0.02em] text-text"
          >
            {title}
          </h2>
          {note ? <p className="text-sm text-pretty text-text-secondary">{note}</p> : null}
        </div>
        {status}
      </div>
      {children}
    </section>
  );
}
