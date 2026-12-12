import { SearchTime } from "../search-time.ts";
import type { Bedroom } from "../bedroom.ts";
import type { Equipment } from "../equipment.ts";
import type { Hotel } from "../hotel.ts";
import { Outcome } from "../objective.ts";
import { EquipAction } from "../plan.ts";
import { seededRandom, type Random } from "../seeded-random.ts";
import { isWorthInstalling } from "./worth.ts";

/** Restarts of the search over the table from its best choices, each after a few random changes. */
const RESTARTS = 60;
const CHANGES_PER_RESTART = 4;
const SEED = 20261212;

/**
 * The equipment chosen from a table of what each piece, or each pair, adds
 * in each bedroom on its own: gains that mostly add up, since equipment acts
 * on its own bedroom. A local search over the table climbs until nothing
 * adds anything, then starts again from its best choices after a few random
 * changes: thousands of choices in a few milliseconds. The outcome then
 * counts what the table leaves out. Null when out of time or when nothing
 * is worth installing.
 *
 * @spec equip.local-search
 * @spec equip.slots
 * @spec equip.no-duplicate
 * @spec equip.from-inventory
 */
export function tableInstallations(hotel: Hotel, placed: Outcome, time: SearchTime): Outcome | null {
  const rows = rowsOf(placed, time);
  if (rows === null || rows.length === 0) return null;
  const table = new GainsTable(rows, placed.reached);
  const random = seededRandom(SEED);

  table.climb(random);
  let best = table.choices();
  for (let restart = 0; restart < RESTARTS && !time.isOver(); restart++) {
    for (let change = 0; change < CHANGES_PER_RESTART; change++) table.changeAtRandom(random);
    table.climb(random);
    if (table.total > best.total) best = table.choices();
    else table.backTo(best);
  }
  return Outcome.of(hotel, [...placed.actions, ...table.installationsOf(best)]);
}

/** One way to equip a bedroom, and what it adds to the plan when no other bedroom changes. */
type Option = { equipment: readonly Equipment[]; gain: number };

/** A bedroom of the table, with the options that add something there. */
type Row = { bedroomId: string; options: readonly Option[] };

/** The option chosen in each row, and what they add together. */
type Choices = { options: readonly number[]; total: number };

/** In place of an option: the bedroom receives nothing. */
const NOTHING = -1;
const NO_KIND: readonly number[] = [];

/** The rows of the occupied bedrooms where something is worth installing; null when out of time. */
function rowsOf(placed: Outcome, time: SearchTime): Row[] | null {
  const rows: Row[] = [];
  for (const bedroom of placed.reached.occupiedBedrooms()) {
    if (time.isOver()) return null;
    const options = optionsIn(bedroom, placed).filter(option => option.gain > 0);
    if (options.length > 0) rows.push({ bedroomId: bedroom.id, options });
  }
  return rows;
}

/** Each piece of equipment worth installing in this bedroom, and each pair when both slots are free. */
function optionsIn(bedroom: Bedroom, placed: Outcome): Option[] {
  const reached = placed.reached;
  const kinds = reached.inventory.equipment().filter(equipment => isWorthInstalling(equipment, bedroom, reached));
  const gainOf = (outcome: Outcome) => outcome.value.minus(placed.value).amount;
  const hasRoomForAPair = bedroom.freeEquipmentSlots() >= 2;
  const options: Option[] = [];
  kinds.forEach((first, index) => {
    const single = placed.then(new EquipAction({ equipment: first, bedroom: bedroom.id }));
    options.push({ equipment: [first], gain: gainOf(single) });
    if (!hasRoomForAPair) return;
    for (const second of kinds.slice(index + 1)) {
      options.push({ equipment: [first, second], gain: gainOf(single.then(new EquipAction({ equipment: second, bedroom: bedroom.id }))) });
    }
  });
  return options;
}

/** What choosing an option in a row adds, and the rows that give their equipment up for it. */
type Trial = { delta: number; givers: number[] };

/**
 * The table and the option currently chosen in each row. A row that needs
 * a piece the stock no longer has takes it from the row that gains least
 * from it, which then receives nothing.
 *
 * Rows, options and kinds of equipment are counted by their rank, in plain
 * arrays: thousands of choices are tried in a few milliseconds.
 */
class GainsTable {
  readonly #rows: readonly Row[];
  readonly #stocked: readonly Equipment[];
  /** For each row and option, the ranks of its equipment among the stocked ones. */
  readonly #kindsOf: readonly (readonly (readonly number[])[])[];
  readonly #initialStock: Int32Array;
  readonly #stock: Int32Array;
  /** The stock as it would be during a trial. */
  readonly #trialStock: Int32Array;
  readonly #chosen: number[];
  #total = 0;

  constructor(rows: readonly Row[], hotel: Hotel) {
    this.#rows = rows;
    this.#stocked = hotel.inventory.equipment();
    const rank = new Map(this.#stocked.map((equipment, index) => [equipment, index]));
    this.#kindsOf = rows.map(row => row.options.map(option => option.equipment.map(equipment => rank.get(equipment)!)));
    this.#initialStock = Int32Array.from(this.#stocked, equipment => hotel.inventory.copies[equipment]!);
    this.#stock = Int32Array.from(this.#initialStock);
    this.#trialStock = new Int32Array(this.#stocked.length);
    this.#chosen = rows.map(() => NOTHING);
  }

  get total(): number {
    return this.#total;
  }

  choices(): Choices {
    return { options: [...this.#chosen], total: this.#total };
  }

  backTo(choices: Choices): void {
    this.#stock.set(this.#initialStock);
    choices.options.forEach((option, row) => {
      this.#chosen[row] = option;
      for (const kind of this.#kindsIn(row)) this.#stock[kind]!--;
    });
    this.#total = choices.total;
  }

  installationsOf(choices: Choices): EquipAction[] {
    return this.#rows.flatMap((row, index) => {
      const option = choices.options[index]!;
      return option === NOTHING ? [] : row.options[option]!.equipment.map(equipment => new EquipAction({ equipment, bedroom: row.bedroomId }));
    });
  }

  /** Every change that adds something, in rows taken in a random order, until none does. */
  climb(random: Random): void {
    for (let improved = true; improved; ) {
      improved = false;
      for (const row of shuffled(this.#rows.map((_, index) => index), random)) {
        if (this.#chooseBestOptionIn(row)) improved = true;
      }
    }
  }

  changeAtRandom(random: Random): void {
    const row = Math.floor(random() * this.#rows.length);
    const option = Math.floor(random() * (this.#rows[row]!.options.length + 1)) + NOTHING;
    const trial = option === this.#chosen[row] ? null : this.#trialOf(row, option);
    if (trial) this.#choose(row, option, trial);
  }

  /** False when no other option adds anything. */
  #chooseBestOptionIn(row: number): boolean {
    let best: { option: number; trial: Trial } | null = null;
    for (let option = NOTHING; option < this.#rows[row]!.options.length; option++) {
      if (option === this.#chosen[row]) continue;
      const trial = this.#trialOf(row, option);
      if (trial && trial.delta > (best?.trial.delta ?? 0)) best = { option, trial };
    }
    if (best) this.#choose(row, best.option, best.trial);
    return best !== null;
  }

  /** Null when the stock and the other rows cannot provide the equipment of the option. */
  #trialOf(row: number, option: number): Trial | null {
    const stock = this.#trialStock;
    stock.set(this.#stock);
    for (const kind of this.#kindsIn(row)) stock[kind]!++;
    const givers: number[] = [];
    let delta = this.#gainOf(row, option) - this.#gainIn(row);
    for (const kind of this.#kindsFor(row, option)) {
      if (stock[kind] === 0) {
        const giver = this.#cheapestGiverOf(kind, row, givers);
        if (giver === null) return null;
        givers.push(giver);
        delta -= this.#gainIn(giver);
        for (const given of this.#kindsIn(giver)) stock[given]!++;
      }
      stock[kind]!--;
    }
    return { delta, givers };
  }

  /** The row that gains least from its choice, among those holding this kind. */
  #cheapestGiverOf(kind: number, taker: number, alreadyGiving: readonly number[]): number | null {
    let giver: number | null = null;
    for (let row = 0; row < this.#rows.length; row++) {
      if (row === taker || !this.#kindsIn(row).includes(kind) || alreadyGiving.includes(row)) continue;
      if (giver === null || this.#gainIn(row) < this.#gainIn(giver)) giver = row;
    }
    return giver;
  }

  #choose(row: number, option: number, trial: Trial): void {
    for (const emptied of [...trial.givers, row]) {
      for (const kind of this.#kindsIn(emptied)) this.#stock[kind]!++;
      this.#chosen[emptied] = NOTHING;
    }
    this.#chosen[row] = option;
    for (const kind of this.#kindsIn(row)) this.#stock[kind]!--;
    this.#total += trial.delta;
  }

  #gainIn(row: number): number {
    return this.#gainOf(row, this.#chosen[row]!);
  }

  #gainOf(row: number, option: number): number {
    return option === NOTHING ? 0 : this.#rows[row]!.options[option]!.gain;
  }

  #kindsIn(row: number): readonly number[] {
    return this.#kindsFor(row, this.#chosen[row]!);
  }

  #kindsFor(row: number, option: number): readonly number[] {
    return option === NOTHING ? NO_KIND : this.#kindsOf[row]![option]!;
  }
}

/** Shuffles in place. */
function shuffled<Element>(elements: Element[], random: Random): Element[] {
  for (let index = elements.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [elements[index], elements[other]] = [elements[other]!, elements[index]!];
  }
  return elements;
}
