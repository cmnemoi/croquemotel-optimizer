import { Integer } from "./values/number-sets.ts";

export type ResearchLevels = {
  satisfactionBonus: number;
  bombMastery: number;
  deafFishMastery: number;
  plantMastery: number;
  /** Bricol-boys. */
  repairCost?: number;
  /** Chambres renforcées. */
  damageResistance?: number;
  /** Maîtrise : Pyromanes. */
  fireMastery?: number;
  /** Racket. */
  itemDrop?: number;
  /** Faculté d'adaptation. */
  adaptability?: number;
  /** Larbins économes. */
  attendCost?: number;
  /** Expertise en câlins. */
  attendChance?: number;
  /** Vite fait, bien fait. */
  attendDuration?: number;
  /** Cellule capitonnée. */
  paddedCell?: number;
};

const TALENT_LEVELS = Integer.from(0);
/** `BONUS_MAX`: the formulas read a talent as its level divided by its highest level. */
const HIGHEST_LEVELS = { repairCost: 3, damageResistance: 3, fireMastery: 2, itemDrop: 3, attendCost: 3, attendChance: 3, attendDuration: 3, paddedCell: 3 } as const;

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
  readonly repairCost: number;
  readonly damageResistance: number;
  readonly fireMastery: number;
  readonly itemDrop: number;
  readonly adaptability: number;
  readonly attendCost: number;
  readonly attendChance: number;
  readonly attendDuration: number;
  readonly paddedCell: number;

  constructor(levels: ResearchLevels) {
    this.satisfactionBonus = TALENT_LEVELS.require(levels.satisfactionBonus, "The satisfaction bonus");
    this.bombMastery = TALENT_LEVELS.require(levels.bombMastery, "The bomb mastery");
    this.deafFishMastery = TALENT_LEVELS.require(levels.deafFishMastery, "The deaf fish mastery");
    this.plantMastery = TALENT_LEVELS.require(levels.plantMastery, "The plant mastery");
    this.repairCost = TALENT_LEVELS.require(levels.repairCost ?? 0, "The repair cost talent");
    this.damageResistance = TALENT_LEVELS.require(levels.damageResistance ?? 0, "The damage resistance talent");
    this.fireMastery = TALENT_LEVELS.require(levels.fireMastery ?? 0, "The fire mastery");
    this.itemDrop = TALENT_LEVELS.require(levels.itemDrop ?? 0, "The item drop talent");
    this.adaptability = TALENT_LEVELS.require(levels.adaptability ?? 0, "The adaptability talent");
    this.attendCost = TALENT_LEVELS.require(levels.attendCost ?? 0, "The attention cost talent");
    this.attendChance = TALENT_LEVELS.require(levels.attendChance ?? 0, "The attention chance talent");
    this.attendDuration = TALENT_LEVELS.require(levels.attendDuration ?? 0, "The attention duration talent");
    this.paddedCell = TALENT_LEVELS.require(levels.paddedCell ?? 0, "The padded cell talent");
  }

  /** `talentRatio`: from 0 for a talent never bought to 1 at its highest level. */
  ratioOf(talent: keyof typeof HIGHEST_LEVELS): number {
    return Math.min(1, this[talent] / HIGHEST_LEVELS[talent]);
  }
}
