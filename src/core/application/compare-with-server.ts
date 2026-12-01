import { assessmentOf } from "./assess-hotel.ts";
import type { HotelGateway } from "./hotel-gateway.ts";

/** A figure where the core and the server disagree: the game's rules changed, or the core is wrong. */
export type Gap = { guestId: string; figure: "satisfaction" | "gain"; server: number; computed: number };

/** @spec oracle.compare */
export async function compareWithServer(gateway: HotelGateway): Promise<Gap[]> {
  const { hotel, figures } = await gateway.snapshotWithServerFigures();
  const assessment = assessmentOf(hotel);
  return figures.flatMap(server => {
    const computed = {
      satisfaction: assessment.satisfactionOf(server.guestId).value,
      gain: assessment.nightGainOf(server.guestId).amount,
    };
    return (["satisfaction", "gain"] as const)
      .filter(figure => computed[figure] !== server[figure])
      .map(figure => ({ guestId: server.guestId, figure, server: server[figure], computed: computed[figure] }));
  });
}
