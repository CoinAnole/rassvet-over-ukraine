import { indexOmms } from "./build.ts";
import type { CatalogOmm } from "./types.ts";

/** `blob` is the recorder's gp-latest.json. `seed` is the checked-in snapshot. */
export type GpSource = "blob" | "seed";

/**
 * The recorder's saved GP file is the catalog. A missing or empty file
 * leaves the checked-in snapshot. A usable file still fills gaps from the seed.
 */
export function chooseCatalogElements(args: {
  wanted: Set<number>;
  seedOmms: Map<number, CatalogOmm>;
  seedFetchedAt: string;
  saved: { fetchedAt: string; objects: unknown[] } | null;
}): { omms: Map<number, CatalogOmm>; source: GpSource; fetchedAt: string } {
  if (args.saved && args.saved.objects.length > 0) {
    const saved = new Map(args.seedOmms);
    let savedHits = 0;
    for (const [id, omm] of indexOmms(args.saved.objects)) {
      if (!args.wanted.has(id)) continue;
      saved.set(id, omm);
      savedHits += 1;
    }
    if (savedHits > 0) {
      return { omms: saved, source: "blob", fetchedAt: args.saved.fetchedAt };
    }
  }

  return { omms: new Map(args.seedOmms), source: "seed", fetchedAt: args.seedFetchedAt };
}
