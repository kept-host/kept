import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";

import { closeDb, db, schema } from "../lib/db";
import { ensureProfile } from "../lib/db/queries/profile";

import { LIVE_STACK_TIMEOUT, warmDb } from "./live-stack";
import { cleanup, hydrated, newScope, seedKept, signInAs, SKIP_OWNER_UI } from "./owner-fixtures";

/**
 * The getting-started card on the Pages home — E10 (PRD §5.3, §9), from
 * `kept Getting Started.dc.html` (`kept Creator Loop.dc.html` artboards 23–25):
 * the next step open with its own button, the rest waiting; the one-time
 * "kept is yours" line; × hides it with Undo.
 *
 * Each tick is read from real rows: a kept page (`seedKept` — a real `sites`
 * row with no manifest, so 0 KV writes), the profile's handle, and one verified
 * referral from a second real account. The handle and the referral are written
 * straight to Postgres: this spec is about the card, and the routes that write
 * them have their own specs (`handles.spec.ts`, `profile-referrals.spec.ts`).
 *
 * Dismissal and the finished line are the viewer's `localStorage`, so they
 * survive a reload in the same browser and nothing else.
 *
 * 0 KV writes. SKIPS without dev credentials.
 */
const scope = newScope();
const DAY = 24 * 60 * 60 * 1000;

test.describe("getting-started card", () => {
  test.skip(!!SKIP_OWNER_UI, String(SKIP_OWNER_UI));
  test.describe.configure({ mode: "serial", timeout: LIVE_STACK_TIMEOUT });
  test.beforeAll(warmDb);
  test.afterAll(async () => {
    await cleanup(scope);
    await closeDb();
  });

  test("0 of 3: a draft only — the first step is open with its own button", async ({ page, baseURL }) => {
    const { userId } = await signInAs(page, baseURL!, scope);
    await seedKept(scope, userId, 1, { expiresAt: new Date(Date.now() + 5 * DAY) });

    await page.goto("/dashboard");
    await hydrated(page);
    const card = page.getByTestId("getting-started");
    await expect(card).toBeVisible();
    await expect(card).toContainText("Getting started · 0 of 3");
    await expect(card.getByRole("heading", { name: "Make kept yours" })).toBeVisible();
    for (const id of ["kept", "handle", "referral"]) {
      await expect(card.getByTestId(`getting-started-${id}`)).toHaveAttribute("data-done", "false");
    }
    const kept = card.getByTestId("getting-started-kept");
    await expect(kept).toContainText("Keep a draft and its link works for good.");
    await expect(kept.getByRole("link", { name: "Pick a draft" })).toHaveAttribute("href", "/dashboard?tab=drafts");
    // The rest wait as plain rows that link to where they are done.
    await expect(card.getByTestId("getting-started-handle").getByRole("link")).toHaveAttribute(
      "href",
      "/settings?section=profile",
    );
    await expect(card.getByTestId("getting-started-referral").getByRole("link")).toHaveAttribute("href", "/referrals");
  });

  test("1 → 2 → 3 of 3 from live data, then the one-time 'kept is yours' line", async ({
    page,
    browser,
    baseURL,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { userId } = await signInAs(page, baseURL!, scope);
    await seedKept(scope, userId, 1);

    await page.goto("/dashboard");
    await hydrated(page);
    const card = page.getByTestId("getting-started");
    await expect(card).toContainText("Getting started · 1 of 3");
    await expect(card.getByRole("heading", { name: "Nice — two to go" })).toBeVisible();
    await expect(card.getByTestId("getting-started-kept")).toHaveAttribute("data-done", "true");
    await expect(card.getByTestId("getting-started-kept")).toContainText("KEPT 1");
    const claim = card.getByTestId("getting-started-handle").getByRole("link", { name: "Claim handle" });
    await expect(claim).toHaveAttribute("href", "/settings?section=profile");

    // The handle step's button opens Settings on Profile.
    await claim.click();
    await expect(page.getByTestId("settings-section-profile")).toBeVisible();

    const handle = `gs${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
    await db.update(schema.profiles).set({ handle }).where(eq(schema.profiles.id, userId));
    await page.goto("/dashboard");
    await hydrated(page);
    await expect(card).toContainText("Getting started · 2 of 3");
    await expect(card.getByRole("heading", { name: "One step left" })).toBeVisible();
    await expect(card.getByTestId("getting-started-handle")).toHaveAttribute("data-done", "true");
    await expect(card.getByTestId("getting-started-handle")).toContainText(`@${handle.toUpperCase()}`);
    await expect(card.getByTestId("getting-started-referral")).toHaveAttribute("data-done", "false");

    // The referral step's button copies the link, which carries the handle.
    const copy = card.getByTestId("getting-started-copy");
    await expect(copy).toHaveText("Copy link");
    await copy.click();
    await expect(copy).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/\\?ref=${handle}$`));

    // A second real account, referred by the first and verified.
    const other = await browser.newPage();
    try {
      const referred = await signInAs(other, baseURL!, scope);
      await ensureProfile({ userId: referred.userId, email: referred.email });
      await db
        .insert(schema.referrals)
        .values({ referredId: referred.userId, referrerId: userId, verifiedAt: new Date() });
    } finally {
      await other.close();
    }

    await page.goto("/dashboard");
    await hydrated(page);
    await expect(page.getByTestId("getting-started")).toHaveCount(0);
    const finished = page.getByTestId("getting-started-finished");
    await expect(finished).toContainText("kept is yours.");
    await expect(finished).toContainText("All three done. This card won’t come back.");

    // One time only.
    await page.reload();
    await hydrated(page);
    await expect(page.getByTestId("kept-wall")).toBeVisible();
    await expect(page.getByTestId("getting-started-finished")).toHaveCount(0);
    await expect(page.getByTestId("getting-started")).toHaveCount(0);
  });

  test("× hides it with Undo, and it stays hidden after a reload in the same browser", async ({ page, baseURL }) => {
    const { userId } = await signInAs(page, baseURL!, scope);
    await seedKept(scope, userId, 1);

    await page.goto("/dashboard");
    await hydrated(page);
    const card = page.getByTestId("getting-started");
    const hidden = page.getByTestId("getting-started-hidden");
    await expect(card).toBeVisible();

    await card.getByRole("button", { name: "Hide getting started" }).click();
    await expect(card).toHaveCount(0);
    await expect(hidden).toContainText("Hidden. The steps stay in Settings → Profile and Referrals.");
    await hidden.getByRole("button", { name: "UNDO" }).click();
    await expect(card).toBeVisible();
    await expect(hidden).toHaveCount(0);

    await card.getByRole("button", { name: "Hide getting started" }).click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await hydrated(page);
    await expect(page.getByTestId("kept-wall")).toBeVisible();
    await expect(page.getByTestId("getting-started")).toHaveCount(0);
    await expect(hidden).toHaveCount(0);

    // Storage cleared (a private window, a cleared site): it renders again.
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await hydrated(page);
    await expect(page.getByTestId("getting-started")).toBeVisible();
  });
});
