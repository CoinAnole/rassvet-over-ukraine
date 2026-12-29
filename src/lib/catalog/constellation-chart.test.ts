import { describe, it } from "node:test";
import assert from "node:assert/strict";
import objectsConfig from "../../config/objects.json" with { type: "json" };
import type { GroupDef, LiveObject, ObjectsConfig } from "./types.ts";
import { readFileSync } from "node:fs";
import {
  BATCH_COLOR_VARS,
  STATUS_COLOR_VARS,
  batchColor,
  chartDayDomain,
  chartObjects,
  legendGroups,
  raisedKindBreakdown,
} from "./constellation-chart.ts";

const groups = (objectsConfig as ObjectsConfig).groups;

function cssSlice(css: string, start: string, end: string): string {
  const from = css.indexOf(start);
  assert.ok(from >= 0, start);
  const to = css.indexOf(end, from + start.length);
  assert.ok(to > from, end);
  return css.slice(from, to);
}

function rgbDistance(a: string, b: string): number {
  const parse = (hex: string) => [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
  const [ar, ag, ab] = parse(a);
  const [br, bg, bb] = parse(b);
  return Math.hypot(ar - br, ag - bg, ab - bb);
}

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

  it("keeps launch-batch colors distinct from each other in light and dark themes", () => {
    const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
    const blocks = [
      cssSlice(css, "@theme {", "}"),
      cssSlice(css, 'html[data-theme="light"] {', "}"),
      cssSlice(css, 'html[data-theme="dark"] {', "}"),
    ];
    for (const block of blocks) {
      const colors = legendGroups(groups).map((_, index) => {
        const name = BATCH_COLOR_VARS[index];
        const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
        assert.ok(match, name);
        return match[1].toLowerCase();
      });
      assert.equal(new Set(colors).size, colors.length);
      for (let i = 0; i < colors.length; i++) {
        for (let j = i + 1; j < colors.length; j++) {
          assert.ok(
            rgbDistance(colors[i], colors[j]) >= 80,
            `${colors[i]} and ${colors[j]} are too close`,
          );
        }
      }
    }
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

  it("keeps every production satellite in the default chart and inside its day domain", () => {
    const dated = rows.map((row, index) => ({
      ...row,
      launchDate: row.group.startsWith("prod-") ? "2026-03-23" : "2023-06-27",
      approxAltitudeKm: 300 + index * 20,
    }));
    const visible = chartObjects(dated, {
      group: "all",
      includeExperimental: false,
      groups,
    });
    assert.deepEqual(
      visible.map((row) => row.norad),
      [1, 2, 5],
    );
    const days = visible.map((row) =>
      row.group === "prod-2026-12" ? 26 : row.group === "prod-2026-07" ? 163 : 281,
    );
    const domain = chartDayDomain(days);
    for (const day of days) {
      assert.ok(day >= domain[0] && day <= domain[1], `${day} clipped by ${domain.join("-")}`);
    }
    assert.ok(domain[1] < 400, "default domain should stay on the production span");
  });

  it("splits the raised count into production and experimental from catalog groups", () => {
    assert.deepEqual(raisedKindBreakdown(rows, groups), {
      total: 4,
      production: 2,
      experimental: 2,
    });
  });
});
