import { describe, it } from "node:test";
import assert from "node:assert/strict";
import seed from "../../data/catalog-seed.json" with { type: "json" };
import { unionIntervals, unionMinutes, clipIntervals } from "./union.ts";
import { CITY_STRIP, PLACES, RAISED_ALTITUDE_KM } from "./constants.ts";
import { DICTS, coverageSentence, getDict } from "../i18n/index.ts";
import { methodSections } from "../i18n/method.ts";
import { buildCatalog, classifyStatus, indexOmms } from "../catalog/build.ts";
import { applyReentries } from "../catalog/reentry.ts";
import { computeCoverage, inPopulation } from "./coverage.ts";
import {
  CLOCK_WINDOW_MS,
  clampToClockWindow,
  formatClockOffset,
  holdFromHours,
  holdFromTarget,
  passInForwardWindow,
  PASS_HORIZON_MS,
} from "./clock.ts";
import {
  SCRUB_ANCHOR_MS,
  SCRUB_EDGE_PAD_MS,
  SCRUB_STEP_SECONDS,
  findScrubWindows,
  scrubAnchorMs,
  scrubBandAtFraction,
  scrubBandAtTime,
  scrubBandFrame,
  scrubBands,
} from "./scrub-windows.ts";
import { formatCivilInput, parseCivilInput, zonedDayBounds } from "./time.ts";
import {
  footprintRing,
  maxLonJump,
  ringIsDrawable,
  ringLonSpan,
  splitAntimeridianRing,
} from "./footprint.ts";
import { orbitFromOmm } from "./kepler.ts";
import { json2satrec, propagate } from "./satellite-js.ts";
import type { CatalogOmm } from "../catalog/types.ts";

describe("preset places", () => {
  it("lists Lviv on the city strip and Vinnytsia in the picker only", () => {
    const ids = PLACES.map((p) => p.id);
    assert.ok(ids.includes("lviv"));
    assert.ok(ids.includes("vinnytsia"));
    assert.deepEqual(
      CITY_STRIP.filter((id) => id === "lviv" || id === "vinnytsia"),
      ["lviv"],
    );

    const lviv = PLACES.find((p) => p.id === "lviv");
    const vinnytsia = PLACES.find((p) => p.id === "vinnytsia");
    assert.ok(lviv);
    assert.ok(vinnytsia);
    assert.equal(lviv.lat, 49.8397);
    assert.equal(lviv.lon, 24.0297);
    assert.equal(vinnytsia.lat, 49.2331);
    assert.equal(vinnytsia.lon, 28.4682);

    assert.equal(DICTS.en.places.lviv, "Lviv");
    assert.equal(DICTS.en.places.vinnytsia, "Vinnytsia");
    assert.equal(DICTS.uk.places.lviv, "Львів");
    assert.equal(DICTS.uk.places.vinnytsia, "Вінниця");
    assert.equal(DICTS.ru.places.lviv, "Львов");
    assert.equal(DICTS.ru.places.vinnytsia, "Винница");

    for (const id of ids) {
      for (const dict of [DICTS.en, DICTS.uk, DICTS.ru]) {
        assert.equal(typeof dict.places[id], "string");
        assert.ok(dict.places[id].length > 0);
      }
    }
  });
});

describe("union minutes", () => {
  it("counts overlapping passes once", () => {
    const t0 = Date.parse("2026-09-20T00:00:00Z");
    const a = { start: t0, end: t0 + 10 * 60_000, objects: [1] };
    const b = { start: t0 + 5 * 60_000, end: t0 + 12 * 60_000, objects: [2] };
    const unioned = unionIntervals([a, b]);
    assert.equal(unioned.length, 1);
    assert.equal(unionMinutes(unioned), 12);
    const sum = unionMinutes([a, b]);
    assert.ok(unionMinutes(unioned) < sum);
  });

  it("clips to the local day", () => {
    const t0 = Date.parse("2026-09-20T00:00:00Z");
    const iv = { start: t0 - 5 * 60_000, end: t0 + 10 * 60_000, objects: [1] };
    const clipped = clipIntervals([iv], t0, t0 + 24 * 3600_000);
    assert.equal(unionMinutes(clipped), 10);
  });
});

describe("caveat sentence snapshot", () => {
  it("matches the English fixture", () => {
    const s = coverageSentence("en", {
      el: 25,
      place: "Kyiv",
      windows: 2,
      minutes: 47,
    });
    assert.equal(
      s,
      "At 25° minimum elevation over Kyiv, the current catalog produces 2 windows today totalling 47 minutes. This is geometric line-of-sight from public orbit data, not proof that a terminal can attach, that capacity exists, or that inter-satellite links are on.",
    );
  });

  it("uses the singular window word", () => {
    const s = coverageSentence("en", { el: 40, place: "Odesa", windows: 1, minutes: 8 });
    assert.match(s, /produces 1 window today/);
  });
});

describe("decayed and stale classification", () => {
  it("excludes a SATCAT-confirmed reentry from raised/all populations", () => {
    const catalog = applyReentries(
      buildCatalog({
        omms: indexOmms([]),
        fetchedAt: "2026-09-20T00:00:00Z",
        source: "seed",
        warning: null,
        now: new Date("2026-09-20T12:00:00Z"),
      }),
      [
        {
          norad: 68363,
          name: "RASSVET-3 4",
          decay_date: "2026-06-06",
          last_epoch: null,
          last_alt_km: null,
          first_seen: "2026-06-07T00:00:00.000Z",
        },
      ],
      null,
    );
    const decayed = catalog.objects.find((o) => o.norad === 68363);
    assert.ok(decayed);
    assert.equal(decayed.status, "decayed");
    assert.equal(inPopulation(decayed, "all"), false);
    assert.equal(inPopulation(decayed, "raised"), false);
  });

  it("flags a TLE aged 80 hours as stale", () => {
    const now = new Date("2026-09-20T12:00:00Z");
    const omm: CatalogOmm = {
      OBJECT_NAME: "STALE-TEST",
      OBJECT_ID: "2026-061A",
      EPOCH: "2026-09-17T04:00:00.000000",
      MEAN_MOTION: 15.184,
      ECCENTRICITY: 0.0002,
      INCLINATION: 82.3,
      RA_OF_ASC_NODE: 10,
      ARG_OF_PERICENTER: 20,
      MEAN_ANOMALY: 30,
      EPHEMERIS_TYPE: 0,
      CLASSIFICATION_TYPE: "U",
      NORAD_CAT_ID: 68360,
      ELEMENT_SET_NO: 999,
      REV_AT_EPOCH: 1,
      BSTAR: 0,
      MEAN_MOTION_DOT: 0,
      MEAN_MOTION_DDOT: 0,
    };
    const catalog = buildCatalog({
      omms: indexOmms([omm]),
      fetchedAt: now.toISOString(),
      source: "seed",
      warning: null,
      now,
    });
    const obj = catalog.objects.find((o) => o.norad === 68360);
    assert.ok(obj?.stale);
  });
});

describe("production default and rate pending", () => {
  const LOW = 15.65;
  const HIGH = 15.184;

  function omm(norad: number, meanMotion: number): CatalogOmm {
    return {
      OBJECT_NAME: "CLASSIFY",
      OBJECT_ID: "2026-061A",
      EPOCH: "2026-10-11T00:00:00.000000",
      MEAN_MOTION: meanMotion,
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

  function catalogFor(rows: CatalogOmm[]) {
    return buildCatalog({
      omms: indexOmms(rows),
      fetchedAt: "2026-10-11T12:00:00Z",
      source: "blob",
      warning: null,
      now: new Date("2026-10-11T12:00:00Z"),
    });
  }

  it("leaves an object under 450 km as rate pending until a climb rate is known", () => {
    const catalog = catalogFor([
      omm(68370, LOW),
      omm(68373, LOW),
      omm(100083, LOW),
      omm(100089, LOW),
      omm(100092, LOW),
      omm(68360, HIGH),
      omm(57179, HIGH),
      omm(59779, HIGH),
    ]);
    const by = (norad: number) => {
      const obj = catalog.objects.find((o) => o.norad === norad);
      assert.ok(obj);
      return obj;
    };

    for (const norad of [68370, 68373, 100083, 100089, 100092]) {
      const pending = by(norad);
      assert.equal(pending.status, "pending");
      assert.equal(pending.climbKmPerDay, null);
      assert.equal(inPopulation(pending, "climbing"), false);
      assert.equal(inPopulation(pending, "prod-raised"), false);
      assert.equal(inPopulation(pending, "prod-low"), true);
      assert.equal(inPopulation(pending, "all"), true);
    }
    assert.equal(inPopulation(by(68373), "prod-2026-03"), true);
    assert.equal(inPopulation(by(100083), "prod-2026-07"), true);

    const production = by(68360);
    assert.equal(production.status, "raised");
    assert.equal(inPopulation(production, "prod-raised"), true);
    assert.equal(inPopulation(production, "raised"), true);
    assert.equal(inPopulation(production, "prod-low"), false);

    for (const norad of [57179, 59779]) {
      const experimental = by(norad);
      assert.equal(experimental.status, "raised");
      assert.equal(inPopulation(experimental, "prod-raised"), false);
      assert.equal(inPopulation(experimental, "raised"), true);
      assert.equal(inPopulation(experimental, "prod-low"), false);
    }
    assert.equal(inPopulation(by(57179), "exp-2023"), true);
    assert.equal(inPopulation(by(59779), "exp-2024"), true);
  });

  it("lets the 450 km gate win over a climb rate, and decay win over both", () => {
    assert.equal(RAISED_ALTITUDE_KM, 450);
    assert.equal(
      classifyStatus({
        manualDecayed: false,
        hasElements: true,
        perigeeKm: 510,
        approxAltitudeKm: 517,
        decayPerigeeKm: 150,
        raisedAltitudeKm: RAISED_ALTITUDE_KM,
        climbClass: "decaying",
      }),
      "raised",
    );
    assert.equal(
      classifyStatus({
        manualDecayed: true,
        hasElements: true,
        perigeeKm: 340,
        approxAltitudeKm: 350,
        decayPerigeeKm: 150,
        raisedAltitudeKm: RAISED_ALTITUDE_KM,
        climbClass: "climbing",
      }),
      "decayed",
    );
    assert.equal(
      classifyStatus({
        manualDecayed: false,
        hasElements: true,
        perigeeKm: 340,
        approxAltitudeKm: 350,
        decayPerigeeKm: 150,
        raisedAltitudeKm: RAISED_ALTITUDE_KM,
        climbClass: null,
      }),
      "pending",
    );
    const catalog = catalogFor([omm(68373, HIGH)]);
    const fourteen = catalog.objects.find((o) => o.norad === 68373);
    assert.equal(fourteen?.status, "raised");
    assert.equal(fourteen ? inPopulation(fourteen, "prod-raised") : false, true);
  });
});

describe("altitude gate", () => {
  it("treats a ~500 km object as raised and a ~350 km object as under the gate", () => {
    const raised = orbitFromOmm({ MEAN_MOTION: 15.184, ECCENTRICITY: 0.0002, INCLINATION: 82.3 });
    const climbing = orbitFromOmm({ MEAN_MOTION: 15.65, ECCENTRICITY: 0.0005, INCLINATION: 82.3 });
    assert.ok(raised.approxAltitudeKm >= RAISED_ALTITUDE_KM, `raised ${raised.approxAltitudeKm}`);
    assert.ok(
      climbing.approxAltitudeKm < RAISED_ALTITUDE_KM,
      `climbing ${climbing.approxAltitudeKm}`,
    );
  });
});

describe("synthetic high-inclination object", () => {
  it("propagates a ~500 km, ~97 min, high-inclination satrec", () => {
    const omm: CatalogOmm = {
      OBJECT_NAME: "SYNTH-KYIV",
      OBJECT_ID: "1998-067A",
      EPOCH: "2026-09-20T12:00:00.000000",
      MEAN_MOTION: 15.184,
      ECCENTRICITY: 0.0002,
      INCLINATION: 82.3,
      RA_OF_ASC_NODE: 0,
      ARG_OF_PERICENTER: 0,
      MEAN_ANOMALY: 0,
      EPHEMERIS_TYPE: 0,
      CLASSIFICATION_TYPE: "U",
      NORAD_CAT_ID: 99999,
      ELEMENT_SET_NO: 999,
      REV_AT_EPOCH: 1,
      BSTAR: 0,
      MEAN_MOTION_DOT: 0,
      MEAN_MOTION_DDOT: 0,
    };
    const rec = json2satrec(omm);
    const pv = propagate(rec, new Date("2026-09-20T12:00:00Z"));
    assert.ok(pv && pv.position);
    const pos = pv.position;
    const r = Math.hypot(pos.x, pos.y, pos.z);
    assert.ok(r > 6800 && r < 7000, `radius ${r}`);
  });
});

describe("short-range clock", () => {
  const wall = Date.parse("2026-09-20T10:00:00Z");

  it("clamps targets outside ±48 hours and keeps in-range instants", () => {
    const inside = clampToClockWindow(wall - 47 * 3_600_000, wall);
    assert.equal(inside.clamped, false);
    assert.equal(inside.at, wall - 47 * 3_600_000);

    const past = clampToClockWindow(wall - 72 * 3_600_000, wall);
    assert.equal(past.clamped, true);
    assert.equal(past.at, wall - CLOCK_WINDOW_MS);

    const future = clampToClockWindow(wall + 49 * 3_600_000, wall);
    assert.equal(future.clamped, true);
    assert.equal(future.at, wall + CLOCK_WINDOW_MS);
  });

  it("treats a zero-hour scrub as live and holds a non-zero offset", () => {
    assert.equal(holdFromHours(0, wall), null);
    const held = holdFromHours(-21, wall);
    assert.ok(held);
    assert.equal(held.at, wall - 21 * 3_600_000);
    assert.equal(held.clamped, false);
    assert.equal(formatClockOffset(held.at - held.wall), "−21 h");
  });

  it("reads yesterday 13:00 Kyiv as 10:00 UTC and clamps a week earlier", () => {
    const yesterday13 = parseCivilInput("2026-09-19T13:00", "Europe/Kyiv");
    assert.ok(yesterday13);
    assert.equal(yesterday13.toISOString(), "2026-09-19T10:00:00.000Z");
    assert.equal(formatCivilInput(yesterday13, "Europe/Kyiv"), "2026-09-19T13:00");

    const hold = holdFromTarget(yesterday13.getTime(), wall);
    assert.ok(hold);
    assert.equal(hold.clamped, false);

    const weekAgo = parseCivilInput("2026-09-13T13:00", "Europe/Kyiv");
    assert.ok(weekAgo);
    const clamped = holdFromTarget(weekAgo.getTime(), wall);
    assert.ok(clamped);
    assert.equal(clamped.clamped, true);
    assert.equal(clamped.at, wall - CLOCK_WINDOW_MS);
  });

  it("keeps a forward pass and drops one that already ended or starts after 36 h", () => {
    assert.equal(passInForwardWindow(wall - 60_000, wall + 60_000, wall), true);
    assert.equal(passInForwardWindow(wall + 3_600_000, wall + 3_700_000, wall), true);
    assert.equal(passInForwardWindow(wall - 120_000, wall - 1, wall), false);
    assert.equal(
      passInForwardWindow(wall + PASS_HORIZON_MS, wall + PASS_HORIZON_MS + 60_000, wall),
      false,
    );
  });
});

describe("coverage follows the injected clock", () => {
  const kyiv = { lat: 50.4501, lon: 30.5234 };

  function catalogAt(now: Date) {
    return buildCatalog({
      omms: indexOmms(seed.objects),
      fetchedAt: "2026-09-20T12:32:36Z",
      source: "seed",
      warning: null,
      now,
    });
  }

  it("bounds today and the pass list to the selected instant, not a fixed wall day", () => {
    const live = new Date("2026-09-20T10:00:00Z");
    const yesterday = new Date("2026-09-19T10:00:00Z");
    const catalog = catalogAt(live);
    const opts = {
      catalog,
      lat: kyiv.lat,
      lon: kyiv.lon,
      minElevationDeg: 10,
      filter: "all" as const,
      tz: "kyiv" as const,
    };
    const atLive = computeCoverage({ ...opts, now: live });
    const atYesterday = computeCoverage({ ...opts, now: yesterday });

    for (const [now, result] of [
      [live, atLive],
      [yesterday, atYesterday],
    ] as const) {
      const day = zonedDayBounds(now, "Europe/Kyiv");
      for (const w of result.windowsToday) {
        assert.ok(w.start >= day.start.getTime() - 1);
        assert.ok(w.end <= day.end.getTime() + 1);
      }
      for (const row of result.passes36h) {
        assert.equal(passInForwardWindow(row.aos, row.los, now.getTime()), true);
      }
      if (result.next.state === "later") {
        assert.equal(result.next.inMs, result.next.aos - now.getTime());
        assert.ok(result.next.inMs > 0);
      }
      if (result.next.state === "open") {
        assert.equal(result.next.remainingMs, result.next.los - now.getTime());
      }
    }

    const liveDay = zonedDayBounds(live, "Europe/Kyiv").start.getTime();
    const yDay = zonedDayBounds(yesterday, "Europe/Kyiv").start.getTime();
    assert.equal(liveDay - yDay, 24 * 3_600_000);
    assert.ok(atLive.passes36h.length > 0, "expected passes over Kyiv in the seed snapshot");
    assert.ok(atYesterday.passes36h.length > 0);
    const liveFirst = atLive.passes36h[0].aos;
    const yFirst = atYesterday.passes36h[0].aos;
    assert.notEqual(liveFirst, yFirst);
  });

  it("uses the Moscow calendar day when that day differs from Kyiv", () => {
    const now = new Date("2026-01-15T21:30:00Z");
    const catalog = catalogAt(now);
    const base = {
      catalog,
      lat: kyiv.lat,
      lon: kyiv.lon,
      minElevationDeg: 25,
      filter: "raised" as const,
      now,
    };
    const kyivDay = zonedDayBounds(now, "Europe/Kyiv");
    const moscowDay = zonedDayBounds(now, "Europe/Moscow");
    assert.notEqual(kyivDay.start.getTime(), moscowDay.start.getTime());
    const inKyiv = computeCoverage({ ...base, tz: "kyiv" });
    const inMoscow = computeCoverage({ ...base, tz: "moscow" });
    for (const w of inKyiv.windowsToday) {
      assert.ok(w.end <= kyivDay.end.getTime() + 1);
      assert.ok(w.start >= kyivDay.start.getTime() - 1);
    }
    for (const w of inMoscow.windowsToday) {
      assert.ok(w.end <= moscowDay.end.getTime() + 1);
      assert.ok(w.start >= moscowDay.start.getTime() - 1);
    }
  });
});

describe("clock copy", () => {
  it("has the held-clock strings in EN, UK, and RU", () => {
    for (const lang of ["en", "uk", "ru"] as const) {
      const d = getDict(lang);
      assert.ok(d.clock.notLive.length > 0);
      assert.ok(d.clock.returnLive.length > 0);
      assert.match(d.clock.banner, /\{when\}/);
      assert.match(d.clock.banner, /\{offset\}/);
      assert.match(d.clock.band, /\{start\}/);
      assert.match(d.clock.band, /\{end\}/);
      assert.match(d.clock.band, /\{minutes\}/);
      assert.ok(d.clock.bands.length > 0);
      assert.ok(d.clock.bandsEmpty.length > 0);
      assert.match(d.clock.clampedKicker, /48/);
      assert.match(d.clock.clamped, /48/);
      assert.ok(d.clock.clamped.length > 80);
      assert.ok(d.passList.titleHeld.length > 0);
      assert.ok(d.sentenceHeld.includes("{day}"));
      const method = methodSections(lang)
        .flatMap((s) => [s.heading, ...s.paragraphs])
        .join("\n");
      assert.match(method, /48/);
      assert.match(method, /60/);
      assert.match(method, /GP/);
    }
  });
});

describe("scrub window bands", () => {
  const wall = Date.parse("2026-09-20T10:07:30Z");

  function catalogAt(now: Date) {
    return buildCatalog({
      omms: indexOmms(seed.objects),
      fetchedAt: "2026-09-20T12:32:36Z",
      source: "seed",
      warning: null,
      now,
    });
  }

  it("buckets the wall anchor to five minutes and keeps the 60 s sample", () => {
    assert.equal(SCRUB_STEP_SECONDS, 60);
    assert.equal(SCRUB_ANCHOR_MS, 5 * 60_000);
    assert.equal(scrubAnchorMs(wall), Date.parse("2026-09-20T10:05:00Z"));
    assert.equal(scrubAnchorMs(wall + 4 * 60_000), Date.parse("2026-09-20T10:10:00Z"));
    assert.equal(
      scrubAnchorMs(Date.parse("2026-09-20T10:05:00Z")),
      Date.parse("2026-09-20T10:05:00Z"),
    );
  });

  it("keeps the real AOS when a window is clipped to the scrub, and drops the rest", () => {
    const from = wall - CLOCK_WINDOW_MS;
    const to = wall + CLOCK_WINDOW_MS;
    const windows = [
      { start: from - 30 * 60_000, end: from + 10 * 60_000, objects: [1] },
      { start: wall + 60_000, end: wall + 8 * 60_000, objects: [2] },
      { start: to + 60_000, end: to + 120_000, objects: [3] },
    ];
    const bands = scrubBands(windows, wall);
    assert.equal(bands.length, 2);
    assert.equal(bands[0].aos, from - 30 * 60_000);
    assert.equal(bands[0].visibleStart, from);
    assert.equal(bands[0].visibleEnd, from + 10 * 60_000);
    assert.equal(bands[1].aos, wall + 60_000);
    assert.equal(bands[1].visibleStart, bands[1].aos);

    const edge = holdFromTarget(bands[0].aos, wall);
    assert.ok(edge);
    assert.equal(edge.at, from);
    assert.equal(edge.clamped, true);

    const inside = holdFromTarget(bands[1].aos, wall);
    assert.ok(inside);
    assert.equal(inside.at, bands[1].aos);
    assert.notEqual(inside.at, (bands[1].aos + bands[1].los) / 2);

    const hit = scrubBandAtTime(bands, bands[1].aos + 1000);
    assert.equal(hit?.aos, bands[1].aos);
    const slop = scrubBandAtTime(bands, bands[1].aos - 5_000, 10_000);
    assert.equal(slop?.aos, bands[1].aos);
    assert.equal(scrubBandAtTime(bands, bands[1].aos - 5_000, 1_000), null);
    const edgeWins = scrubBandAtTime(bands, from + 1_000);
    assert.equal(edgeWins?.aos, bands[0].aos);

    const usable = 1200;
    const closeA = {
      aos: wall,
      los: wall + 2 * 60_000,
      visibleStart: wall,
      visibleEnd: wall + 2 * 60_000,
      objects: [1],
    };
    const closeB = {
      aos: wall + 4 * 60_000,
      los: wall + 6 * 60_000,
      visibleStart: wall + 4 * 60_000,
      visibleEnd: wall + 6 * 60_000,
      objects: [2],
    };
    const leftPx =
      ((closeA.visibleStart - (wall - CLOCK_WINDOW_MS)) / (CLOCK_WINDOW_MS * 2)) * usable;
    const aimed = scrubBandAtFraction(
      [closeA, closeB],
      (leftPx + 2) / usable,
      usable,
      wall,
      CLOCK_WINDOW_MS,
      4,
      10,
    );
    assert.equal(aimed?.aos, closeA.aos);

    const frame = scrubBandFrame(bands[1], wall);
    const span = CLOCK_WINDOW_MS * 2;
    assert.equal(frame.leftPct, ((bands[1].visibleStart - from) / span) * 100);
    assert.ok(frame.widthPct > 0 && frame.widthPct < 1);
  });

  it("unions geometric LOS over ±48 h for the selected place and population", () => {
    const now = new Date("2026-09-20T12:00:00Z");
    const catalog = catalogAt(now);
    const base = {
      catalog,
      lat: 50.4501,
      lon: 30.5234,
      minElevationDeg: 25,
      wallNowMs: now.getTime(),
    };
    const raised = findScrubWindows({ ...base, filter: "raised" });
    const all = findScrubWindows({ ...base, filter: "all" });
    const lviv = PLACES.find((p) => p.id === "lviv");
    assert.ok(lviv);
    const atLviv = findScrubWindows({
      ...base,
      filter: "raised",
      lat: lviv.lat,
      lon: lviv.lon,
    });

    assert.ok(raised.length > 0, "expected raised windows over Kyiv");
    assert.ok(unionMinutes(all) >= unionMinutes(raised));
    assert.notDeepEqual(
      raised.map((w) => w.start),
      atLviv.map((w) => w.start),
    );

    const anchor = scrubAnchorMs(now.getTime());
    const searchFrom = anchor - CLOCK_WINDOW_MS - SCRUB_EDGE_PAD_MS;
    const searchTo = anchor + CLOCK_WINDOW_MS + SCRUB_EDGE_PAD_MS;
    for (let i = 0; i < raised.length; i++) {
      const w = raised[i];
      assert.ok(w.start >= searchFrom - 1);
      assert.ok(w.end <= searchTo + 1);
      assert.ok(w.end > w.start);
      assert.ok(w.end - w.start >= catalog.minPassSeconds * 1000);
      if (i > 0) assert.ok(w.start > raised[i - 1].end);
    }

    const bands = scrubBands(raised, now.getTime());
    assert.ok(bands.length > 0);
    const fullyInside = bands.find(
      (b) => b.aos > now.getTime() - CLOCK_WINDOW_MS && b.los < now.getTime() + CLOCK_WINDOW_MS,
    );
    assert.ok(fullyInside);
    assert.equal(fullyInside.visibleStart, fullyInside.aos);
    const hold = holdFromTarget(fullyInside.aos, now.getTime());
    assert.ok(hold);
    assert.equal(hold.at, fullyInside.aos);
    assert.equal(hold.clamped, false);
  });
});

describe("timezone day bounds", () => {
  it("puts Kyiv midnight ahead of UTC", () => {
    const noonUtc = new Date("2026-09-20T12:00:00Z");
    const { start, end } = zonedDayBounds(noonUtc, "Europe/Kyiv");
    assert.equal(start.toISOString(), "2026-09-19T21:00:00.000Z");
    assert.equal(end.toISOString(), "2026-09-20T21:00:00.000Z");
  });
});

describe("footprint antimeridian split", () => {
  it("keeps a Ukraine-local ring as one drawable polygon", () => {
    const ring = footprintRing(50.45, 30.52, 500, 25);
    assert.equal(ringIsDrawable(ring), true);
    const parts = splitAntimeridianRing(ring);
    assert.equal(parts.length, 1);
    assert.equal(ringIsDrawable(parts[0]), true);
    assert.ok(ringLonSpan(parts[0]) < 40);
  });

  it("does not hand Leaflet a world-spanning band near ±180", () => {
    const ring = footprintRing(48, 179.5, 800, 25);
    // Raw normalized coordinates jump across the date line — that is the bug.
    assert.ok(maxLonJump(ring) > 180 || ringLonSpan(ring) >= 180);
    const parts = splitAntimeridianRing(ring);
    assert.ok(parts.length >= 1);
    for (const part of parts) {
      assert.equal(ringIsDrawable(part), true);
      assert.ok(maxLonJump(part) < 180, `jump ${maxLonJump(part)}`);
      assert.ok(ringLonSpan(part) < 180, `span ${ringLonSpan(part)}`);
    }
  });

  it("drops a polar wrap instead of filling a latitude band", () => {
    const ring = footprintRing(88, 30, 800, 10);
    const parts = splitAntimeridianRing(ring);
    assert.equal(parts.length, 0);
  });
});
