import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { LiveObject } from "./types.ts";
import { populationCount, setBreakdown } from "./set-summary.ts";
import { catalogSummaryText, emptySetMessage, satelliteOptionLabel } from "../i18n/set-copy.ts";
import { getDict } from "../i18n/index.ts";

function obj(
  partial: Partial<LiveObject> & Pick<LiveObject, "norad" | "group" | "status">,
): LiveObject {
  return {
    name: String(partial.norad),
    catalogName: String(partial.norad),
    cospar: "",
    launchDate: null,
    omm:
      partial.status === "missing" || partial.status === "decayed"
        ? null
        : ({ NORAD_CAT_ID: partial.norad } as LiveObject["omm"]),
    epoch: null,
    stale: false,
    approxAltitudeKm: partial.status === "raised" ? 500 : 350,
    inclinationDeg: null,
    periodMin: null,
    perigeeKm: null,
    apogeeKm: null,
    elementSetCount: 1,
    climbKmPerDay: null,
    decayDate: partial.status === "decayed" ? "2026-06-06" : null,
    ...partial,
  };
}

const catalog: LiveObject[] = [
  obj({ norad: 1, group: "prod-2026-03", status: "raised" }),
  obj({ norad: 2, group: "prod-2026-07", status: "raised" }),
  obj({ norad: 3, group: "prod-2026-12", status: "climbing" }),
  obj({ norad: 4, group: "prod-2026-03", status: "stuck" }),
  obj({ norad: 5, group: "prod-2026-07", status: "pending" }),
  obj({ norad: 6, group: "exp-2023", status: "raised" }),
  obj({ norad: 7, group: "exp-2024", status: "raised" }),
  obj({ norad: 8, group: "prod-2026-03", status: "decayed" }),
  obj({ norad: 9, group: "prod-2026-07", status: "reentering" }),
];

describe("set breakdown", () => {
  it("counts the default raised-production view against omitted low, experimental, and reentered objects", () => {
    const breakdown = setBreakdown(catalog, "prod-raised");
    assert.equal(breakdown.shown, 2);
    assert.equal(breakdown.omittedLowProduction, 3);
    assert.equal(breakdown.omittedExperimental, 2);
    assert.equal(breakdown.omittedRaisedProduction, 0);
    assert.equal(breakdown.omittedReentering, 1);
    assert.equal(breakdown.reentered, 1);
    assert.equal(populationCount(catalog, "prod-low"), 3);
    assert.equal(populationCount(catalog, "climbing"), 1);
  });

  it("updates omitted buckets when the filter changes", () => {
    const low = setBreakdown(catalog, "prod-low");
    assert.equal(low.shown, 3);
    assert.equal(low.omittedLowProduction, 0);
    assert.equal(low.omittedRaisedProduction, 2);
    assert.equal(low.omittedExperimental, 2);

    const all = setBreakdown(catalog, "all");
    assert.equal(all.shown, 7);
    assert.equal(all.omittedLowProduction, 0);
    assert.equal(all.omittedExperimental, 0);
    assert.equal(all.omittedRaisedProduction, 0);
    assert.equal(all.reentered, 1);
  });
});

describe("set copy", () => {
  it("writes a computed summary and a climbing empty state in each language", () => {
    const breakdown = setBreakdown(catalog, "prod-raised");
    const en = catalogSummaryText("en", "prod-raised", breakdown);
    assert.equal(
      en,
      "Showing 2 raised production satellites. Not shown: 3 below 450 km, 2 experimental, 1 reentering. 1 reentered.",
    );
    assert.match(catalogSummaryText("uk", "prod-raised", breakdown), /Показано 2/);
    assert.match(catalogSummaryText("ru", "prod-raised", breakdown), /Показано 2/);
    assert.equal(emptySetMessage("en", "climbing"), "No satellites are currently climbing.");
    assert.ok(emptySetMessage("uk", "climbing").length > 0);
    assert.ok(emptySetMessage("ru", "climbing").length > 0);
    assert.equal(satelliteOptionLabel("en", "climbing", 0), "Climbing (< 450 km) (0)");
  });

  it("keeps the geometric line-of-sight disclaimer and the new status labels", () => {
    for (const lang of ["en", "uk", "ru"] as const) {
      const dict = getDict(lang);
      assert.match(dict.sentence, /geometric|геометричн|геометрическ/i);
      assert.equal(dict.controls.satellites.length > 0, true);
      assert.equal(dict.population["prod-low"].length > 0, true);
      assert.equal(dict.constellation.showReentered.length > 0, true);
    }
    assert.equal(getDict("en").status.stuck, "low, not climbing");
    assert.equal(getDict("en").status.decayed, "reentered");
    assert.equal(getDict("en").tiles.nowHint, "satellites currently in view");
    assert.equal(
      getDict("en").tiles.todayHint,
      "total minutes with at least one satellite in view today",
    );
  });
});
