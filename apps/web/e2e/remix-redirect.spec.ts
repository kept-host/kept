import { DRAFT_TTL_DAYS, REMIX_AGENTS, REMIX_PROMPT_MAX, remixPrompt } from "@kept/shared";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { eq } from "drizzle-orm";

import { db, schema } from "../lib/db";
import { liveUrl } from "../lib/publish/pipeline";

import { warmDb } from "./live-stack";
import { SKIP_LIVE_PUBLISH } from "./live-publish";
import { cleanup, newScope, seedKept } from "./owner-fixtures";

/**
 * `/remix/{slug}/{agent}` and `/drafts` — the E10 redesign's Remix redirects
 * (they replace the `/remix/{slug}` page). Control-plane only: the rows are
 * seeded straight into dev Postgres (`seedKept`, no manifest), so this spec
 * spends no KV write and asserts nothing about the edge.
 */
test.describe("/remix/{slug}/{agent} and /drafts", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(!!SKIP_LIVE_PUBLISH, String(SKIP_LIVE_PUBLISH));

  const scope = newScope();
  // Longer than the remix prompt's room, so the prompt has to cut it.
  const longPrompt = `Build a calm one-page portfolio. ${"Keep it warm and quiet. ".repeat(260)}`;
  let slug = "";
  let draftSlug = "";

  test.beforeAll(async () => {
    if (SKIP_LIVE_PUBLISH) return;
    await warmDb();
    const ownerId = crypto.randomUUID();
    const email = `e10-remix-${ownerId.slice(0, 8)}@kept-e10-remix.invalid`;
    await db.insert(schema.user).values({ id: ownerId, name: "E10 remix drill", email, emailVerified: true });
    await db.insert(schema.profiles).values({ id: ownerId, email, plan: "free" });
    scope.userIds.push(ownerId);

    const [kept] = await seedKept(scope, ownerId, 1);
    const [draft] = await seedKept(scope, ownerId, 1, {
      expiresAt: new Date(Date.now() + DRAFT_TTL_DAYS * 86_400_000),
    });
    slug = kept!.slug;
    draftSlug = draft!.slug;
    const provenance = { model: "claude-opus-4", prompt: longPrompt, showPrompt: true };
    await db.update(schema.sites).set(provenance).where(eq(schema.sites.id, kept!.siteId));
    await db.update(schema.sites).set({ ...provenance, allowRemix: true }).where(eq(schema.sites.id, draft!.siteId));
    console.log(`[remix] seeded kept ${slug}, draft ${draftSlug}`);
  });

  test.afterAll(async () => {
    if (SKIP_LIVE_PUBLISH) return;
    await cleanup(scope);
  });

  async function setSite(values: Partial<typeof schema.sites.$inferInsert>) {
    await db.update(schema.sites).set(values).where(eq(schema.sites.slug, slug));
  }

  async function redirectOf(request: APIRequestContext, path: string): Promise<{ status: number; location?: string }> {
    const res = await request.get(path, { maxRedirects: 0 });
    console.log(`[remix] GET ${path} → ${res.status()} ${res.headers()["location"]?.slice(0, 80) ?? ""}`);
    return { status: res.status(), location: res.headers()["location"] };
  }

  test("every agent: a 302 to its own URL with the shown prompt and the page link", async ({ request }) => {
    const expected = remixPrompt({ pageUrl: liveUrl(slug), shownPrompt: longPrompt });
    expect(expected.length).toBeLessThanOrEqual(REMIX_PROMPT_MAX);
    expect(expected).toContain(`remix_of: "${slug}"`);
    expect(expected).toContain("(https://kept.host/agents)");
    expect(expected).toContain("Build a calm one-page portfolio.");

    const prefixes: Record<string, [string, string]> = {
      claude: ["https://claude.ai/new?", "q"],
      chatgpt: ["https://chatgpt.com/?", "q"],
      cursor: ["https://cursor.com/link/prompt?", "text"],
      "claude-code": ["claude-cli://open?", "q"],
    };
    expect(Object.keys(prefixes).sort()).toEqual(REMIX_AGENTS.map((agent) => agent.id).sort());
    for (const agent of REMIX_AGENTS) {
      const { status, location } = await redirectOf(request, `/remix/${slug}/${agent.id}`);
      expect(status, agent.id).toBe(302);
      const [prefix, param] = prefixes[agent.id]!;
      expect(location!.startsWith(prefix), `${agent.id} → ${location}`).toBe(true);
      expect(new URLSearchParams(location!.slice(prefix.length)).get(param), agent.id).toBe(expected);
    }
  });

  test("show_prompt off → the page link alone; the remix stays", async ({ request }) => {
    await setSite({ showPrompt: false });
    const { status, location } = await redirectOf(request, `/remix/${slug}/claude`);
    expect(status).toBe(302);
    const q = new URL(location!).searchParams.get("q");
    expect(q).toBe(remixPrompt({ pageUrl: liveUrl(slug) }));
    expect(q).not.toContain("Build a calm one-page portfolio.");
  });

  test("an unknown agent, no agent, remix off and a draft are 404s", async ({ request }) => {
    expect((await redirectOf(request, `/remix/${slug}/gemini`)).status).toBe(404);
    expect((await redirectOf(request, `/remix/${slug}`)).status).toBe(404);
    expect((await redirectOf(request, `/remix/${draftSlug}/claude`)).status).toBe(404);
    await setSite({ allowRemix: false });
    expect((await redirectOf(request, `/remix/${slug}/claude`)).status).toBe(404);
  });

  test("/drafts renders", async ({ page }) => {
    const res = await page.goto("/drafts");
    expect(res?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: `Drafts last ${DRAFT_TTL_DAYS} days.` }),
    ).toBeVisible();
    await expect(page.getByText("The person who published this has the link to keep it.")).toBeVisible();
  });
});
