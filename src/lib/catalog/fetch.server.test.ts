import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BLOB_PATH } from "./blob-data.mjs";
import { catalogCacheControl, GP_FILE_STALE_MS, loadCatalog } from "./fetch.server.ts";

const recordedAt = "2026-12-16T09:17:00.000Z";
const now = new Date("2026-12-16T10:00:00.000Z");

function gpRow(norad = 68360) {
  return {
    OBJECT_NAME: "RASSVET-3 1",
    OBJECT_ID: "2026-061A",
    EPOCH: "2026-12-16T08:00:00.000000",
    MEAN_MOTION: 15.184,
    ECCENTRICITY: 0.0002,
    INCLINATION: 82.3,
    RA_OF_ASC_NODE: 10,
    ARG_OF_PERICENTER: 20,
    MEAN_ANOMALY: 30,
    EPHEMERIS_TYPE: 0,
    CLASSIFICATION_TYPE: "U",
    NORAD_CAT_ID: norad,
    ELEMENT_SET_NO: 999,
    REV_AT_EPOCH: 1,
    BSTAR: 0,
    MEAN_MOTION_DOT: 0,
    MEAN_MOTION_DDOT: 0,
  };
}

function readBlob(
  gp:
    | { ok: true; data: unknown; etag: null }
    | { ok: false; reason: "missing" | "unreachable" | "unconfigured"; error?: string; etag: null },
) {
  return async (pathname: string) => {
    if (pathname === BLOB_PATH.gpLatest) return gp;
    return { ok: false as const, reason: "missing" as const, etag: null };
  };
}

describe("loadCatalog", () => {
  it("serves the recorder file and does not warn when it is fresh", async () => {
    const payload = await loadCatalog(now, {
      readBlob: readBlob({
        ok: true,
        data: { v: 1, fetchedAt: recordedAt, objects: [gpRow()] },
        etag: null,
      }),
    });
    assert.equal(payload.source, "blob");
    assert.equal(payload.gpFetchedAt, recordedAt);
    assert.equal(payload.fetchedAt, recordedAt);
    assert.equal(payload.warning, null);
    assert.equal(payload.sources.gpLatest, "blob");
    assert.equal(payload.objects.find((obj) => obj.norad === 68360)?.epoch, "2026-12-16T08:00:00.000000");
    assert.equal(catalogCacheControl(payload.source), "public, max-age=60, s-maxage=300, stale-while-revalidate=3600");
  });

  it("logs a Blob failure and serves the checked-in snapshot", async () => {
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    };
    try {
      const payload = await loadCatalog(now, {
        readBlob: readBlob({ ok: false, reason: "unreachable", error: "HTTP 500", etag: null }),
      });
      assert.equal(payload.source, "seed");
      assert.equal(payload.gpFetchedAt, null);
      assert.match(payload.warning ?? "", /checked-in public GP snapshot/);
      assert.equal(payload.sources.gpLatest, "snapshot");
      assert.equal(catalogCacheControl(payload.source), "public, max-age=0, s-maxage=60");
      assert.match(errors.join("\n"), /gp-latest\.json failed \(unreachable: HTTP 500\)/);
    } finally {
      console.error = original;
    }
  });

  it("warns when the recorder file is older than 12 hours", async () => {
    const old = new Date(Date.parse(recordedAt) + GP_FILE_STALE_MS + 60_000);
    const payload = await loadCatalog(old, {
      readBlob: readBlob({
        ok: true,
        data: { v: 1, fetchedAt: recordedAt, objects: [gpRow()] },
        etag: null,
      }),
    });
    assert.equal(payload.source, "blob");
    assert.match(payload.warning ?? "", /older than 12 hours/);
    assert.match(payload.warning ?? "", /2026-12-16T09:17:00.000Z/);
  });
});
