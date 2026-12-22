import type { ProposedPlan } from "../../core/application/propose-plan.ts";
import { Bedroom } from "../../core/domain/bedroom.ts";
import { Guest } from "../../core/domain/guest.ts";
import { Hotel } from "../../core/domain/hotel.ts";
import { Lab } from "../../core/domain/lab.ts";
import { Inventory } from "../../core/domain/inventory.ts";
import { ItemValuation } from "../../core/domain/item.ts";
import { ResearchBonuses } from "../../core/domain/research.ts";
import { sortedById } from "../../core/domain/stable-order.ts";
import { Stay } from "../../core/domain/stay.ts";
import { Damage } from "../../core/domain/values/damage.ts";
import { Effects } from "../../core/domain/values/effects.ts";
import { GameHour } from "../../core/domain/values/game-hour.ts";
import { HotelLevel } from "../../core/domain/values/hotel-level.ts";
import { Money } from "../../core/domain/values/money.ts";
import { RoomLevel } from "../../core/domain/values/room-level.ts";

// Stable order matters when two plans tie. Keep the original iteration order too.
function aliases(entries: readonly { id: string }[], prefix: string) {
  const names = new Map(sortedById(entries).map(({ id }, index) => [id, prefix + String(index).padStart(4, "0")]));
  return (id: string) => names.get(id)!;
}

/** @spec panel.diagnostic */
export function snapshotForReplay(hotel: Hotel) {
  const roomId = aliases(hotel.bedrooms, "R");
  const labId = aliases(hotel.labs, "L");
  const guestId = aliases([...hotel.waitingGuests, ...hotel.occupiedBedrooms().map(room => room.guest!)], "G");
  const guest = (person: Guest) => ({
    id: guestId(person.id), family: person.family, isVip: person.isVip,
    likes: person.likes.list(), dislikes: person.dislikes.list(), emits: person.emits.list(),
    masteryBonus: person.masteryBonus, bonus: person.bonus, troubles: person.troubles,
    movePenalty: person.movePenalty, attentionEnd: person.attentionEndsAt?.hours ?? null,
    nights: person.stay.nightsBooked, departure: person.stay.departure?.hours ?? null,
  });
  const copies = hotel.inventory.copies;
  return {
    now: hotel.now.hours, level: hotel.level.level, idleStaff: hotel.idleStaff, tokens: hotel.tokens, moneyAfterTax: hotel.moneyAfterTax?.amount ?? null,
    research: { ...hotel.research }, tokenRate: hotel.valuation.moneyPerToken.amount,
    copies, otherItems: hotel.inventory.itemsInPocket - Object.values(copies).reduce((sum, count) => sum + count, 0),
    waitingGuests: hotel.waitingGuests.map(guest),
    bedrooms: hotel.bedrooms.map(room => ({
      id: roomId(room.id), floor: room.floor, position: room.position, level: room.level.level,
      damage: room.damage.points, equipment: room.equipment, guest: room.guest && guest(room.guest),
      constructionEnd: room.constructionEnd?.hours ?? null, repairEnd: room.repairEnd?.hours ?? null,
      hasStaff: room.hasStaff, forgotten: Boolean(room.forgottenItem),
    })),
    labs: hotel.labs.map(lab => ({ id: labId(lab.id), constructionEnd: lab.constructionEnd?.hours ?? null, serviceEnd: lab.serviceEnd?.hours ?? null })),
  };
}

type Snapshot = ReturnType<typeof snapshotForReplay>;

export function restoreHotel(snapshot: Snapshot): Hotel {
  const hour = (value: number | null) => value === null ? null : GameHour.of(value);
  const guest = (person: Snapshot["waitingGuests"][number]) => new Guest({
    ...person, likes: Effects.of(...person.likes), dislikes: Effects.of(...person.dislikes), emits: Effects.of(...person.emits),
    attentionEndsAt: hour(person.attentionEnd),
    stay: person.departure === null ? Stay.waiting(person.nights!) : Stay.lodgedUntil(GameHour.of(person.departure)),
  });
  return new Hotel({
    now: GameHour.of(snapshot.now), level: HotelLevel.of(snapshot.level), idleStaff: snapshot.idleStaff,
    // Diagnostics older than the purchases carry no tokens: nothing is bought from them.
    tokens: (snapshot as { tokens?: number }).tokens ?? 0,
    moneyAfterTax: moneyOrNull((snapshot as Partial<Snapshot>).moneyAfterTax),
    // Nor do the older ones carry the Institutes.
    labs: ((snapshot as Partial<Snapshot>).labs ?? []).map(lab => new Lab({ id: lab.id, constructionEnd: hour(lab.constructionEnd), serviceEnd: hour(lab.serviceEnd) })),
    research: new ResearchBonuses(snapshot.research), valuation: ItemValuation.atRate(Money.of(snapshot.tokenRate)),
    inventory: Inventory.of(snapshot.copies, snapshot.otherItems), waitingGuests: snapshot.waitingGuests.map(guest),
    bedrooms: snapshot.bedrooms.map(room => new Bedroom({
      ...room, level: RoomLevel.of(room.level), damage: Damage.of(room.damage), guest: room.guest && guest(room.guest),
      constructionEnd: hour(room.constructionEnd), repairEnd: hour(room.repairEnd), forgottenItem: room.forgotten ? "item" : null,
    })),
  });
}

function moneyOrNull(amount: number | null | undefined): Money | null {
  return typeof amount === "number" ? Money.of(amount) : null;
}

export function diagnosticReport(plan: ProposedPlan, version: string) {
  const { basis, metrics, execution, workerWaitMs, readMs, totalMs } = plan.diagnostic!;
  const settings = { budgetMs: plan.settings.budget!.milliseconds, moveCap: plan.settings.moveCap, tokenRate: basis.valuation.moneyPerToken.amount, buys: plan.settings.buys === true };
  const milliseconds = (value: number) => Math.round(value) + " ms";
  const lines = [
    "Version " + version + (plan.fromCache ? " · dernier calcul en cache" : ""),
    execution === "worker" ? "Web Worker" : "Calcul de secours dans la page · attente " + milliseconds(workerWaitMs),
    "Budget " + settings.budgetMs / 1000 + " s · " + settings.moveCap + " déplacements · " + settings.tokenRate + " C€/jeton · achats " + (settings.buys ? "permis" : "coupés"),
    "Lecture " + milliseconds(readMs) + " · plan " + milliseconds(metrics.planMs) + " · colis " + milliseconds(metrics.parcelMs)
      + " · achat " + milliseconds(metrics.purchaseMs),
    "Total avant comparaison serveur " + milliseconds(totalMs),
    "Plan retenu à " + milliseconds(metrics.bestPlanMs) + " · recherche restante " + milliseconds(metrics.planMs - metrics.bestPlanMs),
    metrics.dispositions + " dispositions examinées en recherche exhaustive",
    metrics.localEvaluations + " évaluations locales · " + metrics.cacheHits + " réutilisations",
    "Le fichier contient l’hôtel avant calcul, les réglages et les mesures. Les identifiants sont remplacés.",
  ];
  return {
    lines,
    json: () => JSON.stringify({
      format: 1, version, settings, hotel: snapshotForReplay(basis),
      fromCache: plan.fromCache, execution, workerWaitMs, readMs, totalMs, metrics,
      optimality: plan.optimality, parcelSearchFinished: plan.parcelSearchFinished, purchaseSearchFinished: plan.purchaseSearchFinished,
      actionCount: plan.actions.length,
    }, null, 2),
  };
}
