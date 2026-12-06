"use client";

/**
 * Page settings → "How it was made" (E10 §4.1, D6, D8; the redesign's
 * `kept Details Panel.dc.html`, artboards 20–22 of `kept Creator Loop`): a
 * live badge preview on top that follows every edit, then the Credit, Prompt,
 * Remix, README and Source cards, and ONE sticky save bar for the whole tab —
 * a kept page shows a change about 2 minutes later (the second purge's
 * window), so the tab saves once, not per field.
 *
 * ── STATES ───────────────────────────────────────────────────────────────────
 * kept · draft (the note on top with "Keep this page"; Remix locked) · clean ·
 * dirty ("Unsaved changes" → Discard / Save) · saving · saved ("Saved. Showing
 * on your page in about 2 minutes." on a kept page, "Saved." on a draft; folds
 * away) · a field error (checked against the route's own schema before
 * sending: the field, and "Check the highlighted field.") · the route's
 * sentence for anything else ("Couldn't save. Try again.") with Try again ·
 * README write / preview. An error also puts a dot on the tab (`onAlert`).
 */
import { useEffect, useState } from "react";

import {
  PROVENANCE_LIMITS,
  REMIX_AGENTS,
  remixAllowed,
  renderBadge,
  type BadgeContext,
  type StudioSite,
} from "@kept/shared";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { badgeDataFor, type BadgeRow } from "@/lib/badge/badge-data";
import { cn } from "@/lib/utils";

import { BadgePreview } from "./badge-preview";
import { FIELD_CLASS, FieldError, TextField, ToggleRow } from "./fields";
import { SAVED_VISIBLE } from "./general-details";
import { Section } from "./section";
import { useSaveForm } from "./use-save-form";

/** The page's provenance as this tab edits it (E10 §4.1). */
export type DetailsProvenance = Pick<
  StudioSite,
  "model" | "tool" | "prompt" | "readme" | "sourceUrl" | "showPrompt" | "showMadeWith" | "allowRemix"
>;

/** The owner's half of the badge — who it credits and how it looks. */
export type BadgeOwner = Pick<BadgeRow, "handle" | "referralCode" | "badgeStyle" | "plan">;

/** A field's own sentence for a schema refusal. */
const FIELD_ERRORS = {
  sourceUrl: "Start the link with https:// or http://",
  model: `Up to ${PROVENANCE_LIMITS.model} characters.`,
  tool: `Up to ${PROVENANCE_LIMITS.tool} characters.`,
  prompt: `Up to ${PROVENANCE_LIMITS.prompt.toLocaleString("en")} characters.`,
  readme: `Up to ${PROVENANCE_LIMITS.readme.toLocaleString("en")} characters.`,
};

const valuesOf = (site: DetailsProvenance) => ({
  model: site.model ?? "",
  tool: site.tool ?? "",
  prompt: site.prompt ?? "",
  readme: site.readme ?? "",
  sourceUrl: site.sourceUrl ?? "",
  showPrompt: site.showPrompt,
  showMadeWith: site.showMadeWith,
  /** `null` = the default rule (D8). */
  allowRemix: site.allowRemix,
});

const LABEL = "font-mono text-xs font-medium tracking-[0.08em] text-text-secondary";
const ERROR_BORDER = "border-[color-mix(in_srgb,var(--danger)_40%,var(--border))]";

export function DetailsPanel({
  siteId,
  provenance,
  expiresAt,
  liveUrl,
  owner,
  badgeContext,
  onKeep,
  onAlert,
}: {
  siteId: string;
  provenance: DetailsProvenance;
  /** The draft clock; `null` ⇒ kept. A draft's badge is fixed (D4). */
  expiresAt: Date | null;
  liveUrl: string;
  owner: BadgeOwner;
  badgeContext: BadgeContext;
  /** The draft note's "Keep this page" — the header's keep action — or `null` when the draft cannot be kept. */
  onKeep: (() => void) | null;
  /** Whether the tab needs attention — its save failed. */
  onAlert: (alert: boolean) => void;
}) {
  const isKept = expiresAt === null;
  const form = useSaveForm({
    siteId,
    initial: valuesOf(provenance),
    fromSite: valuesOf,
    fieldMessages: FIELD_ERRORS,
    invalidMessage: "Check the highlighted field.",
    savedMessage: () => (isKept ? SAVED_VISIBLE : "Saved."),
  });
  const { values, phase, busy, fieldErrors } = form;
  const [readmeTab, setReadmeTab] = useState<"write" | "preview">("write");
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);

  const alert = phase.kind === "error";
  useEffect(() => onAlert(alert), [alert, onAlert]);

  // The preview renders with the very renderer the README page is written
  // with, loaded only when someone opens it.
  useEffect(() => {
    if (readmeTab !== "preview") return;
    let live = true;
    void import("@/lib/readme/render").then(({ renderReadme }) => {
      if (live) setPreviewHtml(renderReadme(values.readme));
    });
    return () => {
      live = false;
    };
  }, [readmeTab, values.readme]);

  const model = values.model.trim();
  // The badge as the next sync would build it from these values.
  const badge = renderBadge(
    badgeDataFor({ ...owner, ...values, expiresAt }),
    badgeContext,
  ).html;

  const remixDefault = remixAllowed({ allowRemix: null, kept: isKept, model });
  const remixOn = remixAllowed({ allowRemix: values.allowRemix, kept: isKept, model });
  const remixOverridden = isKept && values.allowRemix !== null && values.allowRemix !== remixDefault;
  const remixNote = !isKept
    ? "Only kept pages can be remixed."
    : values.allowRemix === null
      ? remixDefault
        ? "On by default, because a model is set."
        : "Off by default until a model is set."
      : "Visitors open the idea in their own AI, which builds and publishes their version.";
  const promptShown = values.showPrompt && values.prompt.trim() !== "";

  return (
    <div data-testid="details-panel" className="flex flex-col gap-4">
      {isKept ? null : (
        <div
          role="note"
          className="flex gap-2.5 rounded-[var(--r-md)] border border-[color-mix(in_srgb,var(--warning)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--warning)_14%,var(--surface))] px-4 py-3.5 text-sm leading-normal text-pretty text-text"
        >
          <span aria-hidden="true" className="mt-[7px] size-2 shrink-0 rounded-full bg-warning" />
          <span>
            <span className="font-medium">This is a draft.</span> Fill these in now — credit, README and Remix appear
            on the page once you keep it.{" "}
            {onKeep ? (
              <button
                type="button"
                data-testid="details-keep"
                onClick={onKeep}
                className="text-text underline underline-offset-[3px] hover:text-accent-hover"
              >
                Keep this page
              </button>
            ) : null}
          </span>
        </div>
      )}

      <section
        aria-labelledby="details-preview"
        className="flex flex-col gap-2.5 rounded-[var(--r-lg)] border border-border bg-surface p-4"
      >
        <div className="flex items-center gap-3">
          <h2 id="details-preview" className={cn("flex-1", LABEL)}>
            {isKept ? "PREVIEW · THE BADGE ON YOUR PAGE" : "PREVIEW · SHOWS ONCE THE PAGE IS KEPT"}
          </h2>
          <a
            href={liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(LABEL, "text-text underline-offset-[3px] hover:text-accent-hover hover:underline")}
          >
            OPEN THE PAGE ↗
          </a>
        </div>
        <BadgePreview html={badge} />
      </section>

      <Section title="Credit" note="Optional. An agent that replaces this page can fill these in for you.">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
          <TextField label="Model" error={fieldErrors.model}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                data-testid="model-input"
                value={values.model}
                maxLength={PROVENANCE_LIMITS.model}
                placeholder="e.g. Claude Opus 5.5"
                autoComplete="off"
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                disabled={busy}
                onChange={(event) => form.edit({ model: event.target.value })}
                className={FIELD_CLASS}
              />
            )}
          </TextField>
          <TextField label="Tool" error={fieldErrors.tool}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                data-testid="tool-input"
                value={values.tool}
                maxLength={PROVENANCE_LIMITS.tool}
                placeholder="e.g. Claude Code, Cursor"
                autoComplete="off"
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                disabled={busy}
                onChange={(event) => form.edit({ tool: event.target.value })}
                className={FIELD_CLASS}
              />
            )}
          </TextField>
        </div>
        <ToggleRow
          label="Show “Made with” in the badge"
          note={model ? `Credits ${model} in the corner badge.` : "Add a model above to show credit."}
          checked={values.showMadeWith && model !== ""}
          disabled={busy || model === ""}
          onChange={(showMadeWith) => form.edit({ showMadeWith })}
          testId="show-made-with-toggle"
        />
      </Section>

      <Section title="Prompt">
        <Textarea
          aria-label="Prompt"
          data-testid="prompt-input"
          rows={4}
          value={values.prompt}
          maxLength={PROVENANCE_LIMITS.prompt}
          placeholder="What did you ask the model for?"
          aria-invalid={fieldErrors.prompt !== undefined || undefined}
          disabled={busy}
          onChange={(event) => form.edit({ prompt: event.target.value })}
          className="resize-y rounded-[var(--r-sm)] text-[15px] leading-normal shadow-none"
        />
        {fieldErrors.prompt ? <FieldError message={fieldErrors.prompt} /> : null}
        <ToggleRow
          label="Show the prompt"
          note="On the “How it was made” page and inside Remix. Check it holds nothing private."
          checked={values.showPrompt}
          disabled={busy || values.prompt.trim() === ""}
          onChange={(showPrompt) => form.edit({ showPrompt })}
          testId="show-prompt-toggle"
        />
      </Section>

      <Section
        title="Remix"
        note={
          <>
            {remixNote}
            {remixOverridden ? (
              <>
                {" "}
                <button
                  type="button"
                  data-testid="remix-default"
                  disabled={busy}
                  onClick={() => form.edit({ allowRemix: null })}
                  className="text-accent-hover underline underline-offset-[3px] disabled:opacity-50"
                >
                  Use the default
                </button>
              </>
            ) : null}
          </>
        }
        status={
          <Switch
            aria-label="Allow remix"
            data-testid="allow-remix-toggle"
            checked={remixOn}
            disabled={!isKept || busy}
            onCheckedChange={(allowRemix) => form.edit({ allowRemix })}
            className="data-[state=unchecked]:bg-text-muted"
          />
        }
      >
        {remixOn ? (
          <div className="flex flex-col gap-2 rounded-[var(--r-md)] bg-sunken px-3.5 py-3">
            <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-text-secondary">
              VISITORS CAN OPEN IT IN
            </span>
            <ul className="flex flex-wrap gap-1.5">
              {REMIX_AGENTS.map((agent) => (
                <li
                  key={agent.id}
                  className="inline-flex h-7 items-center rounded-[var(--r-pill)] border border-border bg-surface px-2.5 text-[13px] text-text"
                >
                  {agent.name}
                </li>
              ))}
              <li className="inline-flex h-7 items-center rounded-[var(--r-pill)] border border-dashed border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] px-2.5 text-[13px] text-text-secondary">
                + copy for any agent
              </li>
            </ul>
            <span className="text-[13px] text-pretty text-text-secondary">
              {promptShown
                ? "Remix sends your shown prompt and this page’s link."
                : "Remix sends only this page’s link — your prompt stays private."}
            </span>
          </div>
        ) : null}
      </Section>

      <Section
        title="README"
        status={
          <div role="group" aria-label="README view" className="flex gap-0.5 rounded-[10px] bg-sunken p-[3px]">
            {(["write", "preview"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                aria-pressed={readmeTab === tab}
                data-testid={`readme-${tab}-tab`}
                onClick={() => setReadmeTab(tab)}
                className={cn(
                  "h-[30px] rounded-[7px] px-3 font-body text-[13px] font-medium",
                  readmeTab === tab ? "bg-surface text-text shadow-[var(--shadow-sm)]" : "text-text-secondary",
                )}
              >
                {tab === "write" ? "Write" : "Preview"}
              </button>
            ))}
          </div>
        }
      >
        {readmeTab === "write" ? (
          <Textarea
            aria-label="README, markdown"
            data-testid="readme-input"
            rows={10}
            value={values.readme}
            maxLength={PROVENANCE_LIMITS.readme}
            placeholder={"## How I made this\n\nWhat you asked for, what you changed, what you learned."}
            aria-invalid={fieldErrors.readme !== undefined || undefined}
            disabled={busy}
            onChange={(event) => form.edit({ readme: event.target.value })}
            className="min-h-[220px] resize-y rounded-[var(--r-sm)] px-3.5 py-3 font-mono text-[13px] leading-[1.6] shadow-none"
          />
        ) : (
          <div
            data-testid="readme-preview"
            className={cn(
              "min-h-[220px] overflow-x-auto rounded-[var(--r-sm)] border border-border bg-surface px-[18px] py-3 text-[15px] leading-[1.6] [overflow-wrap:anywhere] text-text",
              "[&_a]:text-accent [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3",
              "[&_code]:font-mono [&_code]:text-[13px] [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-xl [&_h2]:font-bold [&_h2]:tracking-[-0.02em]",
              "[&_h3]:font-bold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&>div>*+*]:mt-2.5",
              "[&_pre]:overflow-x-auto [&_pre]:rounded-[var(--r-sm)] [&_pre]:bg-sunken [&_pre]:p-3",
            )}
          >
            {values.readme.trim() ? (
              // `renderReadme` emits no raw HTML, image or script (html: false).
              <div dangerouslySetInnerHTML={{ __html: previewHtml ?? "" }} />
            ) : (
              <p className="text-text-secondary">Nothing to preview yet.</p>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {fieldErrors.readme ? (
            <FieldError message={fieldErrors.readme} className="flex-[1_1_260px]" />
          ) : (
            <span className="flex-[1_1_260px] text-[13px] text-pretty text-text-secondary">
              {isKept
                ? "Markdown. Readers open it from “How it was made” in the badge. No images or HTML."
                : "Markdown. Shown on your page once it is kept. No images or HTML."}
            </span>
          )}
          <span data-testid="readme-count" className="font-mono text-xs text-text-secondary">
            {values.readme.length.toLocaleString("en")} / {PROVENANCE_LIMITS.readme.toLocaleString("en")}
          </span>
        </div>
      </Section>

      <Section title="Source" className={fieldErrors.sourceUrl ? ERROR_BORDER : undefined}>
        <TextField
          label="Source link"
          hint="· optional"
          note="Where the source lives — a GitHub repo, a gist, a CodePen."
          error={fieldErrors.sourceUrl}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              data-testid="source-url-input"
              type="url"
              inputMode="url"
              value={values.sourceUrl}
              maxLength={PROVENANCE_LIMITS.source_url}
              placeholder="https://github.com/you/your-page"
              autoComplete="off"
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              disabled={busy}
              onChange={(event) => form.edit({ sourceUrl: event.target.value })}
              className={cn(
                FIELD_CLASS,
                "font-mono text-sm",
                invalid && "border-danger bg-[color-mix(in_srgb,var(--danger)_5%,var(--surface))]",
              )}
            />
          )}
        </TextField>
      </Section>

      {form.showBar ? (
        <div className="sticky bottom-0 z-10 bg-[linear-gradient(180deg,transparent,var(--bg)_30%)] pt-3 pb-5">
          <div
            data-testid="made-save-bar"
            data-phase={form.barPhase}
            role={alert ? "alert" : "status"}
            className={cn(
              "flex min-h-[60px] flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--r-lg)] border bg-surface py-2.5 pr-2.5 pl-[18px] shadow-[var(--shadow-lg)] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2",
              alert ? ERROR_BORDER : "border-border",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-2 shrink-0 rounded-full",
                phase.kind === "saved"
                  ? "bg-live"
                  : alert
                    ? "bg-danger"
                    : phase.kind === "saving"
                      ? "bg-text-muted"
                      : "bg-warning",
              )}
            />
            <span className="min-w-0 flex-[1_1_220px] text-sm leading-[1.4] text-pretty text-text">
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
                  disabled={busy}
                  onClick={form.discard}
                  className="h-10 rounded-[var(--r-md)] px-3.5 font-body text-sm font-medium"
                >
                  Discard
                </Button>
                <Button
                  type="button"
                  data-testid="made-save"
                  disabled={busy}
                  onClick={form.save}
                  className="h-10 min-w-[88px] rounded-[var(--r-md)] px-4 font-body text-sm font-medium"
                >
                  {busy ? "Saving…" : alert ? "Try again" : "Save"}
                </Button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
