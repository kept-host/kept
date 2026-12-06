"use client";

/**
 * General → Details: the page's title and "List on Explore when it opens" (PRD
 * §5.2 item 2, D11 / D12, AC36 / AC37; E06 task 012) — the design's Explore
 * card. How it was made has its own tab since the E10 redesign
 * (`details-section.tsx`).
 *
 * ── STATES ───────────────────────────────────────────────────────────────────
 * clean · dirty (the bar) · saving · saved · a field error under the title ·
 * the route's sentence for anything else.
 */
import { PAGE_TITLE_MAX_LENGTH, type StudioSite } from "@kept/shared";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { FIELD_CLASS, TextField, ToggleRow } from "./fields";
import { Section } from "./section";
import { useSaveForm } from "./use-save-form";

/** PRD §5.2 / AC37, verbatim — until E15 opens Explore. */
const EXPLORE_LABEL = "List on Explore when it opens";

/** PRD §8 — a kept page's visitors see the change after the second purge. */
export const SAVED_VISIBLE = "Saved. Showing on your page in about 2 minutes.";

const valuesOf = (site: Pick<StudioSite, "title" | "listedPublic">) => ({
  title: site.title ?? "",
  listedPublic: site.listedPublic,
});

export function GeneralDetails({
  siteId,
  title,
  fallbackName,
  listedPublic,
  isKept,
  canEditTitle,
  canList,
  listingNote,
}: {
  siteId: string;
  /** The stored title (the page's own or the owner's); `null` → none. */
  title: string | null;
  /** What the page is called without a title — its name — as the placeholder. */
  fallbackName: string;
  listedPublic: boolean;
  /** A kept page's README page shows the title. */
  isKept: boolean;
  /** PRD §5.2: live (kept or draft) and under review. Otherwise the title is absent. */
  canEditTitle: boolean;
  /** Kept and live. Otherwise the toggle is DISABLED with `listingNote` — the one exception to "absent". */
  canList: boolean;
  listingNote: string;
}) {
  const form = useSaveForm({
    siteId,
    initial: valuesOf({ title, listedPublic }),
    fromSite: valuesOf,
    fieldMessages: {},
    invalidMessage: "Check the highlighted field.",
    savedMessage: (changed) => (isKept && changed.includes("title") ? SAVED_VISIBLE : "Saved."),
  });
  const { values, phase, busy } = form;

  return (
    <Section title="Details" testId="details-section">
      {canEditTitle ? (
        <TextField label="Title" note="Leave it empty to use the page’s own title." error={form.fieldErrors.title}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              data-testid="title-input"
              value={values.title}
              maxLength={PAGE_TITLE_MAX_LENGTH}
              placeholder={fallbackName}
              autoComplete="off"
              aria-describedby={describedBy}
              aria-invalid={invalid || phase.kind === "error" ? true : undefined}
              disabled={busy}
              onChange={(event) => form.edit({ title: event.target.value })}
              className={FIELD_CLASS}
            />
          )}
        </TextField>
      ) : null}

      <ToggleRow
        label={EXPLORE_LABEL}
        note={listingNote}
        checked={values.listedPublic}
        disabled={!canList || busy}
        onChange={(listed) => form.edit({ listedPublic: listed })}
        testId="explore-toggle"
        divided={canEditTitle}
      />

      {form.showBar ? (
        <div
          data-testid="save-bar"
          data-phase={form.barPhase}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-3"
        >
          <span
            role={phase.kind === "error" ? "alert" : "status"}
            className="flex min-w-0 flex-1 items-center gap-2 text-sm text-text"
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                phase.kind === "saved" ? "bg-live" : phase.kind === "error" ? "bg-danger" : "bg-text-muted",
              )}
            />
            {phase.kind === "saving"
              ? "Saving…"
              : phase.kind === "saved" || phase.kind === "error"
                ? phase.message
                : "Unsaved changes"}
          </span>
          {form.dirty ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={form.discard}
                className="font-body font-medium"
              >
                Discard
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid="details-save"
                disabled={busy}
                onClick={form.save}
                className="font-body font-medium"
              >
                Save
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}
