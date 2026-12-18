import type { Gap } from "../../core/application/compare-with-server.ts";
import type { ProposedPlan } from "../../core/application/propose-plan.ts";
import { PARCEL_CEILING } from "../../core/domain/parcel.ts";
import { deferredPlacementsOf, type Action } from "../../core/domain/plan.ts";
import { repairPriceOf } from "../../core/domain/repair.ts";
import type { Duration } from "../../core/domain/values/duration.ts";
import {
  applyLabel,
  attendLabel,
  deferredPlacementLabel,
  departureCostsLabel,
  equipLabel,
  moveLabel,
  NO_PARCEL_LABEL,
  PARCEL_OUT_OF_TIME_LABEL,
  parcelCeilingLabel,
  parcelLabel,
  parcelsWaitingLabel,
  purchaseLabel,
  NO_PURCHASE_LABEL,
  PURCHASE_OUT_OF_TIME_LABEL,
  placementLabel,
  repairLabel,
  sacrificeLabel,
  searchStatusLabel,
  searchTimeLabel,
  useLabel,
} from "./wording.ts";

/** The names and numbers the game shows the player, where the plan only knows ids. */
export type Directory = {
  guestName(guestId: string): string;
  roomNumber(bedroomId: string): number;
};

/** A plan as the panel shows it: nothing but the player's words. */
export type PlanDisplay = {
  revenue: string;
  /** Null when leaving costs nothing. */
  departureCosts: string | null;
  status: string;
  gaps: readonly string[];
  steps: readonly string[];
  /** Null when the plan sends nothing now. */
  applyLabel: string | null;
  parcelAdvice: string;
  /** Empty while the advice is being worked out. */
  purchaseAdvice: string;
};

/** Turns a plan into what the player reads. */
export class PlanPresenter {
  readonly #directory: Directory;

  constructor(directory: Directory) {
    this.#directory = directory;
  }

  /** @spec panel.content */
  display(plan: ProposedPlan, gaps: readonly Gap[], searchTime: Duration): PlanDisplay {
    const searchLabel = plan.fromCache ? "retrouvé dans le cache ⚡" : searchTimeLabel(searchTime);
    const sentNow = actionsSentNow(plan);
    return {
      revenue: `Recettes restantes estimées : ${plan.revenueBefore.amount} C€ → ${plan.revenueAfter.amount} C€`,
      departureCosts: hasDepartureCosts(plan) ? departureCostsLabel(plan.departureCosts) : null,
      status: `${searchStatusLabel(plan.optimality)}, ${searchLabel}.`,
      gaps: gaps.map(gap => this.#describeGap(gap)),
      steps: plan.actions.map(action => this.describe(action, plan)),
      applyLabel: sentNow === 0 ? null : applyLabel(sentNow),
      parcelAdvice: this.#parcelAdvice(plan),
      purchaseAdvice: purchaseAdvice(plan),
    };
  }

  describe(action: Action, plan: ProposedPlan): string {
    const guestName = (guestId: string) => this.#directory.guestName(guestId);
    if (action.kind === "sacrifice") {
      return sacrificeLabel({
        guestName: guestName(action.guestId),
        roomNumber: this.#directory.roomNumber(action.labId),
        cost: plan.sacrificeCosts.get(action.guestId)!.amount,
        someSpared: plan.basis.research.paddedCell > 0,
      });
    }
    const roomNumber = this.#directory.roomNumber(action.bedroomId);
    const satisfactionOf = (guestId: string) => plan.predictedSatisfactions.get(guestId)!.value;
    switch (action.kind) {
      case "collect":
        return `Ramasser l'objet oublié en chambre ${roomNumber}`;
      case "equip": {
        const guestId = guestLodgedBy(plan, action.bedroomId)!.id;
        return equipLabel({ equipment: action.equipment, roomNumber, guestName: guestName(guestId), satisfaction: satisfactionOf(guestId) });
      }
      case "use": {
        const guestId = guestLodgedBy(plan, action.bedroomId)?.id;
        return useLabel({ item: action.item, roomNumber, guest: guestId ? { name: guestName(guestId), satisfaction: satisfactionOf(guestId) } : null });
      }
      case "move":
        return moveLabel({
          guestName: guestName(action.guestId),
          fromRoomNumber: this.#directory.roomNumber(hotelBefore(action, plan).bedroomOf(action.guestId).id),
          roomNumber,
          satisfaction: satisfactionOf(action.guestId),
        });
      case "attend":
        return attendLabel({
          guestName: guestName(guestLodgedBy(plan, action.bedroomId)!.id),
          roomNumber,
          averageGain: plan.attentionGains.get(action.bedroomId)!.amount,
        });
      case "repair": {
        const bedroom = hotelBefore(action, plan).bedroom(action.bedroomId);
        return repairLabel({ roomNumber, points: action.points, cost: repairPriceOf(bedroom, plan.basis, action.points).amount });
      }
      case "assign": {
        const placement = { guestName: guestName(action.guestId), roomNumber, satisfaction: satisfactionOf(action.guestId) };
        const repairEnd = hotelBefore(action, plan).bedroom(action.bedroomId).repairEnd;
        return repairEnd ? deferredPlacementLabel({ ...placement, repairEndHour: repairEnd.hours }) : placementLabel(placement);
      }
    }
  }

  /** @spec oracle.show-gaps */
  #describeGap(gap: Gap): string {
    return `${this.#directory.guestName(gap.guestId)} — ${gap.figure} : serveur ${gap.server}, calculé ${gap.computed}`;
  }

  #parcelAdvice(plan: ProposedPlan): string {
    if (plan.parcelsWaiting >= PARCEL_CEILING) return parcelCeilingLabel(plan.parcelsWaiting);
    const suggestion = plan.bestParcel
      ? parcelLabel({
          ...plan.bestParcel,
          roomNumber: this.#directory.roomNumber(plan.bestParcel.bedroomId),
          unlockedGuestNames: plan.bestParcel.unlockedGuestIds.map(guestId => this.#directory.guestName(guestId)),
        })
      : null;
    const advice = plan.parcelSearchFinished ? (suggestion ?? NO_PARCEL_LABEL) : [suggestion, PARCEL_OUT_OF_TIME_LABEL].filter(Boolean).join(" ");
    return plan.parcelsWaiting > 0 ? `${advice} ${parcelsWaitingLabel(plan.parcelsWaiting)}` : advice;
  }
}

/** @spec purchase.best-suggestion @spec purchase.only-what-helps @spec purchase.out-of-time */
function purchaseAdvice(plan: ProposedPlan): string {
  const suggestion = plan.bestPurchase ? purchaseLabel({ ...plan.bestPurchase, price: plan.bestPurchase.price.count }) : null;
  if (plan.purchaseSearchFinished) return suggestion ?? NO_PURCHASE_LABEL;
  return [suggestion, PURCHASE_OUT_OF_TIME_LABEL].filter(Boolean).join(" ");
}

/** @spec panel.departure-costs */
function hasDepartureCosts(plan: ProposedPlan): boolean {
  return Math.round(plan.departureCosts.amount) > 0;
}

/** @spec apply.deferred */
function actionsSentNow(plan: ProposedPlan): number {
  return plan.actions.length - deferredPlacementsOf(plan.basis, plan.actions).size;
}

/** Who sleeps in this bedroom once the whole plan is applied. */
function guestLodgedBy(plan: ProposedPlan, bedroomId: string) {
  return plan.basis.after(plan.actions).bedroom(bedroomId).guest;
}

/** The hotel as this action of the plan finds it. */
function hotelBefore(action: Action, plan: ProposedPlan) {
  return plan.basis.after(plan.actions.slice(0, plan.actions.indexOf(action)));
}
