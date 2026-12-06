"use client";

/**
 * Settings → Badge (E10 D3, PRD §4.7, §10.3): which badge the account's kept
 * pages wear. From `kept Badge Settings.dc.html` (`kept Creator Loop.dc.html`
 * artboards 26–28).
 *
 * Each option shows a small picture of the badge it gives — static markup in
 * the badge's own system font, not the hosted renderer. `standard` is
 * everyone's. `minimal` is Pro (`mayUseMinimalBadge`, Q19): a Pro account picks
 * it like `standard`; a free one sees it with a PRO tag, and tapping it says so
 * inline instead of failing. A pick saves at once — `PATCH /api/profile
 * { badgeStyle }` — and the server re-syncs every kept page through the
 * repurge job, so the panel says when it will show. A failed save keeps an
 * error line with Retry.
 *
 * The free line's "Apply for Founding" link follows the locked pattern
 * (`LockedRow`): it renders only when `NEXT_PUBLIC_LOCKED_CTA_URL` is set.
 */
import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";

import type { BadgeStyle } from "@kept/shared";

import { saveProfile } from "@/lib/sites/owner-client";
import { cn } from "@/lib/utils";

import { SettingsCard } from "./settings-card";

const STYLES: readonly { style: BadgeStyle; label: string; line: string }[] = [
  {
    style: "standard",
    label: "Standard",
    line: "The kept mark with your credit, always visible. Opens to Remix, How it was made and Report.",
  },
  {
    style: "minimal",
    label: "Minimal",
    line: "Just the kept mark. Opens to the same contents on tap.",
  },
];

/** The badge's own font stack: hosted pages may block web fonts (README §3). */
const BADGE_FONT = "font-[system-ui,-apple-system,'Segoe_UI',Roboto,sans-serif]";

/** A page with the badge in its corner — the picture on each option. */
function BadgePicture({ full }: { full: boolean }) {
  return (
    <span aria-hidden="true" className="relative block h-28 overflow-hidden border-b border-border bg-sunken">
      <span className="absolute left-4 top-4 h-2.5 w-[46%] rounded-[5px] bg-border" />
      <span className="absolute left-4 top-[34px] h-2 w-[62%] rounded-[4px] bg-border" />
      <span className="absolute left-4 top-[50px] h-2 w-[38%] rounded-[4px] bg-border" />
      <span
        className={cn(
          "absolute bottom-3 right-3 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface pl-2 pr-2.5 text-text shadow-[var(--shadow-md)]",
          BADGE_FONT,
          full ? "h-[26px]" : "h-6",
        )}
      >
        <span className="size-[7px] rounded-full bg-accent" />
        <span className="text-[13px] font-bold tracking-[-0.04em]">kept</span>
        {full ? (
          <>
            <span className="h-2.5 w-px bg-border" />
            <span className="text-[11.5px]">Made with Claude Opus 5.5</span>
          </>
        ) : null}
      </span>
    </span>
  );
}

export function BadgePanel({ badgeStyle, mayUseMinimal }: { badgeStyle: BadgeStyle; mayUseMinimal: boolean }) {
  const [current, setCurrent] = useState(badgeStyle);
  const [saving, setSaving] = useState<BadgeStyle | null>(null);
  const [failed, setFailed] = useState<BadgeStyle | null>(null);
  const [saved, setSaved] = useState(false);
  const [lockedTap, setLockedTap] = useState(false);
  const request = useRef<AbortController | null>(null);
  const ctaUrl = process.env.NEXT_PUBLIC_LOCKED_CTA_URL;

  useEffect(() => () => request.current?.abort(), []);

  async function pick(style: BadgeStyle) {
    if (style === "minimal" && !mayUseMinimal) {
      setLockedTap(true);
      return;
    }
    if (style === current || saving) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSaving(style);
    setFailed(null);
    setSaved(false);
    setLockedTap(false);
    const outcome = await saveProfile({ badgeStyle: style }, controller.signal);
    if (controller.signal.aborted) return;
    setSaving(null);
    if (!outcome.ok) {
      setFailed(style);
      return;
    }
    setCurrent(outcome.result.badgeStyle);
    setSaved(true);
  }

  return (
    <SettingsCard title="Badge" data-testid="badge-section">
      <p className="text-pretty text-[15px] text-text-secondary">
        Every kept page carries a small badge in its corner: your credit, Remix, your referral link and a report
        link. Drafts always show the draft badge.
      </p>

      <div role="radiogroup" aria-label="Badge style" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
        {STYLES.map((option) => {
          const on = option.style === current;
          const locked = option.style === "minimal" && !mayUseMinimal;
          return (
            <button
              key={option.style}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={locked || undefined}
              data-testid={`badge-style-${option.style}`}
              disabled={saving !== null}
              onClick={() => void pick(option.style)}
              className={cn(
                "relative flex flex-col overflow-hidden rounded-[var(--r-lg)] bg-surface text-left outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
                on ? "border-2 border-accent" : "border border-border",
                locked ? "cursor-not-allowed" : "cursor-pointer",
              )}
            >
              <BadgePicture full={option.style === "standard"} />
              <span className={cn("flex items-start gap-3 px-4 pb-4 pt-3.5", locked && "opacity-70")}>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] bg-surface",
                    on ? "border-accent" : "border-text-muted",
                  )}
                >
                  {on ? <span className="size-2 rounded-full bg-accent" /> : null}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-2 text-[15px] font-medium text-text">
                    {option.label}
                    {saving === option.style ? (
                      <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-text-secondary">
                        SAVING…
                      </span>
                    ) : null}
                    {locked ? (
                      <span className="inline-flex h-[18px] items-center gap-1 rounded-full bg-accent-soft px-[7px] font-mono text-[10px] font-medium tracking-[0.08em] text-accent-hover">
                        <Lock aria-hidden="true" className="size-2.5" strokeWidth={2} />
                        PRO
                        <span className="sr-only"> — a Pro feature, locked</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="text-pretty text-sm leading-normal text-text-secondary">{option.line}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {mayUseMinimal ? null : (
        <div
          data-testid="badge-minimal-locked"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--r-md)] bg-accent-soft px-3.5 py-3 text-sm text-text"
        >
          <span className="flex-[1_1_260px] text-pretty">
            Minimal comes with Pro. Founding creators get Pro free at launch.
          </span>
          {ctaUrl ? (
            <a
              href={ctaUrl}
              className="rounded-[var(--r-sm)] font-medium text-text underline-offset-[3px] outline-none hover:text-accent-hover hover:underline focus-visible:ring-2 focus-visible:ring-accent"
            >
              Apply for Founding
            </a>
          ) : null}
        </div>
      )}

      {lockedTap ? (
        <span role="status" data-testid="badge-locked-tap" className="text-[13px] text-text">
          Minimal is a Pro style — your badge stays Standard.
        </span>
      ) : null}

      {failed ? (
        <span role="alert" data-testid="badge-error" className="flex items-center gap-2 text-[13px] text-text">
          <span aria-hidden="true" className="size-2 rounded-full bg-danger" />
          Couldn’t save the badge style.
          <button
            type="button"
            onClick={() => void pick(failed)}
            className="rounded-[var(--r-sm)] font-mono text-xs text-text underline underline-offset-[3px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Retry
          </button>
        </span>
      ) : null}

      {saved ? (
        <span role="status" data-testid="badge-saved" className="flex items-center gap-2 text-[13px] text-text">
          <span aria-hidden="true" className="size-2 rounded-full bg-live" />
          Saved. Showing on your pages in about 2 minutes.
        </span>
      ) : null}
    </SettingsCard>
  );
}
