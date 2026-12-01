import { Integer } from "./values/number-sets.ts";

export type ResearchLevels = {
  satisfactionBonus: number;
  bombMastery: number;
  deafFishMastery: number;
  plantMastery: number;
};

const TALENT_LEVELS = Integer.from(0);

/**
 * Levels of the lab talents the rules read.
 *
 * @spec snapshot.whole-counts
 */
export class ResearchBonuses {
  readonly satisfactionBonus: number;
  readonly bombMastery: number;
  readonly deafFishMastery: number;
  readonly plantMastery: number;

  constructor(levels: ResearchLevels) {
    this.satisfactionBonus = TALENT_LEVELS.require(levels.satisfactionBonus, "The satisfaction bonus");
    this.bombMastery = TALENT_LEVELS.require(levels.bombMastery, "The bomb mastery");
    this.deafFishMastery = TALENT_LEVELS.require(levels.deafFishMastery, "The deaf fish mastery");
    this.plantMastery = TALENT_LEVELS.require(levels.plantMastery, "The plant mastery");
  }
}
