import type { Bedroom } from "./bedroom.ts";
import { mayBecomeBeginnerHotel } from "./departure.ts";
import { canChangeAnythingWith, type Equipment } from "./equipment.ts";
import type { Hotel } from "./hotel.ts";
import { isUsable, type Item } from "./item.ts";
import { Outcome } from "./objective.ts";
import { EquipAction, UseAction, type Action } from "./plan.ts";
import { Money } from "./values/money.ts";

/**
 * The installations and uses for these placements: the greedy ones, or
 * those chosen from a table of gains when they are worth more, then
 * bettered by a tabu search on the true values.
 *
 * @spec equip.greedy
 * @spec equip.local-search
 */
export function withInstallations(hotel: Hotel, placed: Outcome, isOutOfTime: () => boolean): Outcome {
  const greedy = greedyInstallations(hotel, placed);
  const tabled = isOutOfTime() ? null : tableInstallations(hotel, placed, isOutOfTime);
  const completed = tabled && !isOutOfTime() ? greedyInstallations(hotel, tabled, isOutOfTime) : tabled;
  const seed = completed && improves(completed, greedy) ? completed : greedy;
  return installationSearch(hotel, placed, seed, isOutOfTime);
}

/** One way to equip a bedroom, and what it adds to the plan when no other bedroom changes. */
type Option = { equipment: readonly Equipment[]; gain: number };

/** Restarts of the search over the table from its best choice, each after a few random changes. */
const TABLE_RESTARTS = 60;
const KICKS = 4;

/**
 * The equipment chosen from a table of what each piece, or each pair, adds
 * in each bedroom on its own: gains that mostly add up, since equipment acts
 * on its own bedroom. A local search over the table, where a bedroom that
 * needs an item the stock no longer has takes it from the bedroom that
 * gains least from it, climbs until nothing adds anything, then starts
 * again from its best choice after a few random changes: thousands of
 * choices in a few milliseconds. The outcome then counts what the table
 * leaves out. Null when out of time or when nothing is worth installing.
 *
 * @spec equip.local-search
 * @spec equip.slots
 * @spec equip.no-duplicate
 * @spec equip.from-inventory
 */
function tableInstallations(hotel: Hotel, placed: Outcome, isOutOfTime: () => boolean): Outcome | null {
  const reached = placed.reached;
  const stocked = reached.inventory.equipment();
  const rooms: { id: string; options: Option[] }[] = [];
  for (const bedroom of reached.occupiedBedrooms()) {
    if (isOutOfTime()) return null;
    const kinds = stocked.filter(equipment => isWorthTrying(equipment, bedroom, reached));
    const options: Option[] = [];
    const gainOf = (outcome: Outcome) => outcome.value.minus(placed.value).amount;
    kinds.forEach((first, index) => {
      const single = placed.then(new EquipAction({ equipment: first, bedroom: bedroom.id }));
      options.push({ equipment: [first], gain: gainOf(single) });
      if (bedroom.equipment.length > 0) return;
      for (const second of kinds.slice(index + 1)) options.push({ equipment: [first, second], gain: gainOf(single.then(new EquipAction({ equipment: second, bedroom: bedroom.id }))) });
    });
    const worthIt = options.filter(option => option.gain > 0);
    if (worthIt.length > 0) rooms.push({ id: bedroom.id, options: worthIt });
  }
  if (rooms.length === 0) return null;

  const random = seededRandom(SEED);
  /** Items are counted by their rank among the stocked ones: the search runs on plain arrays. */
  const rank = new Map(stocked.map((equipment, index) => [equipment, index]));
  const kindsOf = rooms.map(room => room.options.map(option => option.equipment.map(equipment => rank.get(equipment)!)));
  const initialStock = Int32Array.from(stocked, equipment => reached.inventory.copies[equipment]!);
  const left = Int32Array.from(initialStock);
  const stock = new Int32Array(stocked.length);
  const NONE: readonly number[] = [];
  const choice = rooms.map(() => -1);
  const gainOf = (room: number) => (choice[room]! < 0 ? 0 : rooms[room]!.options[choice[room]!]!.gain);
  const kindsIn = (room: number): readonly number[] => (choice[room]! < 0 ? NONE : kindsOf[room]![choice[room]!]!);
  /** What choosing this option in this bedroom adds, and the bedrooms that give their items up for it. */
  const tryOption = (room: number, option: number): { delta: number; ejected: number[] } | null => {
    stock.set(left);
    for (const kind of kindsIn(room)) stock[kind]!++;
    const ejected: number[] = [];
    let delta = (option < 0 ? 0 : rooms[room]!.options[option]!.gain) - gainOf(room);
    for (const kind of option < 0 ? NONE : kindsOf[room]![option]!) {
      if (stock[kind] === 0) {
        let giver = -1;
        for (let other = 0; other < rooms.length; other++) {
          if (other === room || !kindsIn(other).includes(kind) || ejected.includes(other)) continue;
          if (giver < 0 || gainOf(other) < gainOf(giver)) giver = other;
        }
        if (giver < 0) return null;
        ejected.push(giver);
        delta -= gainOf(giver);
        for (const given of kindsIn(giver)) stock[given]!++;
      }
      stock[kind]!--;
    }
    return { delta, ejected };
  };
  const apply = (room: number, option: number, ejected: readonly number[]) => {
    for (const giver of [...ejected, room]) {
      for (const kind of kindsIn(giver)) left[kind]!++;
      choice[giver] = -1;
    }
    choice[room] = option;
    for (const kind of kindsIn(room)) left[kind]!--;
  };

  let total = 0;
  /** Every change that adds something, in bedrooms taken in a random order, until none does. */
  const climb = () => {
    for (let improved = true; improved; ) {
      improved = false;
      for (const room of shuffled(rooms.map((_, index) => index), random)) {
        let chosen: { option: number; delta: number; ejected: number[] } | null = null;
        for (let option = -1; option < rooms[room]!.options.length; option++) {
          if (option === choice[room]) continue;
          const tried = tryOption(room, option);
          if (tried && tried.delta > (chosen?.delta ?? 0)) chosen = { option, ...tried };
        }
        if (!chosen) continue;
        apply(room, chosen.option, chosen.ejected);
        total += chosen.delta;
        improved = true;
      }
    }
  };
  climb();
  let bestTotal = total;
  let best = [...choice];
  for (let restart = 0; restart < TABLE_RESTARTS && !isOutOfTime(); restart++) {
    for (let kick = 0; kick < KICKS; kick++) {
      const room = Math.floor(random() * rooms.length);
      const option = Math.floor(random() * (rooms[room]!.options.length + 1)) - 1;
      const tried = option === choice[room] ? null : tryOption(room, option);
      if (!tried) continue;
      apply(room, option, tried.ejected);
      total += tried.delta;
    }
    climb();
    if (total > bestTotal) {
      bestTotal = total;
      best = [...choice];
    } else {
      left.set(initialStock);
      best.forEach((option, room) => {
        choice[room] = option;
        for (const kind of kindsIn(room)) left[kind]!--;
      });
      total = bestTotal;
    }
  }
  const installs = rooms.flatMap((room, index) => (best[index]! < 0 ? [] : room.options[best[index]!]!.equipment.map(equipment => new EquipAction({ equipment, bedroom: room.id }))));
  return Outcome.of(hotel, [...placed.actions, ...installs]);
}

/**
 * Installs or uses, one at a time, the item and bedroom that raise the net
 * value most, until none does. An installation that cannot matter to the
 * guest of the bedroom is not worth trying.
 *
 * @spec equip.greedy
 * @spec equip.global-effect
 * @spec equip.never-remove
 * @spec item.present
 * @spec item.repair-kit
 */
function greedyInstallations(hotel: Hotel, placed: Outcome, isOutOfTime: () => boolean = () => false): Outcome {
  // ponytail: ignores the time budget (0.2 to 0.4 s for 140 guests and 25 items): without it, a big hotel would never get any equipment.
  const mayKeepGains = !mayBecomeBeginnerHotel(hotel);
  /**
   * Installations tried in an earlier round, whose gain holds as long as
   * nothing around their bedroom changed. Not near a Hysteric: whether she
   * screams depends on the whole hotel, and her screams reach everybody.
   */
  const known = new Map<string, Gain>();
  let best = placed;
  for (;;) {
    if (isOutOfTime()) return best;
    const current = best.reached;
    let chosen: Gain | null = null;
    const consider = (action: Action, cache: boolean) => {
      const key = action.describe();
      let gain = known.get(key);
      if (!gain) {
        const candidate = best.then(action);
        gain = { action, key, value: candidate.value.minus(best.value), guestsAtTen: candidate.guestsAtTen - best.guestsAtTen, reach: reachOf(candidate.reworked, current) };
        if (cache && mayKeepGains && gain.reach && ![...gain.reach].some(bedroomId => current.bedroom(bedroomId).guest?.isHysteric())) known.set(key, gain);
      }
      if (isAhead(gain, chosen)) chosen = gain;
    };
    for (const equipment of current.inventory.equipment()) {
      for (const bedroom of current.occupiedBedrooms().filter(occupied => isWorthTrying(equipment, occupied, current))) {
        consider(new EquipAction({ equipment, bedroom: bedroom.id }), true);
      }
    }
    for (const item of current.inventory.usableItems()) {
      for (const bedroom of current.bedrooms.filter(candidate => candidate.acceptsUseOf(item, current.now))) consider(new UseAction({ item, bedroom: bedroom.id }), false);
    }
    if (!chosen) return best;
    best = best.then((chosen as Gain).action);
    const reworked = best.reworked;
    for (const [key, gain] of known) {
      if (!reworked || [...reworked].some(bedroomId => gain.reach!.has(bedroomId))) known.delete(key);
    }
  }
}

/**
 * What one more action would add to the plan, and the bedrooms it depends
 * on: those it works out again, and their neighbours, who light Fireworks or
 * leave. Null when it works out the whole hotel.
 */
type Gain = { action: Action; key: string; value: Money; guestsAtTen: number; reach: ReadonlySet<string> | null };

function reachOf(reworked: ReadonlySet<string> | null, hotel: Hotel): ReadonlySet<string> | null {
  if (!reworked) return null;
  const reach = new Set(reworked);
  for (const bedroomId of reworked) for (const neighbour of hotel.neighboursOf(hotel.bedroom(bedroomId))) reach.add(neighbour.id);
  return reach;
}

/** Ahead of the other gain, or of doing nothing: the ranking of `objective.ranking`, one action further. */
function isAhead(gain: Gain, other: Gain | null): boolean {
  const value = other?.value ?? Money.ZERO;
  if (!gain.value.isSameAs(value)) return gain.value.isGreaterThan(value);
  const guestsAtTen = other?.guestsAtTen ?? 0;
  if (gain.guestsAtTen !== guestsAtTen) return gain.guestsAtTen > guestsAtTen;
  return other !== null && gain.key < other.key;
}

function isWorthTrying(equipment: Equipment, bedroom: Bedroom, hotel: Hotel): boolean {
  return canChangeAnythingWith(equipment, bedroom.guest!) && bedroom.acceptsEquipmentAt(equipment, hotel.now);
}


/** Bedrooms drawn at each step, each tried with every change. */
const ROOMS_PER_STEP = 2;
/** Steps without better installations before the search jumps elsewhere: at least this many, or enough to draw each bedroom twice. */
const PATIENCE = 12;
const DRAWS_PER_ROOM = 2;
/** Jumps without better installations before the search stops. */
const ROUNDS = 6;
const SEED = 20261212;

/** What the plan installs or uses in each bedroom, in order. */
type Installs = ReadonlyMap<string, readonly Action[]>;

/** New lists for one bedroom, or two when an item goes from one to the other. */
type Change = ReadonlyMap<string, readonly Action[]>;

type State = { outcome: Outcome; installs: Installs };

/**
 * Local search over what each bedroom receives, from the greedy
 * installations: at each step, the best change in a couple of bedrooms
 * drawn at random (one more item or a pair, one item fewer, one item for
 * another, an item taken from another bedroom), even a worse one, the
 * bedrooms just changed being left alone for a while. When it stops finding
 * better, it jumps from the best installations by a few random changes. The
 * draws come from a fixed seed: the same hotel gives the same plan.
 *
 * @spec equip.local-search
 * @spec equip.from-inventory
 * @spec equip.no-duplicate
 * @spec equip.slots
 * @spec search.deterministic
 */
function installationSearch(hotel: Hotel, placed: Outcome, seed: Outcome, isOutOfTime: () => boolean): Outcome {
  const base = placed.reached;
  const placements = placed.actions;
  const roomIds = base.bedrooms.filter(bedroom => bedroom.guest !== null || bedroom.damage.points > 0).map(bedroom => bedroom.id);
  if (roomIds.length === 0 || base.inventory.isEmpty()) return seed;
  const random = seededRandom(SEED);
  const pick = <Choice>(choices: readonly Choice[]): Choice => choices[Math.floor(random() * choices.length)]!;
  const rank = new Map(base.bedrooms.map((bedroom, index) => [bedroom.id, index]));

  const actionsOf = (installs: Installs): Action[] => [
    ...placements,
    ...[...installs.entries()].sort(([first], [second]) => rank.get(first)! - rank.get(second)!).flatMap(([, actions]) => actions),
  ];
  const applied = (state: State, change: Change): State | null => {
    let inventory = state.outcome.reached.inventory;
    for (const roomId of change.keys()) for (const action of state.installs.get(roomId) ?? []) inventory = inventory.withOne(itemOf(action));
    let next = state.outcome.reached.withInventory(inventory);
    for (const roomId of change.keys()) next = next.withBedroom(base.bedroom(roomId));
    for (const actions of change.values()) {
      for (const action of actions) {
        if (!accepts(next, action)) return null;
        next = action.appliedTo(next);
      }
    }
    const installs = new Map(state.installs);
    for (const [roomId, actions] of change) {
      if (actions.length > 0) installs.set(roomId, actions);
      else installs.delete(roomId);
    }
    return { outcome: state.outcome.rearrangedTo(next, actionsOf(installs)), installs };
  };
  const changesFor = (state: State, roomId: string): Change[] => {
    const reached = state.outcome.reached;
    const bedroom = reached.bedroom(roomId);
    const list = state.installs.get(roomId) ?? [];
    const isWorthTrying = (item: Item) => isUsable(item) || (bedroom.guest !== null && canChangeAnythingWith(item, bedroom.guest));
    /** Where each item may come from: the stock, or one bedroom drawn among those the plan gives it to. */
    const holders = new Map<Item, string[]>();
    for (const [donorId, actions] of state.installs) {
      if (donorId === roomId) continue;
      for (const action of actions) holders.set(itemOf(action), [...(holders.get(itemOf(action)) ?? []), donorId]);
    }
    const sourceOf = new Map<Item, string | null>();
    for (const item of Object.keys(reached.inventory.copies) as Item[]) sourceOf.set(item, null);
    for (const [item, donors] of holders) if (!sourceOf.has(item)) sourceOf.set(item, pick(donors));
    const available = [...sourceOf.keys()].filter(isWorthTrying);
    /** This bedroom gets these items instead of its own, the bedrooms they come from losing them. */
    const changeTo = (installed: readonly Action[], items: readonly Item[]): Change => {
      const change = new Map<string, readonly Action[]>();
      for (const item of items) {
        const donorId = sourceOf.get(item);
        if (!donorId) continue;
        change.set(donorId, (change.get(donorId) ?? state.installs.get(donorId)!).filter(action => itemOf(action) !== item));
      }
      change.set(roomId, [...installed, ...items.map(item => actionOf(item, roomId))]);
      return change;
    };
    const changes: Change[] = available.map(item => changeTo(list, [item]));
    const equipment = available.filter(item => !isUsable(item));
    if (bedroom.equipment.length === 0) {
      equipment.forEach((first, index) => {
        for (const second of equipment.slice(index + 1)) changes.push(changeTo(list, [first, second]));
      });
    }
    list.forEach((installed, index) => {
      const others = list.filter((_, at) => at !== index);
      changes.push(new Map([[roomId, others]]));
      for (const item of available.filter(other => other !== itemOf(installed))) changes.push(changeTo(others, [item]));
    });
    return changes;
  };

  const installsOf = (outcome: Outcome): Installs => {
    const installs = new Map<string, Action[]>();
    for (const action of outcome.actions.slice(placements.length)) installs.set(action.bedroomId, [...(installs.get(action.bedroomId) ?? []), action]);
    return installs;
  };
  const start = applied({ outcome: seed, installs: installsOf(seed) }, new Map());
  if (!start) return seed;
  let best = start;
  let current = start;
  const tabuUntil = new Map<string, number>();
  const patience = Math.max(PATIENCE, Math.ceil((roomIds.length * DRAWS_PER_ROOM) / ROOMS_PER_STEP));
  let step = 0;
  let stale = 0;
  let rounds = 0;
  while (rounds < ROUNDS && !isOutOfTime()) {
    step++;
    let chosen: { state: State; change: Change } | null = null;
    for (let draw = 0; draw < ROOMS_PER_STEP; draw++) {
      for (const change of changesFor(current, pick(roomIds))) {
        const state = applied(current, change);
        if (!state) continue;
        const isTabu = [...change.keys()].some(roomId => (tabuUntil.get(roomId) ?? 0) > step);
        if (isTabu && !state.outcome.value.isGreaterThan(best.outcome.value)) continue;
        if (!chosen || state.outcome.isBetterThan(chosen.state.outcome)) chosen = { state, change };
      }
    }
    if (chosen) {
      current = chosen.state;
      const tenure = 3 + Math.floor(random() * 5);
      for (const roomId of chosen.change.keys()) tabuUntil.set(roomId, step + tenure);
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
    let jumped = best;
    for (let jumps = 2 + Math.floor(random() * 3); jumps > 0; jumps--) {
      const changes = changesFor(jumped, pick(roomIds));
      if (changes.length === 0) continue;
      jumped = applied(jumped, pick(changes)) ?? jumped;
    }
    current = jumped;
    tabuUntil.clear();
  }
  return improves(best.outcome, seed) ? Outcome.of(hotel, best.outcome.actions) : seed;
}

/** Better for the ranking of `objective.ranking`, and not only by the order of the same actions. */
function improves(outcome: Outcome, other: Outcome): boolean {
  if (!outcome.value.isSameAs(other.value)) return outcome.value.isGreaterThan(other.value);
  if (outcome.guestsAtTen !== other.guestsAtTen) return outcome.guestsAtTen > other.guestsAtTen;
  return outcome.actions.length < other.actions.length;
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

function shuffled<Item>(items: Item[], random: () => number): Item[] {
  for (let index = items.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [items[index], items[other]] = [items[other]!, items[index]!];
  }
  return items;
}

/** Mulberry32: small, fast, and the same draws from the same seed. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
