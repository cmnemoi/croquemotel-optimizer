import assert from "node:assert/strict";
import { test } from "node:test";
import { TokenRateSetting } from "../../../src/infrastructure/userscript/token-rate-setting.ts";

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

/** @spec panel.token-rate */
test("with nothing saved, a token is worth 3 C€", () => {
  assert.equal(new TokenRateSetting(memoryStorage()).rate(), 3);
});

/** @spec panel.token-rate */
test("a saved rate is read back by the next visit", () => {
  const storage = memoryStorage();
  new TokenRateSetting(storage).save(7.5);

  assert.equal(new TokenRateSetting(storage).rate(), 7.5);
});

/** @spec panel.token-rate */
test("a negative or empty rate is not kept", () => {
  const setting = new TokenRateSetting(memoryStorage());
  setting.save(5);

  assert.equal(setting.save(-1), false);
  assert.equal(setting.save(Number.NaN), false);
  assert.equal(setting.rate(), 5);
});
