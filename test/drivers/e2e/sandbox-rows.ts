import type { Equipment } from "../../../src/core/domain/equipment.ts";
import type { GuestFamily } from "../../../src/core/domain/guest.ts";
import type { Effect } from "../../../src/core/domain/values/effects.ts";
import { EQUIPMENT, FAMILIES } from "../../../src/infrastructure/croquemotel/croquemotel-gateway.ts";

const EFFECT_BITS: Readonly<Record<Effect, number>> = {
  neighborhood: 1,
  humidity: 2,
  heat: 4,
  noise: 8,
  smells: 16,
  food: 32,
};
const GAME_TYPE = Object.fromEntries(Object.entries(FAMILIES).map(([gameType, family]) => [family, gameType])) as Record<GuestFamily, string>;
const GAME_EQUIPMENT = Object.fromEntries(Object.entries(EQUIPMENT).map(([gameName, equipment]) => [equipment, gameName])) as Record<Equipment, string>;

/** The game's own encodings, for writing a hotel straight into the sandbox's database. */
export function gameMask(effects: readonly Effect[]): number {
  return effects.reduce((mask, effect) => mask | EFFECT_BITS[effect], 0);
}

export function gameType(family: GuestFamily): string {
  return GAME_TYPE[family];
}

export function gameEquipment(equipment: Equipment | undefined): string | null {
  return equipment ? GAME_EQUIPMENT[equipment] : null;
}

const TALENT_IDS = { bombMastery: "specBomb", deafFishMastery: "specAqua", plantMastery: "specVegetal" } as const;

export function talentRows(hotelId: number, research: Record<keyof typeof TALENT_IDS, number>) {
  return (Object.keys(TALENT_IDS) as Array<keyof typeof TALENT_IDS>)
    .filter(talent => research[talent] > 0)
    .map(talent => ({ hotelId, talentId: TALENT_IDS[talent], level: research[talent] }));
}
