import { SearchTime } from "../search-time.ts";
import type { Bedroom } from "../bedroom.ts";
import { canChangeAnythingWith } from "../equipment.ts";
import type { Hotel } from "../hotel.ts";
import { isUsable, type Item } from "../item.ts";
import { Outcome } from "../objective.ts";
import { stockActionFor, takesFromStock, type Action, type StockAction } from "../plan.ts";
import { pick, seededRandom, type Random } from "../seeded-random.ts";
import { DRAWS_PER_STEP, tabuWalk, type Neighbourhood } from "../tabu-walk.ts";

const SEED = 20261212;

/** What the plan installs or uses in each bedroom, in order. */
type Installs = ReadonlyMap<string, readonly StockAction[]>;

/** New lists for one bedroom, or more when items go from one to another. */
type Change = ReadonlyMap<string, readonly StockAction[]>;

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
export function installationSearch(hotel: Hotel, placed: Outcome, seed: Outcome, time: SearchTime): Outcome {
  const random = seededRandom(SEED);
  const neighbourhood = new InstallationNeighbourhood(placed, random);
  if (neighbourhood.hasNothingToTry()) return seed;
  const start = neighbourhood.stateReachedBy(seed);
  if (!start) return seed;
  const best = tabuWalk(neighbourhood, start, start.outcome, random, time);
  return best.improvesOn(seed) ? Outcome.of(hotel, best.actions) : seed;
}

/** The installations next to one another: one more item or a pair in a bedroom, one item fewer, one item for another, an item taken from another bedroom. */
class InstallationNeighbourhood implements Neighbourhood<State, Change> {
  /** The hotel once the guests are placed, before any installation. */
  readonly #placedHotel: Hotel;
  readonly #placements: readonly Action[];
  /** The bedrooms that may receive something: occupied or damaged. */
  readonly #bedroomIds: readonly string[];
  readonly #rankOf: ReadonlyMap<string, number>;
  readonly #random: Random;

  constructor(placed: Outcome, random: Random) {
    this.#random = random;
    this.#placedHotel = placed.reached;
    this.#placements = placed.actions;
    this.#bedroomIds = this.#placedHotel.bedrooms.filter(bedroom => bedroom.guest !== null || bedroom.damage.points > 0).map(bedroom => bedroom.id);
    this.#rankOf = new Map(this.#placedHotel.bedrooms.map((bedroom, index) => [bedroom.id, index]));
  }

  hasNothingToTry(): boolean {
    return this.#bedroomIds.length === 0 || this.#placedHotel.inventory.isEmpty();
  }

  get drawnAmong(): number {
    return this.#bedroomIds.length;
  }

  /** Null when the game would refuse the installations to start from. */
  stateReachedBy(seed: Outcome): State | null {
    return this.changed({ outcome: seed, installs: this.#installsOf(seed) }, new Map());
  }

  outcomeAt(state: State): Outcome {
    return state.outcome;
  }

  changesFrom(state: State): Change[] {
    return Array.from({ length: DRAWS_PER_STEP }, () => this.#changesFor(state, pick(this.#random, this.#bedroomIds))).flat();
  }

  drawnChange(state: State): Change | null {
    const changes = this.#changesFor(state, pick(this.#random, this.#bedroomIds));
    return changes.length === 0 ? null : pick(this.#random, changes);
  }

  touchedBy(change: Change): Iterable<string> {
    return change.keys();
  }

  planBetterThan(best: Outcome, state: State): Outcome | null {
    return state.outcome.improvesOn(best) ? state.outcome : null;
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
    const receiving = (kept: readonly StockAction[], items: readonly Item[]) => changeTo(state.installs, sources, bedroomId, kept, items);

    const changes: Change[] = available.map(item => receiving(received, [item]));
    const hasRoomForAPair = bedroom.freeEquipmentSlots() >= 2;
    if (hasRoomForAPair) {
      const equipment = available.filter(item => !isUsable(item));
      equipment.forEach((first, index) => {
        for (const second of equipment.slice(index + 1)) changes.push(receiving(received, [first, second]));
      });
    }
    received.forEach((installed, index) => {
      const others = received.filter((_, at) => at !== index);
      changes.push(new Map([[bedroomId, others]]));
      for (const item of available.filter(other => other !== installed.item)) changes.push(receiving(others, [item]));
    });
    return changes;
  }

  /** Where this bedroom may take each item from: the stock, or one bedroom drawn among those the plan gives it to. */
  #sourcesFor(state: State, bedroomId: string): Sources {
    const holdersOf = new Map<Item, string[]>();
    for (const [holderId, actions] of state.installs) {
      if (holderId === bedroomId) continue;
      for (const action of actions) holdersOf.set(action.item, [...(holdersOf.get(action.item) ?? []), holderId]);
    }
    const sources = new Map<Item, string | null>();
    for (const item of Object.keys(state.outcome.reached.inventory.copies) as Item[]) sources.set(item, FROM_STOCK);
    for (const [item, holders] of holdersOf) if (!sources.has(item)) sources.set(item, pick(this.#random, holders));
    return sources;
  }

  /** The state once the bedrooms of the change have their new lists; null when the game would refuse one of their actions. */
  changed(state: State, change: Change): State | null {
    let inventory = state.outcome.reached.inventory;
    for (const bedroomId of change.keys()) for (const action of state.installs.get(bedroomId) ?? []) inventory = inventory.withOne(action.item);
    let next = state.outcome.reached.withInventory(inventory);
    for (const bedroomId of change.keys()) next = next.withBedroom(this.#placedHotel.bedroom(bedroomId));
    for (const actions of change.values()) {
      for (const action of actions) {
        if (!action.isAcceptedIn(next)) return null;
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
    const installs = new Map<string, StockAction[]>();
    for (const action of outcome.actions.slice(this.#placements.length).filter(takesFromStock)) installs.set(action.bedroomId, [...(installs.get(action.bedroomId) ?? []), action]);
    return installs;
  }
}

/** For each item, the bedroom to take it from; `FROM_STOCK` when the stock has it. */
type Sources = ReadonlyMap<Item, string | null>;
const FROM_STOCK = null;

/** This bedroom keeps these actions and gets these items, the bedrooms they come from losing them. */
function changeTo(installs: Installs, sources: Sources, bedroomId: string, kept: readonly StockAction[], items: readonly Item[]): Change {
  const change = new Map<string, readonly StockAction[]>();
  for (const item of items) {
    const giverId = sources.get(item);
    if (!giverId) continue;
    change.set(giverId, (change.get(giverId) ?? installs.get(giverId)!).filter(action => action.item !== item));
  }
  change.set(bedroomId, [...kept, ...items.map(item => stockActionFor(item, bedroomId))]);
  return change;
}

/**
 * A gift or a kit may matter anywhere; equipment, only to a guest it can
 * change something for. Whether the game accepts it is asked later, once
 * the bedroom has given up what the change takes from it.
 */
function mayMatterIn(bedroom: Bedroom, item: Item): boolean {
  return isUsable(item) || (bedroom.guest !== null && canChangeAnythingWith(item, bedroom.guest));
}
