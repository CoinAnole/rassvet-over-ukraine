import type { GroupDef, LiveObject } from "./types.ts";

/** CSS variables for launch-batch colors. Distinct from map status colors. */
export const BATCH_COLOR_VARS = [
  "--color-batch-1",
  "--color-batch-2",
  "--color-batch-3",
  "--color-batch-4",
  "--color-batch-5",
  "--color-batch-6",
  "--color-batch-7",
] as const;

export const STATUS_COLOR_VARS = [
  "--color-status-raised",
  "--color-status-climbing",
  "--color-status-stuck",
  "--color-status-pending",
  "--color-status-reentering",
  "--color-status-decay",
  "--color-status-stale",
  "--color-muted",
  "--color-accent",
] as const;

export function legendGroups(groups: GroupDef[]): GroupDef[] {
  return groups.filter((group) => group.id !== "unassigned");
}

export function batchColor(groupId: string, groups: GroupDef[]): string {
  const listed = legendGroups(groups);
  const index = listed.findIndex((group) => group.id === groupId);
  if (index < 0) return "var(--color-subtle)";
  return `var(${BATCH_COLOR_VARS[index % BATCH_COLOR_VARS.length]})`;
}

export function groupKind(groupId: string, groups: GroupDef[]): GroupDef["kind"] | undefined {
  return groups.find((group) => group.id === groupId)?.kind;
}

export function isExperimentalGroup(groupId: string, groups: GroupDef[]): boolean {
  return groupKind(groupId, groups) === "experimental";
}

/** Chart rows: launch-group filter still wins. Otherwise experimental sats stay off until asked. */
export function chartObjects(
  rows: LiveObject[],
  opts: { group: string; includeExperimental: boolean; groups: GroupDef[] },
): LiveObject[] {
  return rows.filter((obj) => {
    if (opts.group !== "all" && obj.group !== opts.group) return false;
    if (
      opts.group === "all" &&
      !opts.includeExperimental &&
      isExperimentalGroup(obj.group, opts.groups)
    ) {
      return false;
    }
    return true;
  });
}

export type KindBreakdown = {
  total: number;
  production: number;
  experimental: number;
};

/** Padded days-since-launch domain that still contains every plotted point. */
export function chartDayDomain(days: number[]): [number, number] {
  if (days.length === 0) return [0, 30];
  const min = Math.min(...days);
  const max = Math.max(...days);
  const pad = Math.max(4, (max - min) * 0.06);
  return [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)];
}

export function raisedKindBreakdown(objects: LiveObject[], groups: GroupDef[]): KindBreakdown {
  const raised = objects.filter((obj) => obj.status === "raised");
  let production = 0;
  let experimental = 0;
  for (const obj of raised) {
    const kind = groupKind(obj.group, groups);
    if (kind === "production") production += 1;
    else if (kind === "experimental") experimental += 1;
  }
  return { total: raised.length, production, experimental };
}
