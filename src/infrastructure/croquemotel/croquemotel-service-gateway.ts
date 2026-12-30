import type { ServiceGateway } from "../../core/application/service-gateway.ts";
import { ServiceDesk, type ServiceMachine } from "../../core/domain/service-desk.ts";
import { ServiceRequest } from "../../core/domain/service-request.ts";
import { Duration } from "../../core/domain/values/duration.ts";
import { GameHour } from "../../core/domain/values/game-hour.ts";
import { GameApi, type Http } from "./game-api.ts";
import type { GameHotel, GameResearch, GameRoom } from "./game-format.ts";
import { ServerClock } from "./server-clock.ts";

/** Reads and answers the guests' requests through the game's own HTTP API, with the player's session. */
export class CroquemotelServiceGateway implements ServiceGateway {
  readonly #api: GameApi;

  constructor(http: Http) {
    this.#api = new GameApi(http);
  }

  /** @spec service.from-api @spec service.crystal-ball */
  async readDesk(): Promise<{ desk: ServiceDesk; gameHour: Duration }> {
    const game = (await this.#api.read("/api/hotel")) as GameHotel;
    const research = (await this.#api.read("/api/research/bonuses")) as GameResearch;
    const clock = new ServerClock(game.gameTime);
    const rooms = game.floors.flatMap(floor => floor.rooms);
    const desk = new ServiceDesk({
      now: clock.now(),
      requests: rooms.flatMap(requestIn),
      machines: rooms.flatMap(room => machineIn(room, clock)),
      foreseesRequests: (research.service_medium ?? 0) > 0,
    });
    return { desk, gameHour: Duration.ofMilliseconds(game.gameTime.hourMs) };
  }

  /** @spec service.from-api */
  async serve(request: ServiceRequest): Promise<void> {
    await this.#api.send("POST", "/api/service-requests/fulfill", { roomId: Number(request.bedroomId) });
  }
}

/** Only bedrooms: a guest at play shows a second time, in the leisure room. */
function requestIn(room: GameRoom): ServiceRequest[] {
  const guest = room.guest;
  if (room.type !== "bed" || !guest?.serviceType || typeof guest.serviceEndHours !== "number") return [];
  return [new ServiceRequest({ bedroomId: String(room.id), service: guest.serviceType, deadline: GameHour.of(guest.serviceEndHours) })];
}

function machineIn(room: GameRoom, clock: ServerClock): ServiceMachine[] {
  const service = typeof room.service === "object" ? room.service.name : room.service;
  if (room.type !== "service" || !service) return [];
  const busyUntil = [room.serviceEndAt, room.buildingEndAt].flatMap(date => (date ? [clock.at(date).hours] : []));
  return [{ service, freeFrom: GameHour.of(Math.max(clock.now().hours, ...busyUntil)) }];
}
