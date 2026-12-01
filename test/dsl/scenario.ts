import { after, test } from "node:test";
import { closeBrowser } from "../drivers/e2e/browser.ts";
import { E2eDriver } from "../drivers/e2e/e2e-driver.ts";
import { sandbox, stopSandbox } from "../drivers/e2e/sandbox.ts";
import { UnitDriver } from "../drivers/unit/unit-driver.ts";
import { activeDrivers, type DriverName } from "./drivers.ts";
import { HotelDsl } from "./hotel-dsl.ts";
import type { HotelDriver } from "./hotel-driver.ts";
import { OptimizerDsl } from "./optimizer-dsl.ts";

export type Scenario = { hotel: HotelDsl; optimizer: OptimizerDsl };

/** Some scenarios need what only one driver can do; they say why they skip the other. */
export type ScenarioOptions = { onlyOn: DriverName[]; because: string };

const CREATE_DRIVER: Record<DriverName, () => Promise<HotelDriver>> = {
  unit: async () => new UnitDriver(),
  e2e: async () => new E2eDriver(await sandbox()),
};

after(async () => {
  await closeBrowser();
  await stopSandbox();
});

/**
 * Registers the scenario once per active driver, like a parametrized test:
 * the same business steps run on the core in memory (unit) and on the
 * userscript in the real game (e2e).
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
