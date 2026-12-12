import { PLACEABLE_EQUIPMENT, type Equipment } from "./equipment.ts";
import { USABLE_ITEMS, isUsable, type Item, type UsableItem } from "./item.ts";
import { Integer } from "./values/number-sets.ts";

const COUNTS = Integer.from(0);
/** In a stable order, so that the hotel's fingerprint does not depend on the server's. */
const KNOWN_ITEMS: readonly Item[] = [...PLACEABLE_EQUIPMENT, ...USABLE_ITEMS];

/**
 * The items in stock that the plan can install or use, by copies, and how
 * many items the pocket holds in all: a beginner with few items gets one on
 * every departure.
 *
 * @spec snapshot.inventory
 */
export class Inventory {
  static readonly EMPTY = new Inventory({}, 0);

  readonly copies: Readonly<Partial<Record<Item, number>>>;
  /** Every item in the player's pocket, those the plan does not use included. */
  readonly itemsInPocket: number;

  private constructor(copies: Partial<Record<Item, number>>, itemsInPocket: number) {
    this.copies = copies;
    this.itemsInPocket = itemsInPocket;
  }

  /** Items the plan cannot use are only counted among the other items. */
  static of(copies: Partial<Record<Item, number>>, otherItems = 0): Inventory {
    const counted = Object.entries(copies).map(([item, count]) => [item, COUNTS.require(count, "A count of items")] as const);
    const inStock = KNOWN_ITEMS.flatMap(item => counted.filter(([name, count]) => name === item && count > 0));
    const total = counted.reduce((sum, [, count]) => sum + count, COUNTS.require(otherItems, "A count of items"));
    return new Inventory(Object.fromEntries(inStock), total);
  }

  has(item: Item): boolean {
    return (this.copies[item] ?? 0) > 0;
  }

  equipment(): Equipment[] {
    return (Object.keys(this.copies) as Item[]).filter((item): item is Equipment => !isUsable(item));
  }

  usableItems(): UsableItem[] {
    return (Object.keys(this.copies) as Item[]).filter(isUsable);
  }

  isEmpty(): boolean {
    return Object.keys(this.copies).length === 0;
  }

  withOne(item: Item): Inventory {
    return new Inventory(Inventory.of({ ...this.copies, [item]: (this.copies[item] ?? 0) + 1 }).copies, this.itemsInPocket + 1);
  }

  withoutOne(item: Item): Inventory {
    return new Inventory(Inventory.of({ ...this.copies, [item]: this.copies[item]! - 1 }).copies, this.itemsInPocket - 1);
  }
}
