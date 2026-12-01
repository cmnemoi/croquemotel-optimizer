import { after, test } from "node:test";
import { CroquemotelDriver } from "../drivers/croquemotel/croquemotel-driver.ts";
import { sandbox, stopSandbox } from "../drivers/croquemotel/sandbox.ts";
import { InMemoryDriver } from "../drivers/in-memory-driver.ts";
import { closeBrowser } from "../drivers/userscript/browser.ts";
import { UserscriptDriver } from "../drivers/userscript/userscript-driver.ts";
import { activeDrivers, type DriverName } from "./drivers.ts";
import { HotelDsl } from "./hotel-dsl.ts";
import type { HotelDriver } from "./hotel-driver.ts";
import { OptimizerDsl } from "./optimizer-dsl.ts";

export type Scenario = { hotel: HotelDsl; optimizer: OptimizerDsl };

/** Some scenarios need what only some drivers can do; they say why they skip the others. */
export type ScenarioOptions = { onlyOn: DriverName[]; because: string };

const CREATE_DRIVER: Record<DriverName, () => Promise<HotelDriver>> = {
  "in-memory": async () => new InMemoryDriver(),
  croquemotel: async () => new CroquemotelDriver(await sandbox()),
  userscript: async () => new UserscriptDriver(await sandbox()),
};

after(async () => {
  await closeBrowser();
  await stopSandbox();
});

/**
 * Registers the scenario once per active driver, like a parametrized test:
 * the same business steps run in memory, against a real server, and in the
 * userscript.
 */
export function scenarioTest(name: string, body: (scenario: Scenario) => Promise<void>): void;
export function scenarioTest(name: string, options: ScenarioOptions, body: (scenario: Scenario) => Promise<void>): void;
export function scenarioTest(
  name: string,
  optionsOrBody: ScenarioOptions | ((scenario: Scenario) => Promise<void>),
  maybeBody?: (scenario: Scenario) => Promise<void>,
): void {
  const options = typeof optionsOrBody === "function" ? null : optionsOrBody;
  const body = typeof optionsOrBody === "function" ? optionsOrBody : maybeBody!;
  for (const driverName of activeDrivers()) {
    const skip = options && !options.onlyOn.includes(driverName) ? `only on ${options.onlyOn.join(", ")}: ${options.because}` : false;
    test(`${name} [${driverName}]`, { skip }, async () => {
      const driver = await CREATE_DRIVER[driverName]();
      await body({ hotel: new HotelDsl(driver), optimizer: new OptimizerDsl(driver) });
    });
  }
}
