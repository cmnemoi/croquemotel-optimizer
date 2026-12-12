import { SearchTime } from "../search-time.ts";
import { isWorthInstalling } from "../equipment.ts";
import { mayBecomeBeginnerHotel } from "../departure.ts";
import type { Hotel } from "../hotel.ts";
import type { Outcome } from "../objective.ts";
import { EquipAction, UseAction, type Action } from "../plan.ts";
import { Money } from "../values/money.ts";

/**
 * Installs or uses, one at a time, the item and bedroom that raise the net
 * value most, until none does. An installation that cannot matter to the
 * guest of the bedroom is not worth trying.
 *
 * Without a time limit unless one is given (0.2 to 0.4 s for 140 guests and
 * 25 items): otherwise a big hotel would never get any equipment.
 *
 * @spec equip.greedy
 * @spec equip.global-effect
 * @spec equip.never-remove
 * @spec item.present
 * @spec item.repair-kit
 */
export function greedyInstallations(hotel: Hotel, placed: Outcome, time: SearchTime = SearchTime.UNLIMITED): Outcome {
  const knownGains = new KnownGains({ mayKeep: !mayBecomeBeginnerHotel(hotel) });
  let best = placed;
  while (!time.isOver()) {
    const chosen = bestGainAfter(best, knownGains);
    if (!chosen) return best;
    best = best.then(chosen.action);
    knownGains.forgetAround(best.reworked);
  }
  return best;
}

/**
 * What one more action would add to the plan, and the bedrooms it depends
 * on: those it works out again, and their neighbours, who light Fireworks or
 * leave. Null when it works out the whole hotel.
 */
type Gain = { action: Action; key: string; value: Money; guestsAtTen: number; reach: ReadonlySet<string> | null };

/** The installation or use that adds most to the plan; null when none adds anything. */
function bestGainAfter(outcome: Outcome, knownGains: KnownGains): Gain | null {
  const reached = outcome.reached;
  let best: Gain | null = null;
  for (const equipment of reached.inventory.equipment()) {
    for (const bedroom of reached.occupiedBedrooms().filter(occupied => isWorthInstalling(equipment, occupied, reached))) {
      const gain = knownGains.of(new EquipAction({ equipment, bedroom: bedroom.id }), outcome);
      if (isAhead(gain, best)) best = gain;
    }
  }
  for (const item of reached.inventory.usableItems()) {
    for (const bedroom of reached.bedrooms.filter(candidate => candidate.acceptsUseOf(item, reached.now))) {
      const action = new UseAction({ item, bedroom: bedroom.id });
      const gain = gainOf(action, action.describe(), outcome);
      if (isAhead(gain, best)) best = gain;
    }
  }
  return best;
}

/**
 * Gains of installations tried in an earlier round, which hold as long as
 * nothing around their bedroom changed. Not near a Hysteric: whether she
 * screams depends on the whole hotel, and her screams reach everybody.
 */
class KnownGains {
  readonly #gains = new Map<string, Gain>();
  readonly #mayKeep: boolean;

  constructor({ mayKeep }: { mayKeep: boolean }) {
    this.#mayKeep = mayKeep;
  }

  of(action: Action, outcome: Outcome): Gain {
    const key = action.describe();
    const known = this.#gains.get(key);
    if (known) return known;
    const gain = gainOf(action, key, outcome);
    if (this.#mayKeep && holdsWhileItsReachIsUntouched(gain, outcome.reached)) this.#gains.set(key, gain);
    return gain;
  }

  forgetAround(reworked: ReadonlySet<string> | null): void {
    for (const [key, gain] of this.#gains) {
      if (!reworked || [...reworked].some(bedroomId => gain.reach!.has(bedroomId))) this.#gains.delete(key);
    }
  }
}

function holdsWhileItsReachIsUntouched(gain: Gain, hotel: Hotel): boolean {
  return gain.reach !== null && ![...gain.reach].some(bedroomId => hotel.bedroom(bedroomId).guest?.isHysteric());
}

function gainOf(action: Action, key: string, outcome: Outcome): Gain {
  const candidate = outcome.then(action);
  return {
    action,
    key,
    value: candidate.value.minus(outcome.value),
    guestsAtTen: candidate.guestsAtTen - outcome.guestsAtTen,
    reach: reachOf(candidate.reworked, outcome.reached),
  };
}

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
