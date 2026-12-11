import { PLACEABLE_EQUIPMENT, type Equipment } from "./equipment.ts";
import { Integer } from "./values/number-sets.ts";

const COUNTS = Integer.from(0);

/**
 * The equipment in stock that the plan can place, by copies, and how many
 * items the pocket holds in all: a beginner with few items gets one on
 * every departure.
 *
 * @spec snapshot.inventory
 */
export class Inventory {
  static readonly EMPTY = new Inventory({}, 0);

  /** In a stable order, so that the hotel's fingerprint does not depend on the server's. */
  readonly copies: Readonly<Partial<Record<Equipment, number>>>;
  /** Every item in the player's pocket, those the plan does not use included. */
  readonly itemsInPocket: number;

  private constructor(copies: Partial<Record<Equipment, number>>, itemsInPocket: number) {
    this.copies = copies;
    this.itemsInPocket = itemsInPocket;
  }

  /** Equipment the plan cannot place is only counted among the other items. */
  static of(copies: Partial<Record<Equipment, number>>, otherItems = 0): Inventory {
    const counted = Object.entries(copies).map(([equipment, count]) => [equipment, COUNTS.require(count, "A count of items")] as const);
    const inStock = PLACEABLE_EQUIPMENT.flatMap(equipment => counted.filter(([name, count]) => name === equipment && count > 0));
    const total = counted.reduce((sum, [, count]) => sum + count, COUNTS.require(otherItems, "A count of items"));
    return new Inventory(Object.fromEntries(inStock), total);
  }

  equipment(): Equipment[] {
    return Object.keys(this.copies) as Equipment[];
  }

  isEmpty(): boolean {
    return this.equipment().length === 0;
  }

  withoutOne(equipment: Equipment): Inventory {
    return new Inventory(Inventory.of({ ...this.copies, [equipment]: this.copies[equipment]! - 1 }).copies, this.itemsInPocket - 1);
  }
}
