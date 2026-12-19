import { Money } from "../../src/core/domain/values/money.ts";
import { ItemValuation } from "../../src/core/domain/item.ts";
import { Bedroom } from "../../src/core/domain/bedroom.ts";
import { Hotel } from "../../src/core/domain/hotel.ts";
import { Inventory } from "../../src/core/domain/inventory.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { Effects } from "../../src/core/domain/values/effects.ts";
import { GameHour } from "../../src/core/domain/values/game-hour.ts";
import { HotelLevel } from "../../src/core/domain/values/hotel-level.ts";
import { RoomLevel } from "../../src/core/domain/values/room-level.ts";
import { aBedroom, aGuest, aHotel } from "./hotels.ts";

export function smallStockedHotel(): Hotel {
  const bedrooms = [
    new Bedroom({ ...aBedroom("101", -1), floor: 1 }),
    new Bedroom({ ...aBedroom("102", 0), floor: 1, level: RoomLevel.of(2), damage: Damage.of(2) }),
    new Bedroom({ ...aBedroom("103", 1), floor: 1, damage: Damage.of(5) }),
    new Bedroom({ ...aBedroom("104", 2, null, ["mummy"]), floor: 1 }),
    new Bedroom({ ...aBedroom("202", 0), floor: 2, damage: Damage.of(5) }),
    new Bedroom({ ...aBedroom("204", 2), floor: 2, damage: Damage.of(1) }),
    new Bedroom({ ...aBedroom("203", 1), floor: 2, damage: Damage.of(1) }),
  ];
  const guests = [
    aGuest("Abominanoze", { family: "abomination", likes: Effects.of("food"), dislikes: Effects.of("heat"), emits: Effects.of("heat") }),
    aGuest("Inflafique", { family: "pyromaniac", likes: Effects.of("noise"), dislikes: Effects.of("humidity"), emits: Effects.of("humidity") }),
    aGuest("Frankenpouf", { family: "abomination", dislikes: Effects.of("heat", "smells"), emits: Effects.of("food") }),
    aGuest("Stryleur", { family: "witch", dislikes: Effects.of("heat", "noise"), emits: Effects.of("heat") }),
    aGuest("Volcagus", { family: "pyromaniac", dislikes: Effects.of("humidity", "noise"), emits: Effects.of("noise") }),
  ];
  const inventory = Inventory.of({ radiator: 1, humidifier: 1, isolation: 1, fireworks: 1, friend: 5, present: 2 }, 5);
  // The optima the tests pin were worked out when a token was worth 3 C€.
  return new Hotel({ ...aHotel(bedrooms, guests, inventory), level: HotelLevel.of(3), now: GameHour.of(5737 * 24 + 22), valuation: ItemValuation.atRate(Money.of(3)) });
}
