"use client";

/**
 * The getting-started card on the Pages home (E10 §5.3), from `kept Getting
 * Started.dc.html` (`kept Creator Loop.dc.html` artboards 23–25). Three steps,
 * each ticked from live data the server already read: keep a page, claim a
 * handle, and share the referral link (ticked once one sign-up has come
 * through it — a share itself cannot be seen).
 *
 * The first step not done is open, with its own button; the others wait as
 * rows that link to where they are done. Steps can be done in any order, so a
 * later step may be ticked while an earlier one is open.
 *
 * Finishing all three shows the one-time "kept is yours" line once, then
 * never again; × hides the card with Undo. Both are per viewer and per
 * browser: `localStorage`, read after mount and wrapped in try/catch, so the
 * card always renders without it (a private window simply shows it again).
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Check, ChevronRight, X } from "lucide-react";

import { COPY_FAILED } from "@/lib/sites/display";
import { cn } from "@/lib/utils";

const DISMISSED_KEY = "kept.getting-started.dismissed";
const FINISHED_KEY = "kept.getting-started.finished";
const COPIED_MS = 1600;

export interface GettingStartedSteps {
  /** How many pages the account keeps. */
  kept: number;
  /** The claimed handle, or null. */
  handle: string | null;
  /** Verified sign-ups through the referral link. */
  signUps: number;
  /** The account's referral link, for the step's Copy button. */
  referralLink: string;
}

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    if (on) window.localStorage.setItem(key, "1");
    else window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: the choice lasts until the next page load.
  }
}

type View = "card" | "hidden" | "undo" | "finished";

const HEADINGS = ["Make kept yours", "Nice — two to go", "One step left"] as const;

export function GettingStartedCard({ steps }: { steps: GettingStartedSteps }) {
  const rows = [
    {
      id: "kept",
      done: steps.kept > 0,
      label: "Keep a page",
      note: "Keep a draft and its link works for good.",
      cta: "Pick a draft",
      href: "/dashboard?tab=drafts",
      doneNote: `KEPT ${steps.kept}`,
    },
    {
      id: "handle",
      done: steps.handle !== null,
      label: "Claim your handle",
      note: "One name on every page you keep — and your referral code.",
      cta: "Claim handle",
      href: "/settings?section=profile",
      doneNote: steps.handle ? `@${steps.handle.toUpperCase()}` : "",
    },
    {
      id: "referral",
      done: steps.signUps > 0,
      label: "Share your referral link",
      note: "It rides in the badge on every kept page. Share it anywhere else too.",
      cta: "Copy link",
      href: "/referrals",
      doneNote: `${steps.signUps} SIGNED UP`,
    },
  ] as const;
  const doneCount = rows.filter((row) => row.done).length;
  const allDone = doneCount === rows.length;
  const current = rows.findIndex((row) => !row.done);

  // Server render: the card when there is work left, nothing once all is done.
  const [view, setView] = useState<View>(allDone ? "hidden" : "card");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (allDone) {
      if (!readFlag(FINISHED_KEY)) {
        writeFlag(FINISHED_KEY, true);
        setView("finished");
      } else {
        setView("hidden");
      }
    } else if (readFlag(DISMISSED_KEY)) {
      setView("hidden");
    }
  }, [allDone]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(steps.referralLink);
    } catch {
      toast.error(COPY_FAILED);
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  }

  const enter = "animate-in fade-in slide-in-from-bottom-1.5 duration-200 motion-reduce:animate-none";

  if (view === "hidden") return null;

  if (view === "finished") {
    return (
      <section
        role="status"
        data-testid="getting-started-finished"
        className={cn(
          "flex max-w-[640px] items-center gap-3.5 rounded-[var(--r-lg)] border border-border bg-surface px-5 py-4",
          enter,
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-live text-white"
        >
          <Check className="size-4" strokeWidth={2.25} />
        </span>
        <span className="flex flex-1 flex-col leading-[1.35]">
          <span className="text-[15px] font-medium text-text">kept is yours.</span>
          <span className="text-sm text-text-secondary">All three done. This card won’t come back.</span>
        </span>
      </section>
    );
  }

  if (view === "undo") {
    return (
      <div
        role="status"
        data-testid="getting-started-hidden"
        className={cn(
          "flex max-w-[640px] items-center gap-3 rounded-[var(--r-md)] bg-text px-4 py-3 text-sm text-bg",
          enter,
        )}
      >
        <span className="flex-1">Hidden. The steps stay in Settings → Profile and Referrals.</span>
        <button
          type="button"
          onClick={() => {
            writeFlag(DISMISSED_KEY, false);
            setView("card");
          }}
          className="h-8 rounded-[var(--r-sm)] px-2.5 font-mono text-xs font-medium tracking-[0.08em] underline underline-offset-[3px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          UNDO
        </button>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="getting-started-heading"
      data-testid="getting-started"
      className="flex max-w-[640px] flex-col gap-4 rounded-[var(--r-lg)] border border-border bg-surface p-5 shadow-[var(--shadow-sm)]"
    >
      <div className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-mono text-xs font-medium uppercase tracking-[0.08em] text-text-secondary">
            Getting started · {doneCount} of 3
          </span>
          <h2
            id="getting-started-heading"
            className="font-display text-xl font-semibold leading-[1.2] tracking-[-0.02em] text-text"
          >
            {HEADINGS[doneCount]}
          </h2>
        </div>
        <button
          type="button"
          aria-label="Hide getting started"
          onClick={() => {
            writeFlag(DISMISSED_KEY, true);
            setView("undo");
          }}
          className="flex size-9 shrink-0 items-center justify-center rounded-[var(--r-sm)] text-text-secondary outline-none hover:bg-sunken hover:text-text focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X aria-hidden="true" className="size-4" strokeWidth={1.5} />
        </button>
      </div>

      <div aria-hidden="true" className="grid grid-cols-3 gap-1">
        {rows.map((row, index) => (
          <span
            key={row.id}
            className={cn(
              "h-1 rounded-[2px] transition-colors duration-200",
              row.done ? "bg-text" : index === current ? "bg-accent" : "bg-sunken",
            )}
          />
        ))}
      </div>

      <ol className="flex flex-col">
        {rows.map((row, index) => (
          <li
            key={row.id}
            data-testid={`getting-started-${row.id}`}
            data-done={row.done}
            className={cn("flex flex-col", index > 0 && "border-t border-sunken")}
          >
            {row.done ? (
              <div className="flex min-h-12 items-center gap-3 px-3.5">
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full bg-text text-bg"
                >
                  <Check className="size-[13px]" strokeWidth={2.25} />
                </span>
                <span className="min-w-0 flex-1 text-[15px] text-text-secondary">
                  {row.label}
                  <span className="sr-only"> — done</span>
                </span>
                <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-text-secondary">
                  {row.doneNote}
                </span>
              </div>
            ) : index === current ? (
              <div
                className={cn(
                  "my-2 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[var(--r-md)] bg-accent-soft p-3.5",
                  enter,
                )}
              >
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-accent bg-surface font-mono text-[11px] font-medium text-accent-hover"
                >
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-[1_1_220px] flex-col leading-[1.35]">
                  <span className="text-[15px] font-medium text-text">
                    {row.label}
                    <span className="sr-only"> — next step</span>
                  </span>
                  <span className="text-pretty text-sm text-text">{row.note}</span>
                </span>
                {row.id === "referral" ? (
                  <button
                    type="button"
                    data-testid="getting-started-copy"
                    onClick={() => void copyLink()}
                    className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-[var(--r-md)] bg-accent px-4 text-sm font-medium text-white outline-none hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                  >
                    <span aria-live="polite">{copied ? "Copied" : row.cta}</span>
                    <ArrowRight aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                  </button>
                ) : (
                  <Link
                    href={row.href}
                    className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-[var(--r-md)] bg-accent px-4 text-sm font-medium text-white outline-none hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                  >
                    {row.cta}
                    <ArrowRight aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                  </Link>
                )}
              </div>
            ) : (
              <Link
                href={row.href}
                className="flex min-h-12 items-center gap-3 rounded-[var(--r-md)] px-3.5 text-text outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-border font-mono text-[11px] font-medium text-text-secondary"
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 text-[15px]">{row.label}</span>
                <ChevronRight aria-hidden="true" className="size-4 text-text-secondary" strokeWidth={1.5} />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
