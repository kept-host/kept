/**
 * The one read behind `/remix/{slug}/{agent}` (E10 D7, D8, AC12): a public,
 * unscoped look-up by slug, so it selects only what the remix prompt needs.
 *
 * `null` unless the page is KEPT, `live` and `remixAllowed` — a draft, a page
 * whose owner turned remix off, a removed, archived or restricted page and an
 * unknown slug all 404 alike. The prompt is returned only when the owner shows
 * it (`show_prompt`).
 */
import { remixAllowed } from "@kept/shared";
import { and, eq, isNull } from "drizzle-orm";

import { db } from "../db";
import { sites } from "../db/schema";
import { liveUrl } from "../publish/pipeline";

export interface RemixPageData {
  shownPrompt?: string;
  /** `https://{slug}.{servingBaseDomain()}` — configuration, never the request. */
  pageUrl: string;
}

export async function remixPageData(slug: string): Promise<RemixPageData | null> {
  const [row] = await db
    .select({
      slug: sites.slug,
      model: sites.model,
      prompt: sites.prompt,
      showPrompt: sites.showPrompt,
      allowRemix: sites.allowRemix,
    })
    .from(sites)
    .where(and(eq(sites.slug, slug), eq(sites.status, "live"), isNull(sites.expiresAt)))
    .limit(1);

  if (!row || !remixAllowed({ allowRemix: row.allowRemix, kept: true, model: row.model })) return null;

  return {
    ...(row.showPrompt && row.prompt?.trim() ? { shownPrompt: row.prompt } : {}),
    pageUrl: liveUrl(row.slug),
  };
}
