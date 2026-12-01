import { HotelDsl } from "./hotel-dsl.ts";
import type { HotelDriver } from "./hotel-driver.ts";
import { OptimizerDsl } from "./optimizer-dsl.ts";
import { DRIVER } from "./drivers.ts";
import { CroquemotelDriver } from "../drivers/croquemotel/croquemotel-driver.ts";
import { InMemoryDriver } from "../drivers/in-memory-driver.ts";

const DRIVERS: Record<string, () => HotelDriver> = {
  "in-memory": () => new InMemoryDriver(),
  croquemotel: () => new CroquemotelDriver(),
};

/** A fresh, isolated scenario on the driver chosen by the DRIVER variable. */
export function scenario(): { hotel: HotelDsl; optimizer: OptimizerDsl } {
  const create = DRIVERS[DRIVER];
  if (!create) throw new Error(`Unknown test driver: ${DRIVER}`);
  const driver = create();
  return { hotel: new HotelDsl(driver), optimizer: new OptimizerDsl(driver) };
}
