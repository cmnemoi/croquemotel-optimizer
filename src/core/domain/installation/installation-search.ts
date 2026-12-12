import type { Bedroom } from "../bedroom.ts";
import { canChangeAnythingWith } from "../equipment.ts";
import type { Hotel } from "../hotel.ts";
import { isUsable, type Item } from "../item.ts";
import { Outcome } from "../objective.ts";
import { EquipAction, UseAction, type Action } from "../plan.ts";
import { seededRandom, type Random } from "../seeded-random.ts";
import { improves } from "./worth.ts";

/** Bedrooms drawn at each step, each tried with every change. */
const BEDROOMS_PER_STEP = 2;
/** Steps without better installations before the search jumps elsewhere: at least this many, or enough to draw each bedroom twice. */
const PATIENCE = 12;
const DRAWS_PER_BEDROOM = 2;
/** Jumps without better installations before the search stops. */
const ROUNDS = 6;
/** Steps a bedroom just changed is left alone: this many, or up to a few more. */
const SHORTEST_REST = 3;
const REST_SPREAD = 5;
/** Random changes in one jump: this many, or up to a few more. */
const FEWEST_CHANGES_PER_JUMP = 2;
const CHANGES_PER_JUMP_SPREAD = 3;
const SEED = 20261212;

/** What the plan installs or uses in each bedroom, in order. */
type Installs = ReadonlyMap<string, readonly Action[]>;

/** New lists for one bedroom, or more when items go from one to another. */
type Change = ReadonlyMap<string, readonly Action[]>;

type State = { outcome: Outcome; installs: Installs };

/**
 * Local search over what each bedroom receives, from the installations
 * given: at each step, the best change in a couple of bedrooms drawn at
 * random (one more item or a pair, one item fewer, one item for another, an
 * item taken from another bedroom), even a worse one, the bedrooms just
 * changed being left alone for a while. When it stops finding better, it
 * jumps from the best installations by a few random changes. The draws come
 * from a fixed seed: the same hotel gives the same plan.
 *
 * @spec equip.local-search
 * @spec equip.from-inventory
 * @spec equip.no-duplicate
 * @spec equip.slots
 * @spec search.deterministic
 */
export function installationSearch(hotel: Hotel, placed: Outcome, seed: Outcome, isOutOfTime: () => boolean): Outcome {
  const search = new InstallationSearch(placed);
  if (search.hasNothingToTry()) return seed;
  const best = search.bestFrom(seed, isOutOfTime);
  return best && improves(best, seed) ? Outcome.of(hotel, best.actions) : seed;
}

class InstallationSearch {
  /** The hotel once the guests are placed, before any installation. */
  readonly #placedHotel: Hotel;
  readonly #placements: readonly Action[];
  /** The bedrooms that may receive something: occupied or damaged. */
  readonly #bedroomIds: readonly string[];
  readonly #rankOf: ReadonlyMap<string, number>;
  readonly #random: Random = seededRandom(SEED);

  constructor(placed: Outcome) {
    this.#placedHotel = placed.reached;
    this.#placements = placed.actions;
    this.#bedroomIds = this.#placedHotel.bedrooms.filter(bedroom => bedroom.guest !== null || bedroom.damage.points > 0).map(bedroom => bedroom.id);
    this.#rankOf = new Map(this.#placedHotel.bedrooms.map((bedroom, index) => [bedroom.id, index]));
  }

  hasNothingToTry(): boolean {
    return this.#bedroomIds.length === 0 || this.#placedHotel.inventory.isEmpty();
  }

  /** Null when the game would refuse the installations to start from. */
  bestFrom(seed: Outcome, isOutOfTime: () => boolean): Outcome | null {
    const start = this.#applied({ outcome: seed, installs: this.#installsOf(seed) }, new Map());
    if (!start) return null;
    let best = start;
    let current = start;
    const resting = new RestingBedrooms();
    const patience = Math.max(PATIENCE, Math.ceil((this.#bedroomIds.length * DRAWS_PER_BEDROOM) / BEDROOMS_PER_STEP));
    let step = 0;
    let stale = 0;
    let rounds = 0;
    while (rounds < ROUNDS && !isOutOfTime()) {
      step++;
      const chosen = this.#bestStepFrom(current, best, resting, step);
      if (chosen) {
        current = chosen.state;
        resting.rest(chosen.change.keys(), step + this.#atLeast(SHORTEST_REST, REST_SPREAD));
        if (improves(current.outcome, best.outcome)) {
          best = current;
          stale = 0;
          rounds = 0;
          continue;
        }
      }
      if (++stale < patience) continue;
      stale = 0;
      rounds++;
      current = this.#jumpedFrom(best);
      resting.clear();
    }
    return best.outcome;
  }

  /** The best change in a couple of bedrooms drawn at random; a resting bedroom only changes for better than the best installations. */
  #bestStepFrom(current: State, best: State, resting: RestingBedrooms, step: number): { state: State; change: Change } | null {
    let chosen: { state: State; change: Change } | null = null;
    for (let draw = 0; draw < BEDROOMS_PER_STEP; draw++) {
      for (const change of this.#changesFor(current, this.#pick(this.#bedroomIds))) {
        const state = this.#applied(current, change);
        if (!state) continue;
        if (resting.isDisturbedBy(change, step) && !state.outcome.value.isGreaterThan(best.outcome.value)) continue;
        if (!chosen || state.outcome.isBetterThan(chosen.state.outcome)) chosen = { state, change };
      }
    }
    return chosen;
  }

  #jumpedFrom(best: State): State {
    let jumped = best;
    for (let changesLeft = this.#atLeast(FEWEST_CHANGES_PER_JUMP, CHANGES_PER_JUMP_SPREAD); changesLeft > 0; changesLeft--) {
      const changes = this.#changesFor(jumped, this.#pick(this.#bedroomIds));
      if (changes.length === 0) continue;
      jumped = this.#applied(jumped, this.#pick(changes)) ?? jumped;
    }
    return jumped;
  }

  /**
   * Every change for this bedroom: one more item, or a pair when both slots
   * are free; one item fewer; one item for another.
   */
  #changesFor(state: State, bedroomId: string): Change[] {
    const bedroom = state.outcome.reached.bedroom(bedroomId);
    const received = state.installs.get(bedroomId) ?? [];
    const sources = this.#sourcesFor(state, bedroomId);
    const available = [...sources.keys()].filter(item => mayMatterIn(bedroom, item));
    const receiving = (kept: readonly Action[], items: readonly Item[]) => changeTo(state.installs, sources, bedroomId, kept, items);

    const changes: Change[] = available.map(item => receiving(received, [item]));
    const hasRoomForAPair = bedroom.equipment.length === 0;
    if (hasRoomForAPair) {
      const equipment = available.filter(item => !isUsable(item));
      equipment.forEach((first, index) => {
        for (const second of equipment.slice(index + 1)) changes.push(receiving(received, [first, second]));
      });
    }
    received.forEach((installed, index) => {
      const others = received.filter((_, at) => at !== index);
      changes.push(new Map([[bedroomId, others]]));
      for (const item of available.filter(other => other !== itemOf(installed))) changes.push(receiving(others, [item]));
    });
    return changes;
  }

  /** Where this bedroom may take each item from: the stock, or one bedroom drawn among those the plan gives it to. */
  #sourcesFor(state: State, bedroomId: string): Sources {
    const holdersOf = new Map<Item, string[]>();
    for (const [holderId, actions] of state.installs) {
      if (holderId === bedroomId) continue;
      for (const action of actions) holdersOf.set(itemOf(action), [...(holdersOf.get(itemOf(action)) ?? []), holderId]);
    }
    const sources = new Map<Item, string | null>();
    for (const item of Object.keys(state.outcome.reached.inventory.copies) as Item[]) sources.set(item, FROM_STOCK);
    for (const [item, holders] of holdersOf) if (!sources.has(item)) sources.set(item, this.#pick(holders));
    return sources;
  }

  /** The state once the bedrooms of the change have their new lists; null when the game would refuse one of their actions. */
  #applied(state: State, change: Change): State | null {
    let inventory = state.outcome.reached.inventory;
    for (const bedroomId of change.keys()) for (const action of state.installs.get(bedroomId) ?? []) inventory = inventory.withOne(itemOf(action));
    let next = state.outcome.reached.withInventory(inventory);
    for (const bedroomId of change.keys()) next = next.withBedroom(this.#placedHotel.bedroom(bedroomId));
    for (const actions of change.values()) {
      for (const action of actions) {
        if (!accepts(next, action)) return null;
        next = action.appliedTo(next);
      }
    }
    const installs = new Map(state.installs);
    for (const [bedroomId, actions] of change) {
      if (actions.length > 0) installs.set(bedroomId, actions);
      else installs.delete(bedroomId);
    }
    return { outcome: state.outcome.rearrangedTo(next, this.#actionsOf(installs)), installs };
  }

  /** The placements, then what each bedroom receives, the bedrooms in the order of the hotel. */
  #actionsOf(installs: Installs): Action[] {
    const inHotelOrder = [...installs.entries()].toSorted(([first], [second]) => this.#rankOf.get(first)! - this.#rankOf.get(second)!);
    return [...this.#placements, ...inHotelOrder.flatMap(([, actions]) => actions)];
  }

  #installsOf(outcome: Outcome): Installs {
    const installs = new Map<string, Action[]>();
    for (const action of outcome.actions.slice(this.#placements.length)) installs.set(action.bedroomId, [...(installs.get(action.bedroomId) ?? []), action]);
    return installs;
  }

  #pick<Choice>(choices: readonly Choice[]): Choice {
    return choices[Math.floor(this.#random() * choices.length)]!;
  }

  #atLeast(least: number, spread: number): number {
    return least + Math.floor(this.#random() * spread);
  }
}

/** The bedrooms just changed, left alone until a later step so the search does not go round in circles. */
class RestingBedrooms {
  readonly #until = new Map<string, number>();

  rest(bedroomIds: Iterable<string>, until: number): void {
    for (const bedroomId of bedroomIds) this.#until.set(bedroomId, until);
  }

  isDisturbedBy(change: Change, step: number): boolean {
    return [...change.keys()].some(bedroomId => (this.#until.get(bedroomId) ?? 0) > step);
  }

  clear(): void {
    this.#until.clear();
  }
}

/** For each item, the bedroom to take it from; `FROM_STOCK` when the stock has it. */
type Sources = ReadonlyMap<Item, string | null>;
const FROM_STOCK = null;

/** This bedroom keeps these actions and gets these items, the bedrooms they come from losing them. */
function changeTo(installs: Installs, sources: Sources, bedroomId: string, kept: readonly Action[], items: readonly Item[]): Change {
  const change = new Map<string, readonly Action[]>();
  for (const item of items) {
    const giverId = sources.get(item);
    if (!giverId) continue;
    change.set(giverId, (change.get(giverId) ?? installs.get(giverId)!).filter(action => itemOf(action) !== item));
  }
  change.set(bedroomId, [...kept, ...items.map(item => actionOf(item, bedroomId))]);
  return change;
}

/** A gift or a kit may matter anywhere; equipment, only to a guest it can change something for. */
function mayMatterIn(bedroom: Bedroom, item: Item): boolean {
  return isUsable(item) || (bedroom.guest !== null && canChangeAnythingWith(item, bedroom.guest));
}

function itemOf(action: Action): Item {
  if (action instanceof EquipAction) return action.equipment;
  return (action as UseAction).item;
}

function actionOf(item: Item, bedroomId: string): Action {
  return isUsable(item) ? new UseAction({ item, bedroom: bedroomId }) : new EquipAction({ equipment: item, bedroom: bedroomId });
}

/** What the game itself checks before installing or using an item. */
function accepts(hotel: Hotel, action: Action): boolean {
  const bedroom = hotel.bedroom(action.bedroomId);
  if (action instanceof EquipAction) return hotel.inventory.has(action.equipment) && bedroom.guest !== null && bedroom.acceptsEquipmentAt(action.equipment, hotel.now);
  return action instanceof UseAction && hotel.inventory.has(action.item) && bedroom.acceptsUseOf(action.item, hotel.now);
}
