// @kept/shared — Remix: the agents a kept page can be remixed in (E10 redesign).
//
// ONE list, used by the badge (`./badge`), the "How it was made" page
// (`apps/web/lib/readme/page.ts`), the redirect route
// (`apps/web/app/(marketing)/remix/[slug]/[agent]/route.ts`) and the studio.
// Every surface links `{apex}/remix/{slug}/{agent}`; only the route builds the
// agent's own URL, so a link format can change without re-syncing a page.
//
// ⚠️ PURE AND WORKER-SAFE: no Node or DOM APIs — the Worker renders the badge.

export interface RemixAgent {
  /** The last path segment of `/remix/{slug}/{agent}`. */
  id: string;
  name: string;
  /** Where it opens, in the badge's mono sub-label. */
  sub: string;
  /** One or two characters in the agent's square. */
  glyph: string;
  /** The square's colours: the accent, the sunken grey, or dark. */
  tone: "accent" | "plain" | "dark";
  /** False for a desktop app — its row hides on touch screens. */
  touch: boolean;
  /** The agent's URL that opens with `prompt` prefilled. */
  url: (prompt: string) => string;
}

const q = encodeURIComponent;

/**
 * Prefill parameters, checked against each vendor's docs (2026-12-06):
 * Cursor `cursor.com/link/prompt?text=` (cursor.com/docs/reference/deeplinks),
 * Claude Code `claude-cli://open?q=` (code.claude.com/docs/en/deep-links; at
 * most 5,000 characters — `REMIX_PROMPT_MAX` is 4,000).
 */
export const REMIX_AGENTS: readonly RemixAgent[] = [
  { id: "claude", name: "Claude", sub: "claude.ai", glyph: "C", tone: "accent", touch: true, url: (p) => `https://claude.ai/new?q=${q(p)}` },
  { id: "chatgpt", name: "ChatGPT", sub: "chatgpt.com", glyph: "G", tone: "plain", touch: true, url: (p) => `https://chatgpt.com/?q=${q(p)}` },
  { id: "cursor", name: "Cursor", sub: "cursor app", glyph: "Cu", tone: "plain", touch: false, url: (p) => `https://cursor.com/link/prompt?text=${q(p)}` },
  { id: "claude-code", name: "Claude Code", sub: "your terminal", glyph: ">_", tone: "dark", touch: false, url: (p) => `claude-cli://open?q=${q(p)}` },
];

/** The agent behind a `/remix/{slug}/{agent}` segment, or `undefined`. */
export function remixAgent(id: string): RemixAgent | undefined {
  return REMIX_AGENTS.find((agent) => agent.id === id);
}

/** `{apex}/remix/{slug}/{agent}` — the link every Remix surface uses. */
export function remixAgentHref(apexOrigin: string, slug: string, agentId: string): string {
  return `${apexOrigin.replace(/\/+$/, "")}/remix/${encodeURIComponent(slug)}/${agentId}`;
}
