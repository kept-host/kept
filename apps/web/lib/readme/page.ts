/**
 * The "How it was made" page (E10 D6, PRD §5.3; redrawn as `kept Readme
 * Screen`): a static HTML document at `sites/{siteId}/_kept/readme.html`,
 * served by the Worker at `/_kept/readme` with kept's own CSP while the
 * manifest's `badge.readme` is true. It replaces the old `/remix/{slug}` page:
 * the prompt, the credit and the Remix card with every agent live here.
 *
 * ── WHEN IT EXISTS ───────────────────────────────────────────────────────────
 * `readmePageExists` (`@kept/shared`) — a KEPT page with a README, a shown
 * prompt, or remix on. The badge's `readme` flag comes from the same function
 * (`lib/badge/badge-data.ts`), so the link and the object agree.
 * `refreshReadmePage` writes the object while the rule holds and deletes it
 * once it stops; on a draft it does nothing at all — the draft badge never
 * links it and the Worker never serves it, so a stale object behind a demoted
 * page is harmless until the next keep refreshes it, or the purge job deletes
 * it with the site.
 *
 * ── WHO CALLS IT ─────────────────────────────────────────────────────────────
 * Every writer that can change what the page shows, AFTER its own commit and
 * BEFORE the `syncManifest` it already makes — that sync's purge covers
 * `/_kept/readme` (`lib/storage/manifest.ts`), so the edge drops the old copy
 * twice, as every purge does: the details save, every keep (`syncAfterCommit`),
 * an owned publish that lands kept, a replace (`storeReplacement`) and a
 * restore.
 *
 * NEVER THROWS. The caller has committed; a failed R2 write is logged and the
 * next refresh of the same page repairs it.
 */
import { BADGE_TOKENS, REMIX_AGENTS, readmePageExists, remixAgentHref, remixAllowed, remixPrompt } from "@kept/shared";

import { readReadmeSource, type ReadmeSource } from "../db/queries/readme";
import { apexUrl } from "../email/waitlist";
import { liveUrl } from "../publish/pipeline";
import { PAGE_CONTENT_TYPE, r2Store, readmeObjectKey } from "../storage/r2";
import { escapeHtml } from "../utils";

import { renderReadme } from "./render";

const T = BADGE_TOKENS;
const LINK_REL = "nofollow ugc noopener";

/** System stacks: `default-src 'none'` loads no font, so none is named that would need one. */
const BODY_FONT = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
const MONO_FONT = "ui-monospace,'SF Mono',Menlo,monospace";

/** Below this width the Remix card wraps under the article and the "Remix ↓" chip shows. */
const STACKED_MAX_WIDTH = 959;

const STYLE =
  `*{box-sizing:border-box}` +
  `body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:${T["--bg"]};color:${T["--text"]};font:16px/1.6 ${BODY_FONT};-webkit-font-smoothing:antialiased}` +
  `a{color:${T["--accent-hover"]};text-underline-offset:3px}a:hover{color:${T["--text"]}}` +
  `:focus-visible{outline:2px solid ${T["--accent"]};outline-offset:2px}` +
  `.lbl{font:500 12px ${MONO_FONT};letter-spacing:.08em;color:${T["--text-secondary"]};text-transform:uppercase}` +
  `.mark{font-weight:700;letter-spacing:-.04em;color:${T["--text"]};text-decoration:none}` +
  `header{height:56px;display:flex;align-items:center;gap:12px;padding:0 clamp(16px,4vw,40px);background:${T["--surface"]};border-bottom:1px solid ${T["--border"]}}` +
  `.back{min-width:0;display:flex;align-items:center;gap:6px;height:36px;font-size:14px;font-weight:500;color:${T["--text"]};text-decoration:none}` +
  `.back span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}header .mark{margin-left:auto;font-size:20px}` +
  `main{flex:1;width:100%;max-width:1120px;margin:0 auto;padding:clamp(28px,5vw,56px) clamp(16px,4vw,40px) 64px;display:flex;flex-direction:column;gap:32px}` +
  `body.solo main{max-width:800px}` +
  `.top{display:flex;flex-direction:column;gap:14px;max-width:760px}` +
  `h1{margin:0;font-size:clamp(32px,6vw,48px);font-weight:700;letter-spacing:-.035em;line-height:1.05;text-wrap:balance}` +
  `.chips{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;margin-top:4px}` +
  `.chip{height:32px;display:inline-flex;align-items:center;gap:6px;padding:0 12px;border-radius:${T["--r-pill"]};background:${T["--surface-sunken"]};font-size:14px;color:${T["--text"]};text-decoration:none}` +
  `.chip b{font-weight:600}a.chip,.who{background:${T["--surface"]};border:1px solid ${T["--border"]}}.who{padding-left:4px;gap:8px}` +
  `.av{width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:${T["--accent-soft"]};color:${T["--accent-hover"]};font-weight:700;font-size:12px}` +
  `a.go{background:${T["--accent"]};border-color:${T["--accent"]};color:${T["--surface"]};font-weight:600}` +
  `.cols{display:flex;flex-wrap:wrap;align-items:flex-start;gap:40px}` +
  `article{flex:999 1 520px;min-width:0;overflow-wrap:anywhere}` +
  `.prompt{display:flex;flex-direction:column;gap:10px;margin-bottom:36px}.prompt h2{margin:0}` +
  `blockquote.said{margin:0;padding:18px 20px;background:${T["--surface"]};border:1px solid ${T["--border"]};border-left:3px solid ${T["--accent"]};` +
  `border-radius:4px 12px 12px 4px;font-size:17px;white-space:pre-wrap;color:${T["--text"]}}` +
  `.rule{display:flex;align-items:center;gap:12px;margin-bottom:4px}.rule:after{content:"";flex:1;height:1px;background:${T["--border"]}}` +
  `.md h1,.md h2{margin:20px 0 4px;font-size:24px;letter-spacing:-.02em;line-height:1.25}.md h3,.md h4{margin:24px 0 4px;font-size:18px}` +
  `.md p{margin:12px 0}.md ul,.md ol{margin:10px 0;padding-left:22px}` +
  `.md code{font:14px ${MONO_FONT};padding:1px 5px;background:${T["--surface-sunken"]};border-radius:4px}` +
  `.md pre{margin:4px 0 12px;padding:14px 16px;background:${T["--text"]};color:${T["--bg"]};border-radius:${T["--r-md"]};overflow-x:auto}` +
  `.md pre code{padding:0;background:none;color:inherit}` +
  `.md blockquote{margin:12px 0;padding:2px 0 2px 16px;border-left:3px solid ${T["--border"]};color:${T["--text-secondary"]}}` +
  `.md table{border-collapse:collapse}.md th,.md td{border:1px solid ${T["--border"]};padding:4px 8px}` +
  `.md hr{border:0;border-top:1px solid ${T["--border"]}}` +
  `aside{flex:1 1 300px;min-width:0;max-width:360px;position:sticky;top:24px;display:flex;flex-direction:column;gap:14px;padding:20px;` +
  `background:${T["--surface"]};border:1px solid ${T["--border"]};border-radius:${T["--r-lg"]};box-shadow:${T["--shadow-lg"]}}` +
  `aside h2{margin:0;font-size:22px;font-weight:700;letter-spacing:-.025em;line-height:1.2}` +
  `.head{display:flex;flex-direction:column;gap:6px}.head .lbl{color:${T["--accent"]}}.lede,.note{margin:0;font-size:14px;line-height:1.5;color:${T["--text-secondary"]}}.note{font-size:13px}` +
  `.btn{height:44px;display:flex;align-items:center;justify-content:center;gap:8px;border-radius:${T["--r-md"]};border:1px solid ${T["--border"]};` +
  `background:${T["--surface"]};color:${T["--text"]};font-weight:500;font-size:14px;text-decoration:none}.btn:hover{background:${T["--surface-sunken"]};color:${T["--text"]}}` +
  `.pri{height:48px;border-color:${T["--accent"]};background:${T["--accent"]};color:${T["--surface"]};font-weight:600;font-size:15px}` +
  `.pri:hover{background:${T["--accent-hover"]};color:${T["--surface"]}}` +
  `.more{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,110px),1fr));gap:8px}` +
  `.any{display:flex;flex-direction:column;gap:6px}.any .lbl{font-size:11px}` +
  `pre.sel{margin:0;max-height:220px;overflow:auto;padding:12px 14px;background:${T["--surface-sunken"]};` +
  `border:1px dashed color-mix(in srgb,${T["--accent"]} 35%,${T["--border"]});border-radius:${T["--r-md"]};white-space:pre-wrap;overflow-wrap:anywhere;` +
  `font:12.5px/1.6 ${MONO_FONT};color:${T["--text"]};cursor:text;user-select:all;-webkit-user-select:all}` +
  `pre.sel::selection{background:${T["--accent-soft"]}}` +
  `footer{border-top:1px solid ${T["--border"]};background:${T["--surface"]}}` +
  `footer div{max-width:1120px;margin:0 auto;padding:18px clamp(16px,4vw,40px);display:flex;flex-wrap:wrap;align-items:center;gap:10px 20px}` +
  `footer a{display:flex;align-items:center;gap:6px;color:${T["--text-secondary"]};text-decoration:none}footer .mark{font-size:15px}footer .rep{margin-left:auto}` +
  `.stacked{display:none}@media(max-width:${STACKED_MAX_WIDTH}px){.stacked{display:inline-flex}aside{max-width:none;position:static}}` +
  `@media(pointer:coarse){.desk{display:none}}`;

/** The heading: "How {title ?? slug} was made". */
export function readmeTitle(source: Pick<ReadmeSource, "title" | "slug">): string {
  return `How ${source.title ?? source.slug} was made`;
}

/** The Remix card: Claude first, every other agent as a button, then the prompt to select. */
function remixCard(source: ReadmeSource, page: string, shownPrompt: string | undefined): string {
  const apex = apexUrl("/");
  const [primary, ...others] = REMIX_AGENTS;
  const href = (id: string) => escapeHtml(remixAgentHref(apex, source.slug, id));
  const lede = shownPrompt
    ? "Open your AI with this page’s prompt. It builds its own version and publishes it on kept."
    : source.prompt?.trim()
      ? `${source.handle ? `@${escapeHtml(source.handle)}` : "The owner"} kept the prompt private. Your AI can still start from the page itself.`
      : "Your AI starts from the page itself. It builds its own version and publishes it on kept.";
  const buttons = others
    .map((agent) => `<a class="btn${agent.touch ? "" : " desk"}" href="${href(agent.id)}">${escapeHtml(agent.name)}</a>`)
    .join("");
  return (
    `<aside id="remix" aria-labelledby="rd-remix">` +
    `<div class="head"><span class="lbl">Remix</span><h2 id="rd-remix">Make one like it</h2><p class="lede">${lede}</p></div>` +
    `<a class="btn pri" href="${href(primary!.id)}">Open in ${escapeHtml(primary!.name)} &#8599;</a>` +
    `<div class="more">${buttons}</div>` +
    `<div class="any"><span class="lbl">Any other agent · click to select, then copy</span>` +
    `<pre class="sel">${escapeHtml(remixPrompt({ pageUrl: page, shownPrompt }))}</pre></div>` +
    `<p class="note">Your version gets its own link on kept and says it was remixed from this page.</p>` +
    `</aside>`
  );
}

/**
 * The whole document. Pure. Every stored value is escaped here; the README body
 * comes from `renderReadme`, which emits no raw HTML, image or script.
 *
 * Model and tool show only while "Made with" is on — the same switch the badge
 * obeys — and the prompt only while "Show the prompt" is. The Remix card shows
 * while `remixAllowed`; without it the article stands alone, centred.
 */
export function readmeDocument(source: ReadmeSource): string {
  const name = escapeHtml(source.title ?? source.slug);
  const title = escapeHtml(readmeTitle(source));
  const page = liveUrl(source.slug);
  const host = escapeHtml(new URL(page).host);
  const model = source.model?.trim() || null;
  const shownPrompt = (source.showPrompt && source.prompt?.trim()) || undefined;
  const remix = remixAllowed({ allowRemix: source.allowRemix, kept: true, model });
  const readme = source.readme?.trim() ? renderReadme(source.readme) : "";

  const chips: string[] = [];
  if (source.handle) {
    const initial = escapeHtml(source.handle.charAt(0).toUpperCase());
    chips.push(`<span class="chip who"><span class="av" aria-hidden="true">${initial}</span><b>@${escapeHtml(source.handle)}</b></span>`);
  }
  if (source.showMadeWith && model) chips.push(`<span class="chip">Made with <b>${escapeHtml(model)}</b></span>`);
  if (source.showMadeWith && source.tool?.trim()) chips.push(`<span class="chip">Using <b>${escapeHtml(source.tool.trim())}</b></span>`);
  if (source.sourceUrl) {
    chips.push(`<a class="chip" href="${escapeHtml(source.sourceUrl)}" rel="${LINK_REL}">Source &#8599;</a>`);
  }
  if (remix) chips.push(`<a class="chip go stacked" href="#remix">Remix ↓</a>`);

  const prompt = shownPrompt
    ? `<section class="prompt" aria-labelledby="rd-prompt"><h2 id="rd-prompt" class="lbl">The prompt</h2>` +
      `<blockquote class="said">${escapeHtml(shownPrompt)}</blockquote></section>`
    : "";
  const body = readme ? `<div class="rule"><span class="lbl">README</span></div><div class="md">${readme}</div>` : "";
  const report = apexUrl(`/report?url=${encodeURIComponent(`${page}/`)}`);

  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${title}</title><style>${STYLE}</style></head><body${remix ? "" : ` class="solo"`}>` +
    `<header><a class="back" href="/"><span aria-hidden="true">&#8249;</span><span>Back to ${name}</span></a>` +
    `<a class="mark" href="${escapeHtml(apexUrl("/"))}" aria-label="kept">kept</a></header>` +
    `<main><div class="top"><span class="lbl">${host} · How it was made</span><h1>${title}</h1>` +
    (chips.length > 0 ? `<div class="chips">${chips.join("")}</div>` : "") +
    `</div><div class="cols"><article>${prompt}${body}</article>` +
    (remix ? remixCard(source, page, shownPrompt) : "") +
    `</div></main>` +
    `<footer><div><a href="${escapeHtml(apexUrl("/"))}"><span class="lbl">Made on</span><span class="mark">kept</span></a>` +
    `<a class="rep lbl" href="${escapeHtml(report)}">Report this page</a></div></footer>` +
    `</body></html>`
  );
}

/**
 * Bring `sites/{siteId}/_kept/readme.html` in line with the row: written while
 * `readmePageExists`, deleted once it stops, untouched on a draft. Never throws
 * — see the header.
 */
export async function refreshReadmePage(siteId: string): Promise<void> {
  try {
    const source = await readReadmeSource(siteId);
    if (!source || source.expiresAt !== null) return;
    const key = readmeObjectKey(siteId);
    if (readmePageExists({ ...source, kept: true, model: source.model?.trim() || null })) {
      await r2Store().put(key, readmeDocument(source), PAGE_CONTENT_TYPE);
    } else {
      await r2Store().delete(key);
    }
  } catch (err) {
    console.error(
      `[kept] README page refresh failed for site ${siteId} — ${err instanceof Error ? err.message : String(err)}. The next refresh of this page rewrites it.`,
    );
  }
}
