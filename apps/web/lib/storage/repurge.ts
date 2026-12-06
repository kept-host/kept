/**
 * The `repurge` job (E07 §6.14, AC26, AC35): replay every `pending_purges` row
 * that is due — the second purges a restart lost, the first purges Cloudflare
 * refused, and the manifest syncs whose KV write failed.
 *
 * A row that names a site is re-synced FIRST (`syncManifestForReplay`), so the
 * edge converges on the row as it stands now — not on whatever state the failed
 * write was carrying — and then its own batch is purged. That sync is a fresh KV
 * write, which owes its own delayed second purge of the site's whole set, so the
 * row is kept for exactly that (`owePurgeOnly`, the batch ∪ the set) instead of
 * deleted. Only the first batch of a sync names the site (`purgeOwedUrls`), so
 * one failed sync is one re-sync however many batches it owed. A row with no
 * site and no URLs may be an owed HANDLE write (E10, `lib/handles/handle.ts`):
 * it is replayed as `syncHandleEdge(slug)` first, and when that wrote, the
 * write's own purge ledger owes what is left, so the row is done. A row that names no site is a purge:
 * deleted once it lands, unless the KV write it follows is too recent for one
 * purge to be enough (then it waits until it is).
 *
 * Failures count against `REPURGE_MAX_ATTEMPTS`; a row that uses them stays in
 * the table, is never selected again, and is reported in ONE admin alert per
 * run (`alert` in the counts: `null` when nothing gave up). Batched, bounded by
 * `JOB_DEADLINE_SECONDS`, and idempotent: every row it touches leaves the due
 * set (deleted, or due later), so a second run right after the first finds
 * nothing.
 */
import {
  JOB_DEADLINE_SECONDS,
  REPURGE_BATCH_SIZE,
  REPURGE_MAX_ATTEMPTS,
} from "@kept/shared";

import {
  currentVersionPaths,
  deferPendingPurges,
  deletePendingPurge,
  duePendingPurges,
  owePurgeOnly,
  recordPendingPurgeFailure,
  type PendingPurge,
} from "../db/queries/manifest-sync";
import { sendAdminAlert, type AdminAlertOutcome } from "../email/admin-alert";
import { syncHandleEdge } from "../handles/handle";
import { refreshReadmePage } from "../readme/page";
import { MS_PER_SECOND } from "../sites/display";
import { withJobRun } from "../visits/sync";

import { KV_REPURGE_DELAY_MS, setPurgeUrls, slugPurgeUrls, syncManifestForReplay } from "./manifest";
import { purgeUrls } from "./purge";

export type ReplayOutcome = "synced" | "purged" | "deferred" | "failed" | "gave_up";

export type RepurgeCounts = Record<ReplayOutcome, number> & { alert: AdminAlertOutcome | null };

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** `siteId`'s current file set under `slug`, from `site_version_files` (never R2). */
async function servedUrls(siteId: string, slug: string): Promise<string[]> {
  return setPurgeUrls(slug, await currentVersionPaths(siteId));
}

/**
 * The row's URLs, or — recorded without them — the site's current set under the
 * row's slug (the old name, for a rename), or the slug's root forms when the
 * row names no site.
 */
async function urlsOf(row: PendingPurge): Promise<string[]> {
  const urls = row.urls as string[];
  if (urls.length > 0 || row.slug === "") return urls;
  return row.siteId ? servedUrls(row.siteId, row.slug) : slugPurgeUrls(row.slug);
}

/** One more failed attempt: retried after the propagation window, or given up. */
async function failed(row: PendingPurge, error: string): Promise<ReplayOutcome> {
  console.error(`[kept] repurge: replay of slug "${row.slug}" (row ${row.id}) failed — ${error}`);
  const attempts = await recordPendingPurgeFailure(
    row.id,
    error,
    new Date(Date.now() + KV_REPURGE_DELAY_MS),
  );
  return attempts >= REPURGE_MAX_ATTEMPTS ? "gave_up" : "failed";
}

/** Replay one due row. Never throws: a failure is counted on the row. */
export async function replayPendingPurge(row: PendingPurge): Promise<ReplayOutcome> {
  try {
    const urls = await urlsOf(row);
    let owed: string[] | null = null;

    if (!row.siteId && (row.urls as string[]).length === 0 && row.slug !== "") {
      const handle = await syncHandleEdge(row.slug);
      if (!handle.ok) return await failed(row, `handle: ${handle.error}`);
      if (handle.outcome !== "none") {
        await deletePendingPurge(row.id);
        return "synced";
      }
    }

    if (row.siteId) {
      // An owner-wide re-sync or the backfill may change what the "How it was
      // made" page shows (the handle) or whether it exists; never throws.
      await refreshReadmePage(row.siteId);
      const synced = await syncManifestForReplay(row.siteId);
      if (!synced.ok) return await failed(row, `sync: ${synced.error}`);
      if (synced.slug !== undefined) {
        owed = [...new Set([...urls, ...(await servedUrls(row.siteId, synced.slug))])];
      }
    }

    const purged = await purgeUrls(urls);
    if (!purged.ok) return await failed(row, `purge: ${purged.error}`);

    if (owed) {
      await owePurgeOnly(row.id, owed, new Date(Date.now() + KV_REPURGE_DELAY_MS));
      return "synced";
    }

    // One purge suffices only once the edge's KV read cache can no longer hold
    // the manifest from before the write this row follows.
    const settledAt = row.createdAt.getTime() + KV_REPURGE_DELAY_MS;
    if (Date.now() < settledAt) {
      await deferPendingPurges([row.id], new Date(settledAt));
      return "deferred";
    }
    await deletePendingPurge(row.id);
    return "purged";
  } catch (err) {
    return failed(row, message(err));
  }
}

/**
 * The sweep: due rows in batches until none are left or the deadline, then one
 * alert for every row that gave up. `scope` is the drills' fence — see
 * `duePendingPurges`.
 */
export async function replayDue(scope?: readonly string[]): Promise<RepurgeCounts> {
  const deadline = Date.now() + JOB_DEADLINE_SECONDS * MS_PER_SECOND;
  const counts: RepurgeCounts = { synced: 0, purged: 0, deferred: 0, failed: 0, gave_up: 0, alert: null };
  const gaveUp: PendingPurge[] = [];

  while (Date.now() < deadline) {
    const rows = await duePendingPurges(REPURGE_BATCH_SIZE, scope);
    if (rows.length === 0) break;
    for (const row of rows) {
      if (Date.now() >= deadline) break;
      const outcome = await replayPendingPurge(row);
      counts[outcome] += 1;
      if (outcome === "gave_up") gaveUp.push(row);
    }
  }

  if (gaveUp.length > 0) {
    counts.alert = await sendAdminAlert({
      subject: `${gaveUp.length} edge purge(s) gave up after ${REPURGE_MAX_ATTEMPTS} attempts`,
      lines: [
        "These pages may be serving a stale copy at the edge. Their pending_purges rows stay in the table with the last error; fix the cause, then reset `attempts` to replay them.",
        ...gaveUp.map((row) => `${row.slug || "(no slug)"} — site ${row.siteId ?? "none"}, row ${row.id}`),
      ],
    });
  }
  return counts;
}

/** The whole job, recorded in `job_runs` as `repurge`. */
export function replayDuePurges(): Promise<RepurgeCounts> {
  return withJobRun("repurge", () => replayDue());
}
