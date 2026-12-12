import type { GameHotel } from "./game-format.ts";

/** A room's number starts with its floor: 203 is the third room of the second floor. */
const ROOM_NUMBERS_PER_FLOOR = 100;

/**
 * The names and numbers the game shows for the guests and bedrooms seen in
 * the reads so far, for the player's eyes only: the plan knows ids.
 */
export class LastReadDirectory {
  readonly #guestNames = new Map<string, string>();
  readonly #roomNumbers = new Map<string, number>();

  remember(game: GameHotel): void {
    this.#rememberRoomNumbers(game);
    this.#rememberGuestNames(game);
  }

  guestName(guestId: string): string {
    return this.#guestNames.get(guestId) ?? `client ${guestId}`;
  }

  /**
   * The number the game shows for a bedroom — `_Room.getNumber`.
   *
   * @spec panel.room-numbers
   */
  roomNumber(bedroomId: string): number {
    const number = this.#roomNumbers.get(bedroomId);
    if (number === undefined) throw new Error(`No bedroom ${bedroomId} in the last read`);
    return number;
  }

  #rememberRoomNumbers(game: GameHotel): void {
    const rooms = game.floors.flatMap(floor => floor.rooms);
    const firstColumn = Math.min(0, ...rooms.map(room => room.position));
    for (const floor of game.floors) {
      for (const room of floor.rooms) this.#roomNumbers.set(String(room.id), floor.level * ROOM_NUMBERS_PER_FLOOR + (room.position - firstColumn) + 1);
    }
  }

  #rememberGuestNames(game: GameHotel): void {
    const lodged = game.floors.flatMap(floor => floor.rooms).flatMap(room => room.guest ?? []);
    for (const guest of [...(game.waitingList ?? []), ...lodged]) {
      if (guest.name) this.#guestNames.set(String(guest.id), guest.name);
    }
  }
}
