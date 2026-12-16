import seed from "../../data/catalog-seed.json" with { type: "json" };
import { applyClimbRates } from "./apply-climb.ts";
import { applyReentries } from "./reentry.ts";
import { parseHistoryDocument } from "./altitude-history.mjs";
import { BLOB_PATH, readBlobJson } from "./blob-data.mjs";
import { parseReentryDocument } from "./reentries.mjs";
import { parseGpLatest } from "./gp-latest.mjs";
import { chooseCatalogElements } from "./gp-source.ts";
import { getObjectsConfig, buildCatalog, indexOmms } from "./build.ts";
import type { CatalogPayload } from "./types.ts";

type Cache = { at: number; payload: CatalogPayload };
let cache: Cache | null = null;
/** Recorder writes at most every few hours. Don't hold a fallback. */
const MEMORY_CACHE_MS = 5 * 60 * 1000;
/** CelesTrak publishes about every two hours. Warn when the file is much older. */
export const GP_FILE_STALE_MS = 12 * 60 * 60 * 1000;

const seedOmms = indexOmms((seed as { objects: unknown[] }).objects);
const seedFetchedAt = (seed as { fetched_at: string }).fetched_at;

type CatalogDeps = {
  readBlob?: typeof readBlobJson;
};

export function catalogCacheControl(source: CatalogPayload["source"]): string {
  if (source === "blob") {
    return "public, max-age=60, s-maxage=300, stale-while-revalidate=3600";
  }
  return "public, max-age=0, s-maxage=60";
}

function blobFailure(pathname: string, reason: string, error?: string): void {
  const detail = error ? `${reason}: ${error}` : reason;
  console.error(`Blob read of ${pathname} failed (${detail}).`);
}

export async function loadCatalog(now = new Date(), deps?: CatalogDeps): Promise<CatalogPayload> {
  if (!deps && cache && now.getTime() - cache.at < MEMORY_CACHE_MS) return cache.payload;
  const cfg = getObjectsConfig();
  const wanted = new Set(cfg.objects.map((o) => o.norad));
  const readBlob = deps?.readBlob ?? readBlobJson;
  const remote = async (pathname: string) => {
    const blob = await readBlob(pathname);
    if (!blob.ok && blob.reason === "unreachable") blobFailure(pathname, blob.reason, blob.error);
    if (blob.ok) return { data: blob.data, source: "blob" as const };
    return { data: null, source: "snapshot" as const };
  };

  const [history, reentries, gpRead] = await Promise.all([
    remote(BLOB_PATH.altitudeHistory),
    remote(BLOB_PATH.reentries),
    readBlob(BLOB_PATH.gpLatest),
  ]);

  let saved: { fetchedAt: string; objects: unknown[] } | null = null;
  if (!gpRead.ok) {
    blobFailure(BLOB_PATH.gpLatest, gpRead.reason, gpRead.error);
  } else {
    saved = parseGpLatest(gpRead.data);
    if (!saved) console.error(`Blob ${BLOB_PATH.gpLatest} was not a usable GP document.`);
  }

  const chosen = chooseCatalogElements({
    wanted,
    seedOmms,
    seedFetchedAt,
    saved,
  });
  if (saved && chosen.source === "seed") {
    console.error(`Blob ${BLOB_PATH.gpLatest} contained no catalogued objects.`);
  }

  const recordedAt = Date.parse(chosen.fetchedAt);
  const fileStale =
    chosen.source === "blob" &&
    Number.isFinite(recordedAt) &&
    now.getTime() - recordedAt > GP_FILE_STALE_MS;
  const warning =
    chosen.source === "seed"
      ? "Recorder orbit file was unavailable. Showing the checked-in public GP snapshot."
      : fileStale
        ? `Orbit file is older than 12 hours (recorded ${chosen.fetchedAt}).`
        : null;

  const historyRows = parseHistoryDocument(history.data);
  const payload = applyReentries(
    applyClimbRates(
      buildCatalog({
        omms: chosen.omms,
        fetchedAt: chosen.fetchedAt,
        source: chosen.source,
        warning,
        now,
      }),
      historyRows,
    ),
    parseReentryDocument(reentries.data),
    historyRows,
  );

  payload.historySource = history.source;
  payload.sources = {
    history: history.source,
    reentries: reentries.source,
    gpLatest: gpRead.ok ? "blob" : "snapshot",
  };

  if (!deps && payload.source === "blob") cache = { at: now.getTime(), payload };
  return payload;
}

export function catalogFromSeed(now = new Date()): CatalogPayload {
  return buildCatalog({
    omms: seedOmms,
    fetchedAt: seedFetchedAt,
    source: "seed",
    warning: "Using checked-in public GP snapshot.",
    now,
  });
}
