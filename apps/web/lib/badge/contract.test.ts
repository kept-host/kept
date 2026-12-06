/**
 * E10 task 001 — the badge contract in `@kept/shared` (./badge, ./kv-manifest).
 *
 * Lives in `apps/web` because `packages/shared` has no test runner (precedent:
 * `lib/agents/contract.test.ts`). Pure: no store is touched. Real code, no mocks.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import {
  BADGE_MAX_BYTES,
  BADGE_STYLES,
  BADGE_TOKENS,
  KEPT_REMIX_PATH,
  KEPT_REPORT_PATH,
  PROVENANCE_LIMITS,
  REMIX_AGENTS,
  SLUG_MAX_LENGTH,
  badgeDataSchema,
  isRedirectManifest,
  kvEntrySchema,
  kvManifestSchema,
  readmePageExists,
  remixAgent,
  remixAgentHref,
  remixAllowed,
  remixShortPrompt,
  renderBadge,
  type BadgeData,
} from "@kept/shared";

const APEX = "https://kept.host";
const SLUG = "recipe-notes";
const CTX = { apexOrigin: APEX, pageOrigin: `https://${SLUG}.kept.host`, slug: SLUG };
const XSS = `"><script>alert(1)</script>`;

const bytes = (html: string) => new TextEncoder().encode(html).length;

/** The shadow root's content, without the light-DOM fallback line. */
function shadow(html: string): string {
  return html.slice(html.indexOf("<template"), html.indexOf("</template>"));
}

test("BadgeData: the PRD D3 shape, and nothing else", () => {
  assert.deepEqual(BADGE_STYLES, ["standard", "minimal"]);
  assert.equal(BADGE_MAX_BYTES, 4096);
  const full: BadgeData = {
    variant: "kept",
    style: "minimal",
    model: "claude-opus-4-7",
    tool: "Claude Code",
    readme: true,
    remix: true,
    refCode: "arun",
    handle: "arun",
  };
  assert.deepEqual(badgeDataSchema.parse(full), full);
  assert.deepEqual(badgeDataSchema.parse({ variant: "draft", style: "standard" }), {
    variant: "draft",
    style: "standard",
  });
  assert.equal(badgeDataSchema.safeParse({ ...full, readme: false }).success, false, "readme is `true` or absent");
  assert.equal(badgeDataSchema.safeParse({ ...full, variant: "expired" }).success, false);
  assert.equal(
    badgeDataSchema.safeParse({ ...full, model: "m".repeat(PROVENANCE_LIMITS.model + 1) }).success,
    false,
  );
  assert.equal(badgeDataSchema.safeParse({ ...full, tool: "t".repeat(PROVENANCE_LIMITS.tool + 1) }).success, false);
});

test("draft: grey dot, 'DRAFT | kept', what a draft is, /drafts and Report — no claim URL, token or countdown (D4)", () => {
  const { html, badgeHash } = renderBadge({ variant: "draft", style: "standard" }, CTX);
  console.log(`[badge] draft ${bytes(html)} bytes, hash ${badgeHash}`);
  assert.match(html, /^<kept-badge><template shadowrootmode="open"><style>/);
  assert.match(html, /<\/kept-badge>$/);
  const inner = shadow(html);
  assert.ok(inner.includes(`<details><summary class="s"><i class="d dg"></i><i class="u">DRAFT</i>`));
  assert.ok(inner.includes("A draft on kept"));
  assert.ok(inner.includes(`href="${APEX}/drafts"`));
  assert.ok(inner.includes(`href="/${KEPT_REPORT_PATH}">REPORT THIS PAGE</a>`));
  for (const banned of ["/keep/", "/p/", "claim", "kpt_", "token", "days left", "?ref=", "/remix", "_kept/readme"]) {
    assert.ok(!html.includes(banned), `draft badge contains ${banned}`);
  }
  // No token-shaped run: nothing 20+ characters of base64url outside the styles.
  assert.doesNotMatch(html.replace(/<style>.*?<\/style>/, ""), /[A-Za-z0-9_-]{20,}/);
  assert.match(badgeHash, /^[0-9a-f]{8}$/);
});

test("kept standard: the pill credits the model; the panel has creator, credit, Remix, How it was made, Report, Made on kept", () => {
  const { html } = renderBadge(
    {
      variant: "kept",
      style: "standard",
      model: "Claude Opus 5.5",
      tool: "Claude Code",
      readme: true,
      remix: true,
      refCode: "arun",
      handle: "arun",
    },
    CTX,
  );
  const inner = shadow(html);
  const summaryEnd = inner.indexOf("</summary>");
  assert.ok(inner.slice(0, summaryEnd).includes(`<i class="t">Made with Claude Opus 5.5</i>`), "the pill credits the model");
  const order = [
    "@arun</b>",
    "Made with <i>Claude Opus 5.5</i> · Claude Code",
    "Remix this page",
    `href="/${KEPT_REMIX_PATH}/claude"`,
    `href="/${KEPT_REMIX_PATH}/chatgpt"`,
    `<a class="x" href="/${KEPT_REMIX_PATH}/cursor"`,
    `<a class="x" href="/${KEPT_REMIX_PATH}/claude-code"`,
    `Make a page like ${CTX.pageOrigin} — how it was made: ${SLUG}.kept.host/_kept/readme. Publish it with kept (kept.host/agents), remix_of: &quot;${SLUG}&quot;.`,
    `href="/_kept/readme">How it was made</a>`,
    `href="/${KEPT_REPORT_PATH}">REPORT</a>`,
    `href="${APEX}/?ref=arun"`,
  ].map((needle) => {
    const at = inner.indexOf(needle);
    assert.ok(at > summaryEnd, `missing from the panel: ${needle}`);
    return at;
  });
  assert.deepEqual([...order].sort((a, b) => a - b), order, "in the design's order");
  assert.ok(inner.includes(`class="z"`) && html.includes("user-select:all"), "the tap-to-select prompt");
  assert.ok(html.includes("@media(pointer:coarse)") && html.includes(".x{display:none}"), "desktop agents hide on touch");
  assert.ok(!html.includes("<slot"), "no slot: the light-DOM fallback never renders beside the shadow root");
});

test("kept standard: by @handle in the pill when there is no model", () => {
  const inner = shadow(renderBadge({ variant: "kept", style: "standard", refCode: "arun", handle: "arun" }, CTX).html);
  assert.ok(inner.includes(`<i class="t">by @arun</i></summary>`));
});

test("kept with only the always-on items: the mark, Report and Made on kept", () => {
  const { html } = renderBadge({ variant: "kept", style: "standard" }, CTX);
  const inner = shadow(html);
  assert.ok(inner.includes(`href="${APEX}/">MADE ON`));
  assert.ok(inner.includes(`<i class="d"></i><b class="w">kept</b></summary>`), "the pill is the mark alone");
  for (const absent of ["by @", "Made with", "_kept/readme", "/remix", "?ref=", `class="t"`]) {
    assert.ok(!inner.includes(absent), `unexpected ${absent}`);
  }
});

test("kept minimal: just the mark; it opens to the same contents as standard (Q13)", () => {
  const data: BadgeData = { variant: "kept", style: "minimal", model: "gpt", remix: true, readme: true, refCode: "arun", handle: "arun" };
  const minimal = shadow(renderBadge(data, CTX).html);
  const standard = shadow(renderBadge({ ...data, style: "standard" }, CTX).html);
  assert.ok(minimal.includes(`<summary class="s n"><i class="d"></i><b class="w">kept</b></summary>`));
  const panel = (inner: string) => inner.slice(inner.indexOf("</summary>"));
  assert.equal(panel(minimal), panel(standard));
});

test("the shadow styles carry D2's isolation, system fonts and the phone sizing", () => {
  const { html } = renderBadge({ variant: "kept", style: "standard" }, CTX);
  for (const rule of [
    ":host{all:initial;position:fixed;",
    "right:16px;bottom:16px;",
    "z-index:2147483647",
    "font:14px/1.4 system-ui,sans-serif",
    "ui-monospace,Menlo,monospace",
    "@media(pointer:coarse){:host{right:12px;bottom:12px}.s{height:40px}",
    ".r,.q a{min-height:44px}",
  ]) {
    assert.ok(html.includes(rule), `missing ${rule}`);
  }
  assert.ok(!/<script/i.test(html), "no script, ever (D2)");
});

test("every interpolated string is HTML-escaped (model, tool, handle, refCode, slug)", () => {
  const { html } = renderBadge(
    { variant: "kept", style: "standard", model: XSS, tool: XSS, readme: true, remix: true, refCode: XSS, handle: XSS },
    { ...CTX, slug: XSS },
  );
  assert.ok(!html.includes("<script"), "a script tag got through");
  assert.ok(!html.includes(`"><script`), "an attribute was broken out of");
  assert.ok(html.includes("Made with <i>&quot;&gt;&lt;script&gt;alert(1)"), "escaped (and cut to its byte budget)");
  assert.ok(html.includes("@&quot;&gt;&lt;script&gt;"));
  const quotes = renderBadge({ variant: "kept", style: "standard", model: `a'b&c` }, CTX).html;
  assert.ok(quotes.includes("Made with a&#39;b&amp;c"));
});

test("a long credit is cut, never mid-entity, with an ellipsis", () => {
  const model = "claude-" + "x".repeat(PROVENANCE_LIMITS.model - 7);
  const inner = shadow(renderBadge({ variant: "kept", style: "standard", model }, CTX).html);
  assert.match(inner, /<i class="t">Made with claude-x+…<\/i>/);
  const amps = shadow(renderBadge({ variant: "kept", style: "standard", model: "&".repeat(40) }, CTX).html);
  assert.match(amps, /<i class="t">Made with (&amp;)+…<\/i>/);
});

test("the largest badge, every field at its cap and worst-case escaping, fits BADGE_MAX_BYTES", () => {
  const longSlug = "a".repeat(SLUG_MAX_LENGTH);
  // As long as the longer real apex (`kept-dev.xyz`, 12 characters), so the bound holds on dev too.
  const domain = "kept-xxx.xyz";
  const ctx = { apexOrigin: `https://${domain}`, pageOrigin: `https://${longSlug}.${domain}`, slug: longSlug };
  const sizes = BADGE_STYLES.map((style) => {
    const { html } = renderBadge(
      {
        variant: "kept",
        style,
        model: `"`.repeat(PROVENANCE_LIMITS.model), // 6 bytes each once escaped
        tool: `"`.repeat(PROVENANCE_LIMITS.tool),
        readme: true,
        remix: true,
        refCode: "z".repeat(SLUG_MAX_LENGTH),
        handle: "h".repeat(SLUG_MAX_LENGTH),
      },
      ctx,
    );
    return bytes(html);
  });
  const draft = bytes(renderBadge({ variant: "draft", style: "standard" }, ctx).html);
  console.log(`[badge] largest standard ${sizes[0]} B, minimal ${sizes[1]} B, draft ${draft} B (cap ${BADGE_MAX_BYTES})`);
  for (const size of [...sizes, draft]) assert.ok(size <= BADGE_MAX_BYTES, `${size} > ${BADGE_MAX_BYTES}`);
});

test("remixShortPrompt: the page, its How it was made page, the production agents link and remix_of", () => {
  assert.equal(
    remixShortPrompt("https://miso-ramen.kept-dev.xyz/", "miso-ramen"),
    `Make a page like https://miso-ramen.kept-dev.xyz — how it was made: miso-ramen.kept-dev.xyz/_kept/readme. ` +
      `Publish it with kept (kept.host/agents), remix_of: "miso-ramen".`,
  );
});

test("REMIX_AGENTS: the four agents, their prefill URLs, and which hide on touch", () => {
  assert.deepEqual(
    REMIX_AGENTS.map((agent) => [agent.id, agent.touch, agent.url("a b&c")]),
    [
      ["claude", true, "https://claude.ai/new?q=a%20b%26c"],
      ["chatgpt", true, "https://chatgpt.com/?q=a%20b%26c"],
      ["cursor", false, "https://cursor.com/link/prompt?text=a%20b%26c"],
      ["claude-code", false, "claude-cli://open?q=a%20b%26c"],
    ],
  );
  assert.equal(remixAgent("claude")?.name, "Claude");
  assert.equal(remixAgent("gemini"), undefined);
  assert.equal(remixAgentHref("https://kept.host/", "my page", "cursor"), "https://kept.host/remix/my%20page/cursor");
});

test("readmePageExists: a kept page with a README, a shown prompt or remix on", () => {
  const none = { kept: true, readme: null, prompt: null, showPrompt: false, allowRemix: null, model: null };
  assert.equal(readmePageExists(none), false);
  assert.equal(readmePageExists({ ...none, readme: "# hi" }), true);
  assert.equal(readmePageExists({ ...none, readme: " \n" }), false);
  assert.equal(readmePageExists({ ...none, prompt: "p", showPrompt: true }), true);
  assert.equal(readmePageExists({ ...none, prompt: "p" }), false, "a private prompt alone");
  assert.equal(readmePageExists({ ...none, model: "claude" }), true, "remix on by the default rule");
  assert.equal(readmePageExists({ ...none, model: "claude", allowRemix: false }), false);
  assert.equal(readmePageExists({ ...none, readme: "# hi", kept: false }), false, "never a draft");
});

test("badgeHash is deterministic and changes with the markup (Risk 1's composite ETag)", () => {
  const a = renderBadge({ variant: "kept", style: "standard", model: "x" }, CTX);
  assert.equal(renderBadge({ variant: "kept", style: "standard", model: "x" }, CTX).badgeHash, a.badgeHash);
  assert.notEqual(renderBadge({ variant: "kept", style: "standard", model: "y" }, CTX).badgeHash, a.badgeHash);
  assert.notEqual(renderBadge({ variant: "draft", style: "standard" }, CTX).badgeHash, a.badgeHash);
});

test("BADGE_TOKENS equal the light tokens in globals.css (Q11 drift check)", () => {
  const css = readFileSync(resolve(import.meta.dirname, "../../app/globals.css"), "utf8");
  const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
  for (const [name, value] of Object.entries(BADGE_TOKENS)) {
    const match = new RegExp(`\\s${name}:\\s*([^;]+);`).exec(root);
    assert.ok(match, `${name} is not in globals.css's :root`);
    assert.equal(match[1]!.trim().toLowerCase(), value.toLowerCase(), `${name} drifted`);
  }
});

test("badge colours exist only as BADGE_TOKENS — no other hex in badge.ts", () => {
  const source = readFileSync(resolve(import.meta.dirname, "../../../../packages/shared/src/badge.ts"), "utf8");
  const tokens = source.slice(source.indexOf("export const BADGE_TOKENS"), source.indexOf("} as const;", source.indexOf("export const BADGE_TOKENS")));
  const outside = source.replace(tokens, "").match(/#[0-9a-f]{3,8}\b/gi) ?? [];
  assert.deepEqual(outside, []);
});

test("remixAllowed: the D8 default rule (Q12)", () => {
  assert.equal(remixAllowed({ allowRemix: null, kept: true, model: "claude" }), true);
  assert.equal(remixAllowed({ allowRemix: null, kept: true, model: null }), false);
  assert.equal(remixAllowed({ allowRemix: false, kept: true, model: "claude" }), false);
  assert.equal(remixAllowed({ allowRemix: true, kept: true, model: null }), true);
  assert.equal(remixAllowed({ allowRemix: true, kept: false, model: "claude" }), false, "never a draft");
});

test("the manifest: a page with or without a badge, a redirect, and the union between them (Q1)", () => {
  const legacy = {
    siteId: "s",
    versionId: "v",
    status: "live" as const,
    region: "auto" as const,
    ownerId: null,
    updatedAt: 1,
  };
  assert.deepEqual(kvManifestSchema.parse(legacy), legacy, "a pre-E10 manifest still parses unchanged");
  const withBadge = { ...legacy, badge: { variant: "kept" as const, style: "standard" as const, remix: true as const } };
  assert.deepEqual(kvManifestSchema.parse(withBadge), withBadge);

  const page = kvEntrySchema.parse(withBadge);
  assert.equal(isRedirectManifest(page), false);
  assert.deepEqual(page, withBadge);

  const redirect = kvEntrySchema.parse({ redirectTo: "arun", updatedAt: 2 });
  assert.equal(isRedirectManifest(redirect), true);
  assert.deepEqual(redirect, { redirectTo: "arun", updatedAt: 2 });
  assert.equal(kvManifestSchema.safeParse({ redirectTo: "arun", updatedAt: 2 }).success, false);
  assert.equal(kvEntrySchema.safeParse({ updatedAt: 2 }).success, false);
});
