import { describe, it } from "node:test";
import assert from "node:assert/strict";
import objectsConfig from "../../config/objects.json" with { type: "json" };
import type { GroupDef, LiveObject, ObjectsConfig } from "./types.ts";
import {
  BATCH_COLOR_VARS,
  STATUS_COLOR_VARS,
  batchColor,
  chartObjects,
  legendGroups,
  raisedKindBreakdown,
} from "./constellation-chart.ts";

const groups = (objectsConfig as ObjectsConfig).groups;

function obj(partial: Pick<LiveObject, "norad" | "group" | "status">): LiveObject {
  return {
    name: String(partial.norad),
    catalogName: String(partial.norad),
    cospar: "",
    launchDate: "2026-03-23",
    omm: null,
    epoch: null,
    stale: false,
    approxAltitudeKm: partial.status === "raised" ? 500 : 350,
    inclinationDeg: null,
    periodMin: null,
    perigeeKm: null,
    apogeeKm: null,
    elementSetCount: 1,
    climbKmPerDay: null,
    decayDate: null,
    ...partial,
  };
}

describe("constellation chart palette and legend", () => {
  it("builds legend entries from group config and skips unassigned", () => {
    const legend = legendGroups(groups);
    assert.deepEqual(
      legend.map((group) => group.id),
      groups.filter((group) => group.id !== "unassigned").map((group) => group.id),
    );
    assert.equal(
      legend.some((group) => group.id === "unassigned"),
      false,
    );
    assert.ok(legend.every((group) => group.label.en.length > 0));
  });

  it("assigns a batch color from the dedicated palette, not a status color", () => {
    for (const group of legendGroups(groups)) {
      const color = batchColor(group.id, groups);
      assert.match(color, /^var\(--color-batch-[1-7]\)$/);
      for (const statusVar of STATUS_COLOR_VARS) {
        assert.equal(color.includes(statusVar), false, `${group.id} reused ${statusVar}`);
      }
    }
    const extra: GroupDef[] = [
      ...groups,
      {
        id: "prod-2027-01",
        kind: "production",
        launchDate: "2027-01-01",
        label: { en: "Production Jan 2027", uk: "x", ru: "x" },
      },
    ];
    assert.equal(batchColor("prod-2027-01", extra).startsWith("var(--color-batch-"), true);
    assert.equal(BATCH_COLOR_VARS.length >= 5, true);
  });
});

describe("constellation chart rows and raised counts", () => {
  const rows = [
    obj({ norad: 1, group: "prod-2026-03", status: "raised" }),
    obj({ norad: 2, group: "prod-2026-07", status: "raised" }),
    obj({ norad: 3, group: "exp-2023", status: "raised" }),
    obj({ norad: 4, group: "exp-2024", status: "raised" }),
    obj({ norad: 5, group: "prod-2026-12", status: "climbing" }),
  ];

  it("hides experimental satellites on the default chart and keeps them when asked", () => {
    const productionOnly = chartObjects(rows, {
      group: "all",
      includeExperimental: false,
      groups,
    });
    assert.deepEqual(
      productionOnly.map((row) => row.norad),
      [1, 2, 5],
    );
    const withExperimental = chartObjects(rows, {
      group: "all",
      includeExperimental: true,
      groups,
    });
    assert.equal(withExperimental.length, 5);
    const experimentalGroup = chartObjects(rows, {
      group: "exp-2023",
      includeExperimental: false,
      groups,
    });
    assert.deepEqual(
      experimentalGroup.map((row) => row.norad),
      [3],
    );
  });

  it("splits the raised count into production and experimental from catalog groups", () => {
    assert.deepEqual(raisedKindBreakdown(rows, groups), {
      total: 4,
      production: 2,
      experimental: 2,
    });
  });
});
