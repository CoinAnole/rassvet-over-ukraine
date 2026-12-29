import type { LiveObject } from "../catalog/types.ts";

export type MapStatus = LiveObject["status"];

/** Legend order matches the home-page map: raised, climbing, low, rate pending. */
export const MAP_LEGEND_STATUSES = ["raised", "climbing", "stuck", "pending"] as const;

export type MapLegendStatus = (typeof MAP_LEGEND_STATUSES)[number];

const STATUS_DOT_CLASS: Partial<Record<MapStatus, string>> = {
  climbing: "sat-dot-climbing",
  stuck: "sat-dot-stuck",
  pending: "sat-dot-pending",
  decayed: "sat-dot-decayed",
};

/** Marker class for a satellite. Selection adds a ring and keeps the status color. */
export function satDotClass(status: MapStatus, selected: boolean): string {
  const tone = STATUS_DOT_CLASS[status] ?? "sat-dot-raised";
  return selected ? `sat-dot ${tone} sat-dot-selected` : `sat-dot ${tone}`;
}

export function statusColor(status: MapStatus): string {
  if (status === "climbing") return "var(--color-status-climbing)";
  if (status === "stuck") return "var(--color-status-stuck)";
  if (status === "pending") return "var(--color-status-pending)";
  if (status === "decayed") return "var(--color-status-decay)";
  return "var(--color-status-raised)";
}

/** Statuses drawn on the current map, in the existing legend order. */
export function mapLegendStatuses(
  sats: ReadonlyArray<{ status: MapStatus }>,
): MapLegendStatus[] {
  const present = new Set(sats.map((sat) => sat.status));
  return MAP_LEGEND_STATUSES.filter((status) => present.has(status));
}
