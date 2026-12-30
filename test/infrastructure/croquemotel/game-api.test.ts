import assert from "node:assert/strict";
import { test } from "node:test";
import { GameApi } from "../../../src/infrastructure/croquemotel/game-api.ts";
import { FakeGameServer } from "./fake-game-server.ts";

function refusalWith(body: unknown): Promise<void> {
  const server = new FakeGameServer().replies("POST", "/api/guest/assign", { status: 403, body });
  return new GameApi(server.http).send("POST", "/api/guest/assign", {});
}

/** @spec apply.stop-on-failure */
test("a refusal gives the game's reason, under either name the game uses for it", async () => {
  await assert.rejects(refusalWith({ error: "Chambre occupée" }), { message: "Chambre occupée" });
  await assert.rejects(refusalWith({ message: "Trop de requêtes" }), { message: "Trop de requêtes" });
});

/** @spec apply.stop-on-failure */
test("a refusal without any reason gives the HTTP status", async () => {
  await assert.rejects(refusalWith({}), { message: "HTTP 403" });
  await assert.rejects(refusalWith(null), { message: "HTTP 403" });
});
