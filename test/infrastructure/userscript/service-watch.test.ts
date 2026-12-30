import assert from "node:assert/strict";
import { test } from "node:test";
import type { ServiceRound } from "../../../src/core/application/serve-guests.ts";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { ServiceWatch, type ServiceNews } from "../../../src/infrastructure/userscript/service-watch.ts";

const MINUTE = 60_000;

/** A watch whose clock and visits the test drives. */
function watchOf(serve: () => Promise<ServiceRound>, state = { isOn: true, now: 0 }) {
  const news: ServiceNews[] = [];
  let visits = 0;
  const watch = new ServiceWatch({
    isOn: () => state.isOn,
    serve: () => {
      visits++;
      return serve();
    },
    now: () => state.now,
    report: latest => void news.push(latest),
  });
  return { watch, state, news, visits: () => visits };
}

const roundOf = (minutes: number): ServiceRound => ({ served: 1, refusals: [], withoutMachine: 0, waitBeforeNext: Duration.ofSeconds(minutes * 60) });

/** @spec service.next-check */
test("the watch asks the game only when the next check is due", async () => {
  const { watch, state, visits, news } = watchOf(async () => roundOf(30));

  await watch.tick();
  state.now = 29 * MINUTE;
  await watch.tick();
  assert.equal(visits(), 1);
  assert.deepEqual(news, [{ kind: "round", round: roundOf(30), at: 0, nextAt: 30 * MINUTE }]);

  state.now = 30 * MINUTE;
  await watch.tick();
  assert.equal(visits(), 2);
});

/** @spec service.opt-in */
test("switched off, the watch asks nothing; switched on again, it asks at once", async () => {
  const { watch, state, visits, news } = watchOf(async () => roundOf(60));
  await watch.tick();

  state.isOn = false;
  await watch.tick();
  assert.equal(visits(), 1);
  assert.deepEqual(news.at(-1), { kind: "off" });

  state.isOn = true;
  await watch.tick();
  assert.equal(visits(), 2);
});

/** @spec service.failure */
test("when the game cannot be read, the watch says so and tries again ten minutes later", async () => {
  const { watch, state, visits, news } = watchOf(async () => { throw new Error("HTTP 502"); });

  await watch.tick();
  assert.deepEqual(news, [{ kind: "failed", reason: "HTTP 502", at: 0, nextAt: 10 * MINUTE }]);

  state.now = 9 * MINUTE;
  await watch.tick();
  assert.equal(visits(), 1);
  state.now = 10 * MINUTE;
  await watch.tick();
  assert.equal(visits(), 2);
});

/** @spec service.next-check */
test("a visit still under way is not doubled", async () => {
  let finish = (_: ServiceRound) => {};
  const { watch, visits } = watchOf(() => new Promise(resolve => { finish = resolve; }));

  const first = watch.tick();
  await watch.tick();
  finish(roundOf(60));
  await first;

  assert.equal(visits(), 1);
});
