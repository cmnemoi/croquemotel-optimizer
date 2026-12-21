import { proposePlan, type ProposedPlan } from "../../../src/core/application/propose-plan.ts";
import { InMemoryHotelGateway } from "../../drivers/unit/in-memory-gateway.ts";
import { SearchTime } from "../../../src/core/domain/search-time.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { searchingWithin, searchPlan } from "../../../src/core/application/search-plan.ts";
import { valuedAt } from "../../../src/core/application/valued-gateway.ts";
import { ItemValuation } from "../../../src/core/domain/item.ts";
import { AssignAction, BuyAction, AttendAction, CollectAction, RepairAction, EquipAction, MoveAction, SacrificeAction, UseAction } from "../../../src/core/domain/plan.ts";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { Tokens } from "../../../src/core/domain/values/tokens.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import { CroquemotelGateway } from "../../../src/infrastructure/croquemotel/croquemotel-gateway.ts";
import { decodeFoundPlan, encodeFoundPlan } from "../../../src/infrastructure/userscript/plan-codec.ts";
import { RecordingHttp, replayedHttp } from "../../../src/infrastructure/userscript/recording-http.ts";
import { answer, type SearchRequest } from "../../../src/infrastructure/userscript/worker-search.ts";
import { workerSearcher, type SearchWorker } from "../../../src/infrastructure/userscript/worker-searcher.ts";
import { FakeGameServer } from "../croquemotel/fake-game-server.ts";

const REAL = JSON.parse(readFileSync(new URL("../croquemotel/fixtures/real-hotel.json", import.meta.url), "utf8"));
const ANSWERS = { "/api/hotel": REAL.hotel, "/api/research/bonuses": REAL.research };
const TOKEN_RATE = 3;
const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;

async function realHotel() {
  return valuedAt(new CroquemotelGateway(replayedHttp(ANSWERS)), ItemValuation.atRate(Money.of(TOKEN_RATE))).snapshot();
}

function requestFor(fingerprint: string): SearchRequest {
  return { id: 7, answers: ANSWERS, fingerprint, tokenRate: TOKEN_RATE, budgetMilliseconds: 60_000, moveCap: 10, buys: false };
}

/** A worker that answers in a later turn, like a real one. */
function fakeWorker(): SearchWorker {
  const worker: SearchWorker = {
    onmessage: null,
    onerror: null,
    postMessage: request => void answer(request, data => setTimeout(() => worker.onmessage?.({ data }))).then(reply => setTimeout(() => worker.onmessage?.({ data: reply }))),
  };
  return worker;
}

/** @spec search.in-worker */
test("from the game's answers of a real hotel, the worker finds the plan the page would have found", async () => {
  const hotel = await realHotel();

  const reply = await answer(requestFor(hotel.fingerprint()));

  assert.ok("found" in reply, "failure" in reply ? reply.failure : "");
  assert.equal(reply.id, 7);
  assert.ok(reply.found.metrics);
  assert.deepEqual(decodeFoundPlan(reply.found).metrics, reply.found.metrics);
  const expected = searchPlan(hotel, NEVER_OUT_OF_TIME, { moveCap: 10 });
  assert.deepEqual(decodeFoundPlan(reply.found).actions.map(action => action.describe()), expected.actions.map(action => action.describe()));
  assert.equal(reply.found.optimality, expected.optimality);
});

/** @spec search.in-worker */
test("the worker refuses to search a hotel other than the one the page read", async () => {
  const reply = await answer(requestFor("another hotel"));

  assert.ok("failure" in reply);
});

/** @spec search.in-worker */
test("every kind of action and the parcel cross over to the page unchanged", () => {
  const found = {
    actions: [
      new CollectAction("A"),
      new AssignAction({ guest: "Bob", bedroom: "B" }),
      new MoveAction({ guest: "Alice", bedroom: "C" }),
      new EquipAction({ equipment: "radiator", bedroom: "C" }),
      new UseAction({ item: "repairKit", bedroom: "A" }),
      new AttendAction("B"),
      new SacrificeAction({ guest: "Dan", lab: "L" }),
      new BuyAction("humidifier"),
      new RepairAction({ bedroom: "D", points: 3 }),
    ],
    optimality: "best-found" as const,
    bestParcel: { bedroomId: "D", emits: "heat" as const, likes: ["noise" as const], dislikes: [], unlockedGuestIds: ["Carol"], gain: Money.of(12.5) },
    parcelSearchFinished: false,
    purchaseSearchFinished: false,
  };

  const crossed = decodeFoundPlan(structuredClone(encodeFoundPlan(found)));

  assert.deepEqual(crossed.actions.map(action => action.describe()), found.actions.map(action => action.describe()));
  assert.equal((crossed.actions.at(-1) as RepairAction).points, 3);
  assert.deepEqual({ ...crossed.bestParcel, gain: crossed.bestParcel!.gain.amount }, { ...found.bestParcel, gain: 12.5 });
  assert.equal(crossed.optimality, "best-found");
  assert.equal(crossed.parcelSearchFinished, false);
  assert.equal(crossed.purchaseSearchFinished, false);
});

/** @spec search.in-worker */
test("the page remembers what the game answered to its reads, not to its orders", async () => {
  const server = new FakeGameServer()
    .replies("GET", "/api/hotel", { status: 200, body: { level: 4 } })
    .replies("POST", "/api/guest/move", { status: 200, body: { done: true } });
  const recorder = new RecordingHttp(server.http);

  const read = await recorder.http("/api/hotel");
  await recorder.http("/api/guest/move", { method: "POST", body: "{}" });

  assert.deepEqual(await read.json(), { level: 4 });
  assert.deepEqual(recorder.answers(), { "/api/hotel": { level: 4 } });
});

/** @spec search.in-worker */
test("the searcher hands the search to the worker", async () => {
  const hotel = await realHotel();
  const searcher = workerSearcher({
    startWorker: fakeWorker,
    answers: () => ANSWERS,
    tokenRate: () => TOKEN_RATE,
    budget: () => Duration.ofSeconds(60),
    fallback: async () => assert.fail("the page searched on its own"),
  });

  const previews: ProposedPlan[] = [];
  const found = await proposePlan(new InMemoryHotelGateway(hotel), searcher, undefined, { moveCap: 10 }, undefined, preview => previews.push(preview));

  assert.equal(previews.length, 1);
  const preview = previews[0]!;
  assert.equal(preview.bestParcel, null);
  assert.equal(preview.parcelSearchFinished, false);
  assert.equal(preview.fromCache, false);
  assert.equal(preview.revenueAfter.amount, found.revenueAfter.amount);
  assert.deepEqual(preview.actions, found.actions);
  assert.equal(found.parcelSearchFinished, true);
  assert.deepEqual(found.actions.map(action => action.describe()), searchPlan(hotel, NEVER_OUT_OF_TIME, { moveCap: 10 }).actions.map(action => action.describe()));
});

/** @spec search.in-worker */
test("when the browser refuses the worker, the page searches on its own", async () => {
  const hotel = await realHotel();
  const searcher = workerSearcher({
    startWorker: () => {
      throw new Error("Refused by the content security policy");
    },
    answers: () => ANSWERS,
    tokenRate: () => TOKEN_RATE,
    budget: () => Duration.ofSeconds(60),
    fallback: searchingWithin(NEVER_OUT_OF_TIME),
  });

  const found = await searcher(hotel, { moveCap: 10 });

  assert.deepEqual(found.actions.map(action => action.describe()), searchPlan(hotel, NEVER_OUT_OF_TIME, { moveCap: 10 }).actions.map(action => action.describe()));
});

/** @spec search.in-worker */
test("when the worker cannot search the hotel, the page searches on its own", async () => {
  const hotel = await realHotel();
  let searchedInPage = false;
  const searcher = workerSearcher({
    startWorker: fakeWorker,
    answers: () => ({}),
    tokenRate: () => TOKEN_RATE,
    budget: () => Duration.ofSeconds(60),
    fallback: async (searched, options) => {
      searchedInPage = true;
      return searchPlan(searched, NEVER_OUT_OF_TIME, options);
    },
  });

  await searcher(hotel, { moveCap: 10 });

  assert.equal(searchedInPage, true);
});

/** @spec search.in-worker */
test("when the worker fails, the page searches on its own, and no longer asks it", async () => {
  const hotel = await realHotel();
  let started = 0;
  let searchedInPage = 0;
  const failing = (): SearchWorker => {
    started++;
    const worker: SearchWorker = { onmessage: null, onerror: null, postMessage: () => setTimeout(() => worker.onerror?.(new Error("Out of memory"))) };
    return worker;
  };
  const searcher = workerSearcher({
    startWorker: failing,
    answers: () => ANSWERS,
    tokenRate: () => TOKEN_RATE,
    budget: () => Duration.ofSeconds(60),
    fallback: async (searched, options) => {
      searchedInPage++;
      return searchPlan(searched, NEVER_OUT_OF_TIME, options);
    },
  });

  await searcher(hotel, { moveCap: 10 });
  await searcher(hotel, { moveCap: 10 });

  assert.equal(searchedInPage, 2);
  assert.equal(started, 1, "a worker that failed is given up for good");
});

/** @spec search.in-worker */
test("when the worker stays silent 3 s past its budget, the page searches on its own", async context => {
  const hotel = await realHotel();
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let searchedInPage = false;
  const searcher = workerSearcher({
    startWorker: () => ({ onmessage: null, onerror: null, postMessage: () => {} }),
    answers: () => ANSWERS,
    tokenRate: () => TOKEN_RATE,
    budget: () => Duration.ofSeconds(2),
    fallback: async (searched, options) => {
      searchedInPage = true;
      return searchPlan(searched, NEVER_OUT_OF_TIME, options);
    },
  });

  const searching = searcher(hotel, { moveCap: 10 });
  context.mock.timers.tick(4_999);
  await Promise.resolve();
  assert.equal(searchedInPage, false, "still within the budget and its margin");
  context.mock.timers.tick(1);
  const fallback = await searching;
  assert.equal(fallback.execution, "fallback");
  assert.ok(fallback.workerWaitMs! >= 0);

  assert.equal(searchedInPage, true);
});

/** @spec purchase.opt-in @spec search.in-worker */
test("the worker is told whether the plan may buy, and buys only then", async () => {
  const answers = { ...ANSWERS, "/api/hotel": { ...REAL.hotel, tokens: 50 } };
  const hotel = await valuedAt(new CroquemotelGateway(replayedHttp(answers)), ItemValuation.atRate(Money.of(0))).snapshot();
  const searcher = workerSearcher({
    startWorker: fakeWorker,
    answers: () => answers,
    tokenRate: () => 0,
    budget: () => Duration.ofSeconds(60),
    fallback: async () => assert.fail("the page searched on its own"),
  });
  const buysWith = async (buys?: boolean) => (await searcher(hotel, { moveCap: 0, buys })).actions.some(action => action.kind === "buy");

  assert.equal(await buysWith(true), true);
  assert.equal(await buysWith(false), false);
  assert.equal(await buysWith(), false);
});
