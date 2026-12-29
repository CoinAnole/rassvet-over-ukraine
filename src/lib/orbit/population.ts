import { getObjectsConfig } from "../catalog/build.ts";
import type { LiveObject, PopulationFilter } from "../catalog/types.ts";

const productionGroups = new Set(
  getObjectsConfig()
    .groups.filter((g) => g.kind === "production")
    .map((g) => g.id),
);

const experimentalGroups = new Set(
  getObjectsConfig()
    .groups.filter((g) => g.kind === "experimental")
    .map((g) => g.id),
);

export function isProductionGroup(group: string): boolean {
  return productionGroups.has(group);
}

export function isExperimentalGroup(group: string): boolean {
  return experimentalGroups.has(group);
}

/** Production object still on orbit and below the 450 km raised gate. */
export function isLowProduction(obj: LiveObject): boolean {
  if (!isProductionGroup(obj.group)) return false;
  if (obj.status === "decayed" || obj.status === "reentering" || obj.status === "missing") {
    return false;
  }
  if (!obj.omm) return false;
  return obj.status !== "raised";
}

/** Whether this object is propagated for the coverage set the clock is using. */
export function inPopulation(obj: LiveObject, filter: PopulationFilter): boolean {
  if (obj.status === "decayed" || obj.status === "reentering" || obj.status === "missing")
    return false;
  if (!obj.omm) return false;
  if (filter === "all") return true;
  if (filter === "raised") return obj.status === "raised";
  if (filter === "prod-raised") return obj.status === "raised" && productionGroups.has(obj.group);
  if (filter === "climbing") return obj.status === "climbing";
  if (filter === "prod-low") return isLowProduction(obj);
  return obj.group === filter;
}
