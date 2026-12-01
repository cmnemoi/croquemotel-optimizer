import type { Damage } from "./values/damage.ts";
import type { Effects } from "./values/effects.ts";
import type { RoomLevel } from "./values/room-level.ts";

export type GuestFamily =
  | "witch"
  | "capitalist"
  | "pyromaniac"
  | "abomination"
  | "zombie"
  | "hypnoCat"
  | "blob"
  | "deafFish"
  | "hysteric"
  | "plant"
  | "ghost"
  | "bomb"
  | "parcel";

export type Equipment =
  | "radiator"
  | "humidifier"
  | "hifi"
  | "dj"
  | "mummy"
  | "buffet"
  | "oldBuffet"
  | "friend"
  | "isolation"
  | "mattress"
  | "fireworks"
  | "diamondBed"
  | "cupboard";

/** Where a guest stands in their stay. Hours are game hours, as the server counts them. */
export type Stay = { kind: "waiting"; nights: number } | { kind: "lodged"; departureHours: number };

export type Guest = {
  id: string;
  stay: Stay;
  family: GuestFamily;
  isVip: boolean;
  likes: Effects;
  dislikes: Effects;
  emits: Effects;
  /** Base bonus from a monster mastery, frozen when the guest was born. */
  masteryBonus: number;
  /** Bonuses already received: attentions, services, gifts, happy events. */
  bonus: number;
  /** Troubles already suffered: sacrifices seen, unhappy events. */
  troubles: number;
  movePenalty: number;
};

export type Bedroom = {
  id: string;
  floor: number;
  position: number;
  level: RoomLevel;
  damage: Damage;
  equipment: Equipment[];
  guest: Guest | null;
  /** Game hour when the current construction ends, if any. */
  constructionEndHours: number | null;
  forgottenItem: string | null;
  hasStaff: boolean;
};

/** Levels of the lab talents the rules read. */
export type ResearchBonuses = {
  satisfactionBonus: number;
  bombMastery: number;
  deafFishMastery: number;
  plantMastery: number;
};

/** What the rules read about the hotel at one instant. */
export type HotelSnapshot = {
  /** The server's game hour at the instant of the snapshot. */
  now: number;
  level: number;
  research: ResearchBonuses;
  bedrooms: Bedroom[];
  waitingGuests: Guest[];
};

/** A text that changes whenever something the rules read changes, except the clock. */
export function describeHotel(hotel: HotelSnapshot): string {
  const { now: _clock, ...withoutClock } = hotel;
  return JSON.stringify(withoutClock, (_key, value) => (value && typeof value.list === "function" ? value.list() : value));
}
