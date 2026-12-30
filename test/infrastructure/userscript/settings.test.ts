import assert from "node:assert/strict";
import { test } from "node:test";
import { Settings } from "../../../src/infrastructure/userscript/settings.ts";

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

/** @spec panel.settings @spec search.budget @spec move.cap */
test("with nothing saved, the search runs 2 s and moves at most 10 guests", () => {
  const settings = new Settings(memoryStorage());

  assert.equal(settings.searchBudgetSeconds.value(), 2);
  assert.equal(settings.searchBudget().milliseconds, 2_000);
  assert.equal(settings.moveCap.value(), 10);
});

/** @spec panel.settings */
test("the settings saved are read back on the next visit", () => {
  const storage = memoryStorage();
  new Settings(storage).searchBudgetSeconds.save(5);
  new Settings(storage).moveCap.save(0);

  const settings = new Settings(storage);

  assert.equal(settings.searchBudgetSeconds.value(), 5);
  assert.equal(settings.moveCap.value(), 0);
});

/** @spec panel.settings */
test("a budget or a cap that is not one is refused and the previous one stays", () => {
  const settings = new Settings(memoryStorage());
  settings.searchBudgetSeconds.save(3);
  settings.moveCap.save(4);

  assert.equal(settings.searchBudgetSeconds.save(Number.NaN), false);
  assert.equal(settings.searchBudgetSeconds.save(0.1), false);
  assert.equal(settings.searchBudgetSeconds.save(600), false);
  assert.equal(settings.moveCap.save(-1), false);
  assert.equal(settings.moveCap.save(2.5), false);

  assert.equal(settings.searchBudgetSeconds.value(), 3);
  assert.equal(settings.moveCap.value(), 4);
});

/** @spec panel.buys */
test("the plan buys nothing until the player allows it, and the choice is read back on the next visit", () => {
  const storage = memoryStorage();
  assert.equal(new Settings(storage).buys.value(), false);

  new Settings(storage).buys.save(true);
  assert.equal(new Settings(storage).buys.value(), true);

  new Settings(storage).buys.save(false);
  assert.equal(new Settings(storage).buys.value(), false);
});

/** @spec service.opt-in */
test("the tool answers no request until the player allows it, and the choice is read back on the next visit", () => {
  const storage = memoryStorage();
  assert.equal(new Settings(storage).roomService.value(), false);

  new Settings(storage).roomService.save(true);
  assert.equal(new Settings(storage).roomService.value(), true);
});

/** @spec panel.token-rate */
test("with nothing saved, a token is worth 12 C€", () => {
  assert.equal(new Settings(memoryStorage()).tokenRate.value(), 12);
});

/** @spec panel.token-rate */
test("a saved rate is read back by the next visit", () => {
  const storage = memoryStorage();
  new Settings(storage).tokenRate.save(7.5);

  assert.equal(new Settings(storage).tokenRate.value(), 7.5);
});

/** @spec panel.token-rate */
test("a negative or empty rate is not kept", () => {
  const settings = new Settings(memoryStorage());
  settings.tokenRate.save(5);

  assert.equal(settings.tokenRate.save(-1), false);
  assert.equal(settings.tokenRate.save(Number.NaN), false);
  assert.equal(settings.tokenRate.value(), 5);
});

/** @spec panel.token-rate */
test("the items are valued at the saved rate: a Present, 2 tokens, is worth 20 C€ with a token at 10 C€", () => {
  const settings = new Settings(memoryStorage());
  settings.tokenRate.save(10);

  assert.equal(settings.valuation().valueOf("present").amount, 20);
});
