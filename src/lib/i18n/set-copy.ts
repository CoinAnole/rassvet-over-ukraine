import type { Lang, PopulationFilter } from "../catalog/types.ts";
import type { SetBreakdown } from "../catalog/set-summary.ts";
import { getDict } from "./index.ts";

function fill(template: string, vars: Record<string, string | number>): string {
  let out = template;
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{${key}}`, String(value));
  }
  return out;
}

export function satelliteOptionLabel(lang: Lang, filter: PopulationFilter, count: number): string {
  return `${getDict(lang).population[filter]} (${count})`;
}

export function emptySetMessage(lang: Lang, filter: PopulationFilter): string {
  const empty = getDict(lang).emptySet;
  return empty[filter] ?? empty.other;
}

export function catalogSummaryText(
  lang: Lang,
  filter: PopulationFilter,
  breakdown: SetBreakdown,
): string {
  const t = getDict(lang).summary;
  const parts: string[] = [fill(t.showing, { n: breakdown.shown, shown: t.shown[filter] })];
  const omitted: string[] = [];
  if (breakdown.omittedLowProduction > 0) {
    omitted.push(fill(t.omittedLow, { n: breakdown.omittedLowProduction }));
  }
  if (breakdown.omittedExperimental > 0) {
    omitted.push(fill(t.omittedExperimental, { n: breakdown.omittedExperimental }));
  }
  if (breakdown.omittedRaisedProduction > 0) {
    omitted.push(fill(t.omittedRaisedProduction, { n: breakdown.omittedRaisedProduction }));
  }
  if (breakdown.omittedReentering > 0) {
    omitted.push(fill(t.omittedReentering, { n: breakdown.omittedReentering }));
  }
  if (omitted.length > 0) parts.push(fill(t.notShown, { parts: omitted.join(", ") }));
  if (breakdown.reentered > 0) parts.push(fill(t.reentered, { n: breakdown.reentered }));
  return parts.join(" ");
}
