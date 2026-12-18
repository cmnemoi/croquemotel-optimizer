import type { Equipment } from "../../../src/core/domain/equipment.ts";
import type { GuestFamily } from "../../../src/core/domain/guest.ts";
import type { Effect } from "../../../src/core/domain/values/effects.ts";
import { FAMILIES, GAME_EQUIPMENT_NAMES } from "../../../src/infrastructure/croquemotel/croquemotel-gateway.ts";

const EFFECT_BITS: Readonly<Record<Effect, number>> = {
  neighborhood: 1,
  humidity: 2,
  heat: 4,
  noise: 8,
  smells: 16,
  food: 32,
};
const GAME_TYPE = Object.fromEntries(Object.entries(FAMILIES).map(([gameType, family]) => [family, gameType])) as Record<GuestFamily, string>;

/** The game's own encodings, for writing a hotel straight into the sandbox's database. */
export function gameMask(effects: readonly Effect[]): number {
  return effects.reduce((mask, effect) => mask | EFFECT_BITS[effect], 0);
}

export function gameType(family: GuestFamily): string {
  return GAME_TYPE[family];
}

export function gameEquipment(equipment: Equipment | undefined): string | null {
  return equipment ? GAME_EQUIPMENT_NAMES[equipment] : null;
}

const TALENT_IDS = {
  bombMastery: "specBomb",
  deafFishMastery: "specAqua",
  plantMastery: "specVegetal",
  repairCost: "repairCost",
  damageResistance: "strongRooms",
  fireMastery: "specFire",
  itemDrop: "itemDrop",
  adaptability: "easyMove",
  attendCost: "attendCost",
  attendChance: "attendChance",
  attendDuration: "attendDuration",
  paddedCell: "labFear",
} as const;

export function talentRows(hotelId: number, research: Partial<Record<keyof typeof TALENT_IDS, number>>) {
  return (Object.keys(TALENT_IDS) as Array<keyof typeof TALENT_IDS>)
    .filter(talent => (research[talent] ?? 0) > 0)
    .map(talent => ({ hotelId, talentId: TALENT_IDS[talent], level: research[talent]! }));
}
