import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mapLegendStatuses, satDotClass, statusColor } from "./map-display.ts";

describe("satDotClass", () => {
  it("keeps each status color when the satellite is selected", () => {
    assert.equal(satDotClass("raised", false), "sat-dot sat-dot-raised");
    assert.equal(satDotClass("climbing", false), "sat-dot sat-dot-climbing");
    assert.equal(satDotClass("stuck", false), "sat-dot sat-dot-stuck");
    assert.equal(satDotClass("pending", false), "sat-dot sat-dot-pending");
    assert.equal(satDotClass("decayed", false), "sat-dot sat-dot-decayed");

    assert.equal(satDotClass("raised", true), "sat-dot sat-dot-raised sat-dot-selected");
    assert.equal(satDotClass("climbing", true), "sat-dot sat-dot-climbing sat-dot-selected");
    assert.equal(satDotClass("stuck", true), "sat-dot sat-dot-stuck sat-dot-selected");
    assert.equal(satDotClass("pending", true), "sat-dot sat-dot-pending sat-dot-selected");
    assert.equal(satDotClass("decayed", true), "sat-dot sat-dot-decayed sat-dot-selected");
  });

  it("does not paint a selected low satellite as raised", () => {
    assert.equal(satDotClass("stuck", true).includes("sat-dot-raised"), false);
    assert.equal(satDotClass("climbing", true).includes("sat-dot-raised"), false);
    assert.equal(satDotClass("pending", true).includes("sat-dot-raised"), false);
  });
});

describe("statusColor", () => {
  it("maps footprint and track paint to the same status tokens as the dots", () => {
    assert.equal(statusColor("raised"), "var(--color-status-raised)");
    assert.equal(statusColor("climbing"), "var(--color-status-climbing)");
    assert.equal(statusColor("stuck"), "var(--color-status-stuck)");
    assert.equal(statusColor("pending"), "var(--color-status-pending)");
    assert.equal(statusColor("decayed"), "var(--color-status-decay)");
  });
});

describe("mapLegendStatuses", () => {
  it("lists only statuses present on the current map, in legend order", () => {
    assert.deepEqual(mapLegendStatuses([{ status: "raised" }, { status: "raised" }]), ["raised"]);
    assert.deepEqual(
      mapLegendStatuses([
        { status: "pending" },
        { status: "stuck" },
        { status: "climbing" },
        { status: "raised" },
      ]),
      ["raised", "climbing", "stuck", "pending"],
    );
    assert.deepEqual(mapLegendStatuses([{ status: "stuck" }, { status: "pending" }]), [
      "stuck",
      "pending",
    ]);
  });

  it("omits decayed and empty maps from the four-status legend", () => {
    assert.deepEqual(mapLegendStatuses([]), []);
    assert.deepEqual(mapLegendStatuses([{ status: "decayed" }]), []);
  });
});
