import type { FoundPlan } from "../../core/application/search-plan.ts";
import type { Equipment } from "../../core/domain/equipment.ts";
import type { UsableItem } from "../../core/domain/item.ts";
import type { Item } from "../../core/domain/item.ts";
import type { ParcelSuggestion } from "../../core/domain/parcel-advice.ts";
import { AssignAction, AttendAction, RepairAction, CollectAction, EquipAction, MoveAction, SacrificeAction, UseAction, type Action } from "../../core/domain/plan.ts";
import type { Optimality } from "../../core/domain/search.ts";
import { Money } from "../../core/domain/values/money.ts";
import { Tokens } from "../../core/domain/values/tokens.ts";

type ActionData =
  | { kind: "collect"; bedroom: string }
  | { kind: "assign" | "move"; guest: string; bedroom: string }
  | { kind: "equip"; equipment: Equipment; bedroom: string }
  | { kind: "use"; item: UsableItem; bedroom: string }
  | { kind: "attend"; bedroom: string }
  | { kind: "repair"; bedroom: string; points: number }
  | { kind: "sacrifice"; guest: string; lab: string };

/** A found plan as plain data, the only kind a Web Worker can send. */
export type FoundPlanData = {
  metrics?: FoundPlan["metrics"];
  actions: ActionData[];
  optimality: Optimality;
  bestParcel: (Omit<ParcelSuggestion, "gain"> & { gain: number }) | null;
  parcelSearchFinished: boolean;
  bestPurchase: { item: Item; price: number; gain: number } | null;
  purchaseSearchFinished: boolean;
};

export function encodeFoundPlan(found: FoundPlan): FoundPlanData {
  return {
    metrics: found.metrics,
    actions: found.actions.map(encodeAction),
    optimality: found.optimality,
    bestParcel: found.bestParcel && { ...found.bestParcel, gain: found.bestParcel.gain.amount },
    parcelSearchFinished: found.parcelSearchFinished,
    bestPurchase: found.bestPurchase && { item: found.bestPurchase.item, price: found.bestPurchase.price.count, gain: found.bestPurchase.gain.amount },
    purchaseSearchFinished: found.purchaseSearchFinished,
  };
}

export function decodeFoundPlan(plain: FoundPlanData): FoundPlan {
  return {
    metrics: plain.metrics,
    actions: plain.actions.map(decodeAction),
    optimality: plain.optimality,
    bestParcel: plain.bestParcel && { ...plain.bestParcel, gain: Money.of(plain.bestParcel.gain) },
    parcelSearchFinished: plain.parcelSearchFinished,
    bestPurchase: plain.bestPurchase && { item: plain.bestPurchase.item, price: Tokens.of(plain.bestPurchase.price), gain: Money.of(plain.bestPurchase.gain) },
    purchaseSearchFinished: plain.purchaseSearchFinished,
  };
}

function encodeAction(action: Action): ActionData {
  switch (action.kind) {
    case "collect":
      return { kind: "collect", bedroom: action.bedroomId };
    case "assign":
    case "move":
      return { kind: action.kind, guest: action.guestId, bedroom: action.bedroomId };
    case "equip":
      return { kind: "equip", equipment: action.equipment, bedroom: action.bedroomId };
    case "use":
      return { kind: "use", item: action.item, bedroom: action.bedroomId };
    case "attend":
      return { kind: "attend", bedroom: action.bedroomId };
    case "repair":
      return { kind: "repair", bedroom: action.bedroomId, points: action.points };
    case "sacrifice":
      return { kind: "sacrifice", guest: action.guestId, lab: action.labId };
  }
}

function decodeAction(plain: ActionData): Action {
  switch (plain.kind) {
    case "collect":
      return new CollectAction(plain.bedroom);
    case "assign":
      return new AssignAction({ guest: plain.guest, bedroom: plain.bedroom });
    case "move":
      return new MoveAction({ guest: plain.guest, bedroom: plain.bedroom });
    case "equip":
      return new EquipAction({ equipment: plain.equipment, bedroom: plain.bedroom });
    case "use":
      return new UseAction({ item: plain.item, bedroom: plain.bedroom });
    case "attend":
      return new AttendAction(plain.bedroom);
    case "repair":
      return new RepairAction({ bedroom: plain.bedroom, points: plain.points });
    case "sacrifice":
      return new SacrificeAction({ guest: plain.guest, lab: plain.lab });
  }
}
