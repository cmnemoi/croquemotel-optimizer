import assert from "node:assert/strict";
import type { Item } from "../../src/core/domain/item.ts";
import type { ResearchLevels } from "../../src/core/domain/research.ts";
import type { BedroomDeclaration, GuestDeclaration, LabDeclaration, GuestTraits, HotelDriver, ServiceMachineDeclaration, WaitingGuestDeclaration } from "./hotel-driver.ts";

export const NO_RESEARCH: ResearchLevels = { satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 };
export const NOON = { day: 5000, hour: 12 };

const ORDINARY_GUEST: GuestTraits = {
  family: "witch",
  vip: false,
  likes: [],
  dislikes: [],
  emits: [],
  masteryBonus: 0,
  bonus: 0,
  troubles: 0,
  movePenalty: 0,
};

/** Business language of the scenarios; defaults describe the most ordinary hotel. */
export class HotelDsl {
  readonly #driver: HotelDriver;

  constructor(driver: HotelDriver) {
    this.#driver = driver;
    driver.declareTime(NOON);
    driver.declareHotelLevel(1);
    driver.declareResearch(NO_RESEARCH);
  }

  isAt(time: { day?: number; hour: number }): void {
    this.#driver.declareTime({ ...NOON, ...time });
  }

  isAtLevel(level: number): void {
    this.#driver.declareHotelLevel(level);
  }

  hasResearch(research: Partial<ResearchLevels>): void {
    this.#driver.declareResearch({ ...NO_RESEARCH, ...research });
  }

  hasBedroom(alias: string, bedroom: Pick<BedroomDeclaration, "floor" | "position"> & Partial<BedroomDeclaration>): void {
    this.#driver.declareBedroom(alias, {
      level: 1,
      damages: 0,
      equipment: [],
      staffInside: false,
      constructionEndsInHours: null,
      forgottenItem: null,
      ...bedroom,
    });
  }

  hasLab(alias: string, lab: Pick<LabDeclaration, "floor" | "position"> & Partial<LabDeclaration>): void {
    this.#driver.declareLab(alias, { busyForHours: null, constructionEndsInHours: null, ...lab });
  }

  hasServiceMachine(machine: ServiceMachineDeclaration): void {
    this.#driver.declareServiceMachine(machine);
  }

  async thenGuestHasLeftTheHotel(guestAlias: string): Promise<void> {
    assert.equal(await this.#driver.isInHotel(guestAlias), false, `${guestAlias} should no longer be in the hotel`);
  }

  hasInStock(item: Item, count = 1): void {
    this.#driver.declareStock(item, count);
  }

  hasTokens(count: number): void {
    this.#driver.declareTokens(count);
  }

  hasMoney(amount: number): void {
    this.#driver.declareMoney(amount);
  }

  async thenTokensLeftAre(count: number): Promise<void> {
    assert.equal(await this.#driver.tokensLeft(), count, "tokens left");
  }

  hasIdleStaff(count = 1): void {
    this.#driver.declareIdleStaff(count);
  }

  async thenStaffAttendsTo(rooms: string[]): Promise<void> {
    assert.deepEqual((await this.#driver.attendedRooms()).sort(), [...rooms].sort(), "bedrooms where a staff member gives attentions");
  }

  async thenStaffRepairs(rooms: string[]): Promise<void> {
    assert.deepEqual((await this.#driver.repairedRooms()).sort(), [...rooms].sort(), "bedrooms a staff member repairs");
  }

  hasLodgedGuest(alias: string, guest: Pick<GuestDeclaration, "room"> & Partial<GuestDeclaration>): void {
    this.#driver.declareLodgedGuest(alias, { ...ORDINARY_GUEST, leavesAfterNights: 1, ...guest });
  }

  hasWaitingGuest(alias: string, guest: Partial<WaitingGuestDeclaration> = {}): void {
    this.#driver.declareWaitingGuest(alias, { ...ORDINARY_GUEST, stayNights: 1, ...guest });
  }

  refusesToPlace(guestAlias: string, reason: string): void {
    this.#driver.refuseToPlace(guestAlias, reason);
  }

  welcomesWaitingGuest(alias: string, guest: Partial<WaitingGuestDeclaration> = {}): void {
    this.#driver.welcomeWaitingGuest(alias, { ...ORDINARY_GUEST, stayNights: 1, ...guest });
  }

  serverAnnouncesSatisfaction(guestAlias: string, satisfaction: number): void {
    this.#driver.makeServerAnnounce(guestAlias, satisfaction);
  }

  async thenGameShowsGuestIn(guestAlias: string, room: string): Promise<void> {
    assert.equal(await this.#driver.roomShownByGameOf(guestAlias), room, `the game should show ${guestAlias} in ${room}`);
  }

  async thenGuestIsIn(guestAlias: string, room: string): Promise<void> {
    assert.equal(await this.#driver.roomOf(guestAlias), room, `${guestAlias} should be in ${room}`);
  }

  async thenGuestIsWaiting(guestAlias: string): Promise<void> {
    assert.equal(await this.#driver.roomOf(guestAlias), null, `${guestAlias} should still be waiting`);
  }

  async thenNightGainIs(guestAlias: string, expected: number): Promise<void> {
    assert.equal(await this.#driver.nightGainOf(guestAlias), expected, `night gain of ${guestAlias} in C€`);
  }

  async thenSatisfactionIs(guestAlias: string, expected: number): Promise<void> {
    assert.equal(await this.#driver.satisfactionOf(guestAlias), expected, `satisfaction of ${guestAlias}`);
  }
}
