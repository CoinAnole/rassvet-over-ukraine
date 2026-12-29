import type { LiveObject, PopulationFilter } from "./types.ts";
import {
  inPopulation,
  isExperimentalGroup,
  isLowProduction,
  isProductionGroup,
} from "../orbit/population.ts";

export const STATUS_FILTERS: readonly PopulationFilter[] = [
  "prod-raised",
  "raised",
  "climbing",
  "prod-low",
  "all",
];

export const BATCH_FILTERS: readonly PopulationFilter[] = [
  "exp-2023",
  "exp-2024",
  "prod-2026-03",
  "prod-2026-07",
  "prod-2026-12",
];

export type SetBreakdown = {
  shown: number;
  omittedLowProduction: number;
  omittedExperimental: number;
  omittedRaisedProduction: number;
  omittedReentering: number;
  reentered: number;
};

/** Counts for the home-page summary: what the current filter shows and what it leaves out. */
export function setBreakdown(objects: LiveObject[], filter: PopulationFilter): SetBreakdown {
  let shown = 0;
  let omittedLowProduction = 0;
  let omittedExperimental = 0;
  let omittedRaisedProduction = 0;
  let omittedReentering = 0;
  let reentered = 0;

  for (const obj of objects) {
    if (obj.status === "decayed") {
      reentered += 1;
      continue;
    }
    if (obj.status === "reentering") {
      omittedReentering += 1;
      continue;
    }
    if (inPopulation(obj, filter)) {
      shown += 1;
      continue;
    }
    if (!inPopulation(obj, "all")) continue;
    if (isExperimentalGroup(obj.group)) {
      omittedExperimental += 1;
      continue;
    }
    if (isProductionGroup(obj.group) && obj.status === "raised") {
      omittedRaisedProduction += 1;
      continue;
    }
    if (isLowProduction(obj)) omittedLowProduction += 1;
  }

  return {
    shown,
    omittedLowProduction,
    omittedExperimental,
    omittedRaisedProduction,
    omittedReentering,
    reentered,
  };
}

export function populationCount(objects: LiveObject[], filter: PopulationFilter): number {
  return objects.filter((obj) => inPopulation(obj, filter)).length;
}
