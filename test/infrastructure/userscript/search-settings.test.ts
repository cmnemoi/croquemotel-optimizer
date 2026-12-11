import assert from "node:assert/strict";
import { test } from "node:test";
import { SearchSettings } from "../../../src/infrastructure/userscript/search-settings.ts";

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

/** @spec panel.settings @spec search.budget @spec move.cap */
test("with nothing saved, the search runs 2 s and moves at most 10 guests", () => {
  const settings = new SearchSettings(memoryStorage());

  assert.equal(settings.budgetSeconds(), 2);
  assert.equal(settings.budget().milliseconds, 2_000);
  assert.equal(settings.moveCap(), 10);
});

/** @spec panel.settings */
test("the settings saved are read back on the next visit", () => {
  const storage = memoryStorage();
  new SearchSettings(storage).saveBudget(5);
  new SearchSettings(storage).saveMoveCap(0);

  const settings = new SearchSettings(storage);

  assert.equal(settings.budgetSeconds(), 5);
  assert.equal(settings.moveCap(), 0);
});

/** @spec panel.settings */
test("a budget or a cap that is not one is refused and the previous one stays", () => {
  const settings = new SearchSettings(memoryStorage());
  settings.saveBudget(3);
  settings.saveMoveCap(4);

  assert.equal(settings.saveBudget(Number.NaN), false);
  assert.equal(settings.saveBudget(0.1), false);
  assert.equal(settings.saveBudget(600), false);
  assert.equal(settings.saveMoveCap(-1), false);
  assert.equal(settings.saveMoveCap(2.5), false);

  assert.equal(settings.budgetSeconds(), 3);
  assert.equal(settings.moveCap(), 4);
});
