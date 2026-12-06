import { remixAgent, remixPrompt } from "@kept/shared";
import { notFound } from "next/navigation";

import { remixPageData } from "@/lib/remix/read";

/**
 * `GET /remix/{slug}/{agent}` (apex, public, open and closed alike) — the E10
 * redesign's Remix links, from the badge (through the page's
 * `/_kept/remix/{agent}`), the "How it was made" page and the studio. A 302 to
 * the agent with the remix prompt prefilled: the shown prompt and the page link
 * when the owner shows the prompt, else the page link alone (`remixPageData`
 * keeps those privacy rules). Kept here, not in the badge, so an agent's link
 * format can change without re-syncing a page.
 *
 * An unknown agent, an unknown slug, a draft, a non-live page and a page whose
 * owner turned remix off are the 404 alike. `/remix/{slug}` alone has no route.
 * No click logging (E15 D6).
 */
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ slug: string; agent: string }> };

export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const { slug, agent: agentId } = await params;
  const agent = remixAgent(agentId);
  if (!agent) notFound();
  const data = await remixPageData(slug);
  if (!data) notFound();

  return new Response(null, {
    status: 302,
    headers: {
      Location: agent.url(remixPrompt({ pageUrl: data.pageUrl, shownPrompt: data.shownPrompt })),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
