import type { FoundPlan } from "../../core/application/propose-plan.ts";
import type { Equipment } from "../../core/domain/equipment.ts";
import type { UsableItem } from "../../core/domain/item.ts";
import type { ParcelSuggestion } from "../../core/domain/parcel.ts";
import { AssignAction, AttendAction, RepairAction, CollectAction, EquipAction, MoveAction, UseAction, type Action } from "../../core/domain/plan.ts";
import type { Optimality } from "../../core/domain/search.ts";
import { Money } from "../../core/domain/values/money.ts";

type ActionData =
  | { kind: "collect"; bedroom: string }
  | { kind: "assign" | "move"; guest: string; bedroom: string }
  | { kind: "equip"; equipment: Equipment; bedroom: string }
  | { kind: "use"; item: UsableItem; bedroom: string }
  | { kind: "attend"; bedroom: string }
  | { kind: "repair"; bedroom: string; points: number };

/** A found plan as plain data, the only kind a Web Worker can send. */
export type FoundPlanData = {
  actions: ActionData[];
  optimality: Optimality;
  bestParcel: (Omit<ParcelSuggestion, "gain"> & { gain: number }) | null;
  parcelSearchFinished: boolean;
};

export function encodeFoundPlan(found: FoundPlan): FoundPlanData {
  return {
    actions: found.actions.map(encodeAction),
    optimality: found.optimality,
    bestParcel: found.bestParcel && { ...found.bestParcel, gain: found.bestParcel.gain.amount },
    parcelSearchFinished: found.parcelSearchFinished,
  };
}

export function decodeFoundPlan(data: FoundPlanData): FoundPlan {
  return {
    actions: data.actions.map(decodeAction),
    optimality: data.optimality,
    bestParcel: data.bestParcel && { ...data.bestParcel, gain: Money.of(data.bestParcel.gain) },
    parcelSearchFinished: data.parcelSearchFinished,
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
  }
}

function decodeAction(data: ActionData): Action {
  switch (data.kind) {
    case "collect":
      return new CollectAction(data.bedroom);
    case "assign":
      return new AssignAction({ guest: data.guest, bedroom: data.bedroom });
    case "move":
      return new MoveAction({ guest: data.guest, bedroom: data.bedroom });
    case "equip":
      return new EquipAction({ equipment: data.equipment, bedroom: data.bedroom });
    case "use":
      return new UseAction({ item: data.item, bedroom: data.bedroom });
    case "attend":
      return new AttendAction(data.bedroom);
    case "repair":
      return new RepairAction({ bedroom: data.bedroom, points: data.points });
  }
}
