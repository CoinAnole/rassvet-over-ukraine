import type { CatalogPayload } from "./types.ts";

export type DataFreshness =
  | { kind: "seed"; snapshotDate: string; staleCount: number }
  | { kind: "stale"; staleCount: number }
  | { kind: "current" };

const FETCH_STALE_MS = 72 * 60 * 60 * 1000;

/** On-orbit objects whose element set is older than the stale gate. */
export function onOrbitStaleCount(catalog: CatalogPayload): number {
  let n = 0;
  for (const obj of catalog.objects) {
    if (!obj.stale) continue;
    if (
      obj.status === "raised" ||
      obj.status === "climbing" ||
      obj.status === "stuck" ||
      obj.status === "pending"
    ) {
      n += 1;
    }
  }
  return n;
}

export function snapshotDate(fetchedAt: string): string {
  return fetchedAt.slice(0, 10);
}

/**
 * Catalog-level freshness. A missing recorder file is `seed`.
 * The 72-hour line in that banner follows the snapshot's own date.
 * `stale` is a recorder catalog with at least one on-orbit element set past the gate.
 */
export function dataFreshness(catalog: CatalogPayload, now = new Date()): DataFreshness {
  const staleCount = onOrbitStaleCount(catalog);
  if (catalog.source === "seed") {
    const fetched = Date.parse(catalog.fetchedAt);
    const fetchStale = Number.isFinite(fetched) && now.getTime() - fetched > FETCH_STALE_MS;
    return {
      kind: "seed",
      snapshotDate: snapshotDate(catalog.fetchedAt),
      staleCount: fetchStale ? 1 : 0,
    };
  }
  if (staleCount > 0) return { kind: "stale", staleCount };
  return { kind: "current" };
}

/** Newest epoch among element sets that are actually propagated. */
export function newestPropagatedEpoch(catalog: CatalogPayload | undefined): string | null {
  if (!catalog) return null;
  let best: string | null = null;
  for (const obj of catalog.objects) {
    if (!obj.omm || !obj.epoch) continue;
    if (!best || obj.epoch > best) best = obj.epoch;
  }
  return best ? best.replace("T", " ").slice(0, 16) : null;
}
