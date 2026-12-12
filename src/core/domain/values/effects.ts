import { Integer } from "./number-sets.ts";

export type Effect = "neighborhood" | "humidity" | "heat" | "noise" | "smells" | "food";

/** The server's `GuestLikes` bits, in the order the server reads them. */
const SERVER_BITS: ReadonlyArray<readonly [Effect, number]> = [
  ["neighborhood", 1],
  ["humidity", 2],
  ["heat", 4],
  ["noise", 8],
  ["smells", 16],
  ["food", 32],
];
/** Every effect a bedroom may receive and a guest may like or dislike, in a stable order. */
export const EVERY_EFFECT: readonly Effect[] = SERVER_BITS.map(([effect]) => effect);
const KNOWN_BITS = SERVER_BITS.reduce((mask, [, bit]) => mask | bit, 0);

/** @spec value.effects */
export class Effects {
  readonly #effects: ReadonlySet<Effect>;

  private constructor(effects: Iterable<Effect>) {
    this.#effects = new Set(effects);
  }

  static of(...effects: Effect[]): Effects {
    return new Effects(effects);
  }

  static fromServerMask(mask: number): Effects {
    if (!Integer.from(0).contains(mask) || (mask & ~KNOWN_BITS) !== 0) {
      throw new RangeError(`The effect mask ${mask} holds an unknown bit`);
    }
    return new Effects(SERVER_BITS.filter(([, bit]) => (mask & bit) !== 0).map(([effect]) => effect));
  }

  has(effect: Effect): boolean {
    return this.#effects.has(effect);
  }

  list(): Effect[] {
    return EVERY_EFFECT.filter(effect => this.#effects.has(effect));
  }
}
