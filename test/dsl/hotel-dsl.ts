import assert from "node:assert/strict";
import type { ResearchBonuses } from "../../src/core/domain/hotel.ts";
import type { BedroomDeclaration, GuestDeclaration, HotelDriver } from "./hotel-driver.ts";

const NO_RESEARCH: ResearchBonuses = { satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 };

/** Business language of the scenarios; defaults describe the most ordinary hotel. */
export class HotelDsl {
  readonly #driver: HotelDriver;

  constructor(driver: HotelDriver) {
    this.#driver = driver;
    driver.declareHotelLevel(1);
    driver.declareResearch(NO_RESEARCH);
  }

  isAtLevel(level: number): void {
    this.#driver.declareHotelLevel(level);
  }

  hasResearch(research: Partial<ResearchBonuses>): void {
    this.#driver.declareResearch({ ...NO_RESEARCH, ...research });
  }

  hasBedroom(alias: string, bedroom: Pick<BedroomDeclaration, "floor" | "position"> & Partial<BedroomDeclaration>): void {
    this.#driver.declareBedroom(alias, { level: 1, damages: 0, equipment: [], ...bedroom });
  }

  hasLodgedGuest(alias: string, guest: Pick<GuestDeclaration, "room"> & Partial<GuestDeclaration>): void {
    this.#driver.declareLodgedGuest(alias, {
      family: "witch",
      vip: false,
      likes: [],
      dislikes: [],
      emits: [],
      masteryBonus: 0,
      bonus: 0,
      troubles: 0,
      movePenalty: 0,
      ...guest,
    });
  }

  async thenNightGainIs(guestAlias: string, expected: number): Promise<void> {
    assert.equal(await this.#driver.nightGainOf(guestAlias), expected, `night gain of ${guestAlias} in C€`);
  }

  async thenSatisfactionIs(guestAlias: string, expected: number): Promise<void> {
    assert.equal(await this.#driver.satisfactionOf(guestAlias), expected, `satisfaction of ${guestAlias}`);
  }
}
