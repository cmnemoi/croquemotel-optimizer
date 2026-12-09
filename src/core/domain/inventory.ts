import { PLACEABLE_EQUIPMENT, type Equipment } from "./equipment.ts";
import { Integer } from "./values/number-sets.ts";

/**
 * The equipment in stock that the plan can place, by copies. Other items do
 * not change the plan, so they stay out: buying one keeps the plan cached.
 *
 * @spec snapshot.inventory
 */
export class Inventory {
  static readonly EMPTY = new Inventory({});

  /** In a stable order, so that the hotel's fingerprint does not depend on the server's. */
  readonly copies: Readonly<Partial<Record<Equipment, number>>>;

  private constructor(copies: Partial<Record<Equipment, number>>) {
    this.copies = copies;
  }

  static of(copies: Partial<Record<Equipment, number>>): Inventory {
    const inStock = PLACEABLE_EQUIPMENT.filter(equipment => (copies[equipment] ?? 0) > 0).map(equipment => [
      equipment,
      Integer.from(0).require(copies[equipment]!, "A count of items"),
    ]);
    return new Inventory(Object.fromEntries(inStock));
  }

  equipment(): Equipment[] {
    return Object.keys(this.copies) as Equipment[];
  }

  isEmpty(): boolean {
    return this.equipment().length === 0;
  }

  withoutOne(equipment: Equipment): Inventory {
    return Inventory.of({ ...this.copies, [equipment]: this.copies[equipment]! - 1 });
  }
}
