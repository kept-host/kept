// @kept/shared — the page badge (E10 D1–D4).
//
// The control plane builds a `BadgeData` from Postgres in `syncManifest` and
// writes it into the KV manifest; the Worker reads it and appends
// `renderBadge(...)`'s markup before `</body>` of every HTML response. Both
// halves import THIS module, so the manifest field and the markup cannot drift.
//
// ⚠️ PURE AND WORKER-SAFE: zod only, no Node or DOM APIs, no `apps/web`.
//
// The badge renders inside a stranger's page, where `globals.css` does not
// exist, so its few colours and radii are copied from the LIGHT tokens into
// `BADGE_TOKENS` (Q11). `apps/web/lib/badge/contract.test.ts` parses
// `globals.css` and fails when a value drifts. No other file holds a hex for it.

import { z } from "zod";

import { KEPT_PROD_ORIGIN, SLUG_MAX_LENGTH } from "./constants";
import { PROVENANCE_LIMITS } from "./provenance";
import { REMIX_AGENTS } from "./remix";
import { utf8 } from "./web-globals";

/** Standard shows every link; minimal (Pro) is a small mark that expands (PRD §5.1). */
export const BADGE_STYLES = ["standard", "minimal"] as const;
export type BadgeStyle = (typeof BADGE_STYLES)[number];

/** The badge follows the page: a draft says so, a kept page credits its maker. */
export const BADGE_VARIANTS = ["draft", "kept"] as const;
export type BadgeVariant = (typeof BADGE_VARIANTS)[number];

/**
 * The README page of a kept page (E10 D6), as a path on its host with no
 * leading slash — the form the control plane's purge list takes. The badge
 * links `/{README_PAGE_PATH}`; the Worker serves exactly that path.
 */
export const README_PAGE_PATH = "_kept/readme";

/**
 * Its R2 object, per site beside the version prefixes:
 * `sites/{siteId}/{README_OBJECT}`. Users cannot upload under `_kept/` (E08
 * D7), so only the control plane writes it.
 */
export const README_OBJECT = "_kept/readme.html";

/**
 * The badge's Report and Remix links, as paths on the page's own host (no
 * leading slash, like `README_PAGE_PATH`). The Worker answers each with a 302
 * to the apex — `/report?url={page}/` and `/remix/{slug}/{agent}`
 * (`remixAgentHref`) — so the badge carries neither the apex nor the slug in
 * them, which is what keeps it inside `BADGE_MAX_BYTES`. The agent's id follows
 * `KEPT_REMIX_PATH/`.
 */
export const KEPT_REPORT_PATH = "_kept/report";
export const KEPT_REMIX_PATH = "_kept/remix";

/** The largest markup `renderBadge` may produce, in UTF-8 bytes (PRD §4.2). */
export const BADGE_MAX_BYTES = 4096;

/**
 * Everything the badge shows (D3) — one object in the manifest, so a cold miss
 * stays one KV read and one R2 read. `syncManifest` sets a field only when the
 * badge shows it: `model` and `tool` only if "Made with" is on, `remix` only if
 * `remixAllowed`, `readme` only while the "How it was made" page exists
 * (`readmePageExists`) — the Worker serves `/_kept/readme` on that flag alone.
 * `refCode` is what goes in `?ref=` — the current handle when set, else the
 * permanent code (Q3). `handle` is shown expanded only (Q13).
 */
export const badgeDataSchema = z.object({
  variant: z.enum(BADGE_VARIANTS),
  style: z.enum(BADGE_STYLES),
  model: z.string().max(PROVENANCE_LIMITS.model).optional(),
  tool: z.string().max(PROVENANCE_LIMITS.tool).optional(),
  readme: z.literal(true).optional(),
  remix: z.literal(true).optional(),
  refCode: z.string().max(SLUG_MAX_LENGTH).optional(),
  handle: z.string().max(SLUG_MAX_LENGTH).optional(),
});

export type BadgeData = z.infer<typeof badgeDataSchema>;

/**
 * The light token values the badge paints with, keyed by their `globals.css`
 * name (Q11). Light-only: the badge sits on someone else's page, whose theme
 * kept cannot know.
 */
export const BADGE_TOKENS = {
  "--bg": "#faf8f4",
  "--surface": "#ffffff",
  "--surface-sunken": "#f2efe9",
  "--border": "#e5e0d8",
  "--text": "#1a1714",
  "--text-secondary": "#6b645c",
  "--text-muted": "#9b948b",
  "--accent": "#6d4aff",
  "--accent-hover": "#5b38f0",
  "--accent-soft": "#ede9ff",
  "--r-sm": "8px",
  "--r-md": "12px",
  "--r-lg": "16px",
  "--r-pill": "999px",
  "--shadow-lg": "0 12px 40px rgba(40, 30, 20, 0.12)",
} as const;

/**
 * D8 (Q12): whether a page may be remixed. Only a kept page can be — a draft's
 * badge has no Remix link and `remix_of` must name a kept page. The owner's
 * explicit choice wins; `null` is the default rule: on when a model is set.
 */
export function remixAllowed(page: {
  allowRemix: boolean | null;
  kept: boolean;
  model: string | null | undefined;
}): boolean {
  if (!page.kept) return false;
  return page.allowRemix ?? Boolean(page.model);
}

/**
 * Whether a page has a "How it was made" page at `/_kept/readme` (Arun's rule,
 * E10 redesign): only a KEPT page, and only when there is something to show —
 * a README, a prompt its owner shows, or a Remix card. The control plane writes
 * or deletes the R2 object and sets the badge's `readme` flag from this one
 * function, so the badge's link and the Worker's route always agree.
 */
export function readmePageExists(page: {
  kept: boolean;
  readme: string | null | undefined;
  prompt: string | null | undefined;
  showPrompt: boolean;
  allowRemix: boolean | null;
  model: string | null | undefined;
}): boolean {
  if (!page.kept) return false;
  return Boolean(page.readme?.trim()) || (page.showPrompt && Boolean(page.prompt?.trim())) || remixAllowed(page);
}

/** Escape for HTML text and double- or single-quoted attribute values. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** FNV-1a, 32-bit, as 8 hex chars — synchronous, so the Worker's ETag needs no await. */
function fnv1a(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** `value` escaped, cut to at most `budget` UTF-8 bytes (then "…"), never mid-character or mid-entity. */
function escapeClipped(value: string, budget: number): string {
  let out = "";
  let used = 0;
  for (const point of value) {
    const piece = escapeHtml(point);
    used += utf8(piece).length;
    if (used > budget) return `${out}…`;
    out += piece;
  }
  return out;
}

/**
 * The most bytes a credit may take once escaped: the pill's, and the panel's
 * model and tool. A real model name fits whole ("Claude Opus 5.5" is 15); a
 * long one ellipsises, as the pill would anyway, and the README page has the
 * full credit. The cut keeps the worst case inside `BADGE_MAX_BYTES`.
 */
const CREDIT_BYTES = { pill: 24, model: 40, tool: 24 } as const;

const T = BADGE_TOKENS;
/** System stacks (design README §3): a page's CSP may block web fonts. */
const SANS = "system-ui,sans-serif";
const MONO = "ui-monospace,Menlo,monospace";

/**
 * Every style lives in the shadow root; `all: initial` keeps page CSS out (D2).
 * Page CSS still reaches the HOST element, and an `!important` colour on it
 * (`* { color: red !important }`) would be inherited inward — so each box sets
 * its own colour rather than inheriting the host's (AC6). The panel is the
 * `<details>` content, drawn above the pill; Remix is a nested `<details>`.
 *
 * Phone (`pointer: coarse`): 44px rows, a taller pill, and the desktop-only
 * agents (`.x` — Cursor, Claude Code) hidden.
 */
const SHADOW_STYLE = (
  `:host{all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;font:14px/1.4 ${SANS};color:${T["--text"]}}` +
  `summary{cursor:pointer}summary::-webkit-details-marker{display:none}` +
  `a{color:${T["--text"]};text-decoration:none}i{font-style:normal}` +
  `.s,.p{color:${T["--text"]};background:${T["--surface"]};border:1px solid ${T["--border"]};box-shadow:${T["--shadow-lg"]}}` +
  `.s{height:32px;max-width:90vw;display:flex;align-items:center;gap:8px;` +
  `padding:0 12px 0 10px;border-radius:${T["--r-pill"]};white-space:nowrap;overflow:hidden}` +
  `.n{height:28px}.d{flex:none;width:8px;height:8px;border-radius:50%;background:${T["--accent"]}}.dg{background:${T["--text-muted"]}}` +
  `.w{font-weight:700;letter-spacing:-.04em}.v{width:1px;height:12px;background:${T["--border"]}}` +
  `.t{overflow:hidden;text-overflow:ellipsis;font-size:13px}` +
  `.p{position:absolute;right:0;bottom:calc(100% + 8px);width:298px;max-width:90vw;max-height:80vh;overflow:auto;` +
  `display:grid;gap:2px;padding:6px;border-radius:${T["--r-lg"]}}` +
  `.r,.q a{min-height:36px;display:flex;align-items:center;gap:10px;padding:0 8px;border-radius:${T["--r-md"]}}` +
  `a.r:hover{background:${T["--surface-sunken"]}}.h{padding:10px 10px 0;font-size:15px}` +
  `.e,.l{padding:2px 10px 8px;font-size:13px;color:${T["--text-secondary"]}}.l i{color:${T["--text"]}}` +
  `.a,.g{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:7px;font-weight:700;background:${T["--surface-sunken"]}}` +
  `.a{border-radius:50%}.a,.ga{background:${T["--accent-soft"]};color:${T["--accent-hover"]}}` +
  `.gd{background:${T["--text"]};color:${T["--bg"]}}` +
  `.c{justify-content:center;background:${T["--accent"]};color:${T["--surface"]};font-weight:600}` +
  `.q{display:grid;gap:2px;margin-top:2px;padding:4px;background:${T["--surface-sunken"]};border-radius:4px 4px 12px 12px}` +
  `.q a{background:${T["--surface"]}}.q a:after{content:"↗"}` +
  `.u,.f,.m,.k,.q>i{font:500 11px ${MONO};letter-spacing:.08em;color:${T["--text-secondary"]}}` +
  `.s .u{color:${T["--text"]}}.k{flex:1;font-weight:400;letter-spacing:0}.q>i{padding:6px 8px 4px}` +
  `.z{padding:8px 10px;background:${T["--surface"]};border:1px dashed ${T["--border"]};border-radius:${T["--r-sm"]};` +
  `font:11px/1.5 ${MONO};overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}` +
  `.j{display:flex;gap:2px}.j a{flex:1;justify-content:center}.j a+a{flex:none}` +
  `.m,.p>.f{border-top:1px solid ${T["--border"]};border-radius:0}` +
  `.m{text-align:center;padding:8px 0 6px}.m b{font:700 13px ${SANS};color:${T["--text"]}}` +
  `@media(pointer:coarse){:host{right:12px;bottom:12px}.s{height:40px}.n{height:36px}.r,.q a{min-height:44px}.p{width:310px}.x{display:none}}`
).replace(/, /g, ","); // the tokens' rgba() spacing — bytes, not meaning

export interface BadgeContext {
  /** The landing origin, e.g. `https://kept.host` — from configuration, never the request. */
  apexOrigin: string;
  /** The page's own origin, e.g. `https://my-page.kept.host`. */
  pageOrigin: string;
  /** The page's slug — the Remix links' path. */
  slug: string;
}

export interface RenderedBadge {
  /** The full `<kept-badge>` element, appended before `</body>`. */
  html: string;
  /** 8 hex chars identifying `html` — the suffix of the edge's composite ETag (Risk 1). */
  badgeHash: string;
}

/**
 * The badge's short tap-to-select prompt, for any agent without a row. Short
 * because the badge has 4 KB; it names the "How it was made" page, which has
 * the full prompt (a remixable page always has one — `readmePageExists`). The
 * instructions link is always production, never a dev override.
 */
export function remixShortPrompt(pageOrigin: string, slug: string): string {
  const page = pageOrigin.replace(/\/+$/, "");
  const bare = (url: string) => url.replace(/^https?:\/\//, "");
  return (
    `Make a page like ${page} — how it was made: ${bare(page)}/${README_PAGE_PATH}. ` +
    `Publish it with kept (${bare(KEPT_PROD_ORIGIN)}/agents), remix_of: "${slug}".`
  );
}

/**
 * The badge's markup (D2, kept Remix Badge Stage). Pure: the same data and
 * context always give the same bytes. Every interpolated value is escaped HERE,
 * even though the control plane sanitised it (D3).
 *
 * Collapsed it is a pill; `<details>` opens the panel above it, with no script.
 * The draft variant explains drafts and links the explainer and the report page
 * only — never a claim URL, keep link, token or countdown (D4). The light-DOM
 * fallback (a browser without declarative shadow DOM) is the report link alone.
 */
export function renderBadge(data: BadgeData, ctx: BadgeContext): RenderedBadge {
  const apex = ctx.apexOrigin.replace(/\/+$/, "");
  const page = ctx.pageOrigin.replace(/\/+$/, "");
  const link = (href: string, cls: string, body: string) =>
    `<a${cls ? ` class="${cls}"` : ""} href="${escapeHtml(href)}">${body}</a>`;
  const reportHref = `/${KEPT_REPORT_PATH}`;
  const mark = `<b class="w">kept</b>`;
  const bar = `<i class="v"></i>`;

  let summary: string;
  let panel: string;
  if (data.variant === "draft") {
    summary = `<i class="d dg"></i><i class="u">DRAFT</i>${bar}${mark}`;
    panel =
      `<b class="h">A draft on kept</b><i class="e">Anyone can publish a draft in seconds. ` +
      `Drafts are temporary, so this link may stop working.</i>` +
      link(`${apex}/drafts`, "r", "What’s a draft? →") +
      link(reportHref, "r f", "REPORT THIS PAGE");
  } else {
    const credit = data.model
      ? `Made with ${escapeClipped(data.model, CREDIT_BYTES.pill)}`
      : data.handle
        ? `by @${escapeHtml(data.handle)}`
        : "";
    summary = `<i class="d"></i>${mark}` + (data.style === "standard" && credit ? `${bar}<i class="t">${credit}</i>` : "");

    const parts: string[] = [];
    if (data.handle) {
      parts.push(`<b class="r"><i class="a">${escapeHtml(data.handle.charAt(0).toUpperCase())}</i>@${escapeHtml(data.handle)}</b>`);
    }
    const model = data.model && escapeClipped(data.model, CREDIT_BYTES.model);
    const tool = data.tool && escapeClipped(data.tool, CREDIT_BYTES.tool);
    if (model || tool) {
      parts.push(`<i class="l">${model ? `Made with <i>${model}</i>${tool ? ` · ${tool}` : ""}` : `Made using <i>${tool}</i>`}</i>`);
    }
    if (data.remix) {
      const agents = REMIX_AGENTS.map((agent) =>
        link(
          `/${KEPT_REMIX_PATH}/${agent.id}`,
          agent.touch ? "" : "x",
          `<i class="g${agent.tone === "accent" ? " ga" : agent.tone === "dark" ? " gd" : ""}">${escapeHtml(agent.glyph)}</i>` +
            `<b>${agent.name}</b><i class="k">${agent.sub}</i>`,
        ),
      ).join("");
      parts.push(
        `<details><summary class="r c">↻ Remix this page ▾</summary><div class="q">` +
          `<i>OPEN IT IN YOUR AI</i>${agents}<i>ANY OTHER AGENT · TAP TO SELECT</i>` +
          `<i class="z">${escapeHtml(remixShortPrompt(page, ctx.slug))}</i></div></details>`,
      );
    }
    parts.push(
      `<div class="j">${data.readme ? link(`/${README_PAGE_PATH}`, "r", "How it was made") : ""}` +
        `${link(reportHref, "r f", "REPORT")}</div>`,
      link(data.refCode ? `${apex}/?ref=${encodeURIComponent(data.refCode)}` : `${apex}/`, "m", `MADE ON ${mark} · MAKE YOURS`),
    );
    panel = parts.join("");
  }

  const html =
    `<kept-badge><template shadowrootmode="open"><style>${SHADOW_STYLE}</style>` +
    `<details><summary class="s${data.style === "minimal" ? " n" : ""}">${summary}</summary><div class="p">${panel}</div></details>` +
    `</template>${link(reportHref, "", "Report on kept")}</kept-badge>`;
  return { html, badgeHash: fnv1a(html) };
}
