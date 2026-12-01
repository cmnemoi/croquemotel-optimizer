/** The driver the scenarios run on, chosen by the DRIVER variable. */
export const DRIVER = process.env.DRIVER ?? "in-memory";

/**
 * Some scenarios need something only a fake server can do: move the game
 * clock, or make the game refuse one precise action. They run in memory and
 * say why they are skipped elsewhere.
 */
export function inMemoryOnly(reason: string): { skip: string | false } {
  return { skip: DRIVER === "in-memory" ? false : `in memory only: ${reason}` };
}
