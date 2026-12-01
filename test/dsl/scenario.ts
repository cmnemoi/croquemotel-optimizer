import { HotelDsl } from "./hotel-dsl.ts";
import { OptimizerDsl } from "./optimizer-dsl.ts";
import { InMemoryDriver } from "../drivers/in-memory-driver.ts";

/** A fresh, isolated scenario on the driver chosen by the DRIVER variable. */
export function scenario(): { hotel: HotelDsl; optimizer: OptimizerDsl } {
  const driverName = process.env.DRIVER ?? "in-memory";
  if (driverName !== "in-memory") throw new Error(`Unknown test driver: ${driverName}`);
  const driver = new InMemoryDriver();
  return { hotel: new HotelDsl(driver), optimizer: new OptimizerDsl(driver) };
}
