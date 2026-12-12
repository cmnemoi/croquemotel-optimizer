import type { ApplyResult } from "../../core/application/apply-plan.ts";
import type { Gap } from "../../core/application/compare-with-server.ts";
import type { ProposedPlan } from "../../core/application/propose-plan.ts";
import { deferredPlacementsOf, type Action } from "../../core/domain/plan.ts";
import { repairPriceOf } from "../../core/domain/repair.ts";
import { Duration } from "../../core/domain/values/duration.ts";
import { PARCEL_CEILING } from "../../core/domain/parcel.ts";
import {
  applyLabel,
  deferredPlacementLabel,
  repairLabel,
  departureCostsLabel,
  equipLabel,
  attendLabel,
  moveLabel,
  NO_PARCEL_LABEL,
  PARCEL_OUT_OF_TIME_LABEL,
  parcelCeilingLabel,
  parcelLabel,
  parcelsWaitingLabel,
  placementLabel,
  searchStatusLabel,
  searchTimeLabel,
  MOVE_CAP_LABEL,
  SEARCH_BUDGET_LABEL,
  TOKEN_RATE_LABEL,
  useLabel,
} from "./wording.ts";

/** What the panel needs from the rest of the userscript. */
export type PanelServices = {
  proposePlan(previousPlan?: ProposedPlan): Promise<ProposedPlan>;
  applyPlan(plan: ProposedPlan): Promise<ApplyResult>;
  compareWithServer(): Promise<Gap[]>;
  guestName(guestId: string): string;
  roomNumber(bedroomId: string): number;
  refreshGame(): Promise<void>;
  /** C€ per token, as the player set it. */
  tokenRate(): number;
  /** Returns false when the rate is not one. */
  saveTokenRate(rate: number): boolean;
  /** How long the search may run, in seconds. */
  searchBudget(): number;
  /** Returns false when the budget is not one. */
  saveSearchBudget(seconds: number): boolean;
  /** The most guests a plan may move. */
  moveCap(): number;
  /** Returns false when the cap is not one. */
  saveMoveCap(moves: number): boolean;
};

const STYLE = `
#cmo-toggle { position: fixed; right: 16px; bottom: 16px; z-index: 99999; padding: 8px 14px; border-radius: 8px;
  border: 0; background: #6b3fa0; color: #fff; font: 600 14px system-ui, sans-serif; cursor: pointer; }
#cmo-panel { position: fixed; right: 16px; bottom: 64px; z-index: 99999; box-sizing: border-box; width: min(388px, calc(100vw - 32px)); max-height: 70vh; overflow: auto;
  padding: 14px; border-radius: 10px; background: #fffdf8; color: #2b2233; box-shadow: 0 8px 30px rgba(0,0,0,.35);
  font: 14px/1.45 system-ui, sans-serif; }
#cmo-panel[hidden] { display: none; }
.cmo-off #cmo-toggle, .cmo-off #cmo-panel { display: none; }
#cmo-panel h2 { margin: 0 0 8px; font-size: 16px; }
#cmo-panel .cmo-total { font-weight: 600; margin: 0 0 4px; font-variant-numeric: tabular-nums; }
#cmo-panel p { margin: 0 0 6px; }
#cmo-panel ol { margin: 12px 0 6px; padding-left: 20px; }
#cmo-panel li + li { margin-top: 4px; }
#cmo-panel .cmo-status { color: #6b5a7a; font-size: 12px; }
#cmo-panel .cmo-warning { color: #a3261c; }
#cmo-panel button { margin: 8px 0; padding: 6px 12px; border-radius: 6px; border: 1px solid #6b3fa0; background: #6b3fa0;
  color: #fff; cursor: pointer; font: inherit; }
#cmo-panel button:disabled { opacity: .5; cursor: wait; }
#cmo-panel .cmo-settings { margin-top: 10px; padding-top: 8px; border-top: 1px solid #e4dcea; font-size: 12px; color: #6b5a7a; }
#cmo-panel .cmo-settings label { display: block; }
#cmo-panel .cmo-settings label + label { margin-top: 4px; }
#cmo-panel .cmo-settings input { width: 5em; margin: 0 4px; font: inherit; }
`;

/**
 * @spec panel.open
 * @spec panel.content
 * @spec apply.confirm
 * @spec apply.single-run
 * @spec apply.refresh
 * @spec oracle.show-gaps
 */
export function mountPanel(page: Document, services: PanelServices): void {
  const style = page.createElement("style");
  style.textContent = STYLE;
  const toggle = button(page, "Optimiser");
  toggle.id = "cmo-toggle";
  const panel = page.createElement("section");
  panel.id = "cmo-panel";
  panel.hidden = true;
  panel.setAttribute("aria-live", "polite");
  page.body.append(style, toggle, panel);

  const show = (...content: Node[]) =>
    panel.replaceChildren(heading(page, "Optimiseur CroqueMotel"), ...content, settings(page, services, () => void propose()));
  let previousPlan: ProposedPlan | undefined;

  const propose = async () => {
    show(text(page, "Calcul du meilleur plan…"));
    try {
      const started = performance.now();
      const plan = await services.proposePlan(previousPlan);
      const searchTime = Duration.between(started, performance.now());
      showPlan(plan, await services.compareWithServer(), searchTime);
    } catch (failure) {
      show(warning(page, `Impossible de lire l'hôtel : ${messageOf(failure)}`));
    }
  };

  const showPlan = (plan: ProposedPlan, gaps: Gap[], searchTime: Duration) => {
    previousPlan = plan;
    const searchLabel = plan.fromCache ? "retrouvé dans le cache ⚡" : searchTimeLabel(searchTime);
    const summary: Node[] = [
      text(page, `Recettes restantes estimées : ${plan.revenueBefore.amount} C€ → ${plan.revenueAfter.amount} C€`, "cmo-total"),
      ...(hasDepartureCosts(plan) ? [text(page, departureCostsLabel(plan.departureCosts), "cmo-total")] : []),
      text(page, `${searchStatusLabel(plan.optimality)}, ${searchLabel}.`, "cmo-status"),
      ...(gaps.length > 0 ? [gapsList(page, gaps, services)] : []),
    ];
    const parcel = text(page, parcelAdvice(plan, services), "cmo-status");
    if (plan.actions.length === 0) return show(...summary, text(page, "Rien à faire : l'hôtel est déjà au mieux."), parcel);
    const steps = page.createElement("ol");
    for (const action of plan.actions) steps.append(item(page, describe(action, plan, services)));
    const sentNow = actionsSentNow(plan);
    if (sentNow === 0) return show(...summary, steps, parcel);
    const apply = button(page, applyLabel(sentNow));
    apply.addEventListener("click", async () => {
      apply.disabled = true;
      apply.textContent = "Application en cours…";
      await applyAndReport(plan);
    });
    show(...summary, steps, apply, parcel);
  };

  const applyAndReport = async (plan: ProposedPlan) => {
    let report: ApplyResult;
    try {
      report = await services.applyPlan(plan);
    } catch (failure) {
      return show(warning(page, `Échec de l'application : ${messageOf(failure)}`));
    }
    if (report.kind === "outdated") {
      showPlan(report.newPlan, await services.compareWithServer(), Duration.ofMilliseconds(0));
      return panel.prepend(warning(page, "L'hôtel a changé depuis le calcul : voici le nouveau plan. Rien n'a été envoyé."));
    }
    await services.refreshGame();
    if (report.kind === "applied") return show(text(page, "Plan appliqué."));
    show(
      warning(page, `Le jeu a refusé : ${describe(report.refused, plan, services)} — « ${report.reason} »`),
      text(page, `${report.done.length} action(s) faite(s) avant le refus. Rien d'autre n'a été envoyé.`),
    );
  };

  toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) void propose();
  });
}

/**
 * @spec panel.token-rate
 * @spec panel.settings
 */
function settings(page: Document, services: PanelServices, onChange: () => void): Node {
  const block = page.createElement("div");
  block.className = "cmo-settings";
  block.append(
    numberSetting(page, { id: "cmo-token-rate", label: TOKEN_RATE_LABEL, unit: "C€", min: 0, step: 0.5, read: services.tokenRate, save: services.saveTokenRate }, onChange),
    numberSetting(page, { id: "cmo-search-budget", label: SEARCH_BUDGET_LABEL, unit: "s", min: 0.5, step: 0.5, read: services.searchBudget, save: services.saveSearchBudget }, onChange),
    numberSetting(page, { id: "cmo-move-cap", label: MOVE_CAP_LABEL, unit: "", min: 0, step: 1, read: services.moveCap, save: services.saveMoveCap }, onChange),
  );
  return block;
}

type NumberSetting = { id: string; label: string; unit: string; min: number; step: number; read: () => number; save: (value: number) => boolean };

/** A number the player types; a value that is not one puts the saved one back. */
function numberSetting(page: Document, setting: NumberSetting, onChange: () => void): Node {
  const label = page.createElement("label");
  const input = page.createElement("input");
  input.id = setting.id;
  input.type = "number";
  input.min = String(setting.min);
  input.step = String(setting.step);
  input.value = String(setting.read());
  input.addEventListener("change", () => {
    if (setting.save(input.valueAsNumber)) onChange();
    else input.value = String(setting.read());
  });
  label.append(setting.label, input, setting.unit);
  return label;
}

/** @spec panel.departure-costs */
function hasDepartureCosts(plan: ProposedPlan): boolean {
  return Math.round(plan.departureCosts.amount) > 0;
}

/** @spec apply.deferred */
function actionsSentNow(plan: ProposedPlan): number {
  return plan.actions.length - deferredPlacementsOf(plan.basis, plan.actions).size;
}

function describe(action: Action, plan: ProposedPlan, services: PanelServices): string {
  const roomNumber = services.roomNumber(action.bedroomId);
  const satisfactionOf = (guestId: string) => plan.predictedSatisfactions.get(guestId)!.value;
  switch (action.kind) {
    case "collect":
      return `Ramasser l'objet oublié en chambre ${roomNumber}`;
    case "equip": {
      const guestId = guestLodgedBy(plan, action.bedroomId)!.id;
      return equipLabel({ equipment: action.equipment, roomNumber, guestName: services.guestName(guestId), satisfaction: satisfactionOf(guestId) });
    }
    case "use": {
      const guestId = guestLodgedBy(plan, action.bedroomId)?.id;
      return useLabel({ item: action.item, roomNumber, guest: guestId ? { name: services.guestName(guestId), satisfaction: satisfactionOf(guestId) } : null });
    }
    case "move":
      return moveLabel({
        guestName: services.guestName(action.guestId),
        fromRoomNumber: services.roomNumber(hotelBefore(action, plan).bedroomOf(action.guestId).id),
        roomNumber,
        satisfaction: satisfactionOf(action.guestId),
      });
    case "attend":
      return attendLabel({
        guestName: services.guestName(guestLodgedBy(plan, action.bedroomId)!.id),
        roomNumber,
        averageGain: plan.attentionGains.get(action.bedroomId)!.amount,
      });
    case "repair": {
      const bedroom = hotelBefore(action, plan).bedroom(action.bedroomId);
      return repairLabel({ roomNumber, points: action.points, cost: repairPriceOf(bedroom, plan.basis, action.points).amount });
    }
    case "assign": {
      const placement = { guestName: services.guestName(action.guestId), roomNumber, satisfaction: satisfactionOf(action.guestId) };
      const repairEnd = hotelBefore(action, plan).bedroom(action.bedroomId).repairEnd;
      return repairEnd ? deferredPlacementLabel({ ...placement, repairEndHour: repairEnd.hours }) : placementLabel(placement);
    }
  }
}

/** Who sleeps in this bedroom once the whole plan is applied. */
function guestLodgedBy(plan: ProposedPlan, bedroomId: string) {
  return plan.basis.after(plan.actions).bedroom(bedroomId).guest;
}

/** The hotel as this action of the plan finds it. */
function hotelBefore(action: Action, plan: ProposedPlan) {
  return plan.basis.after(plan.actions.slice(0, plan.actions.indexOf(action)));
}

function parcelAdvice(plan: ProposedPlan, services: PanelServices): string {
  if (plan.parcelsWaiting >= PARCEL_CEILING) return parcelCeilingLabel(plan.parcelsWaiting);
  const suggestion = plan.bestParcel
    ? parcelLabel({
        ...plan.bestParcel,
        roomNumber: services.roomNumber(plan.bestParcel.bedroomId),
        unlockedGuestNames: plan.bestParcel.unlockedGuestIds.map(guestId => services.guestName(guestId)),
      })
    : null;
  const advice = plan.parcelSearchFinished ? (suggestion ?? NO_PARCEL_LABEL) : [suggestion, PARCEL_OUT_OF_TIME_LABEL].filter(Boolean).join(" ");
  return plan.parcelsWaiting > 0 ? `${advice} ${parcelsWaitingLabel(plan.parcelsWaiting)}` : advice;
}

function gapsList(page: Document, gaps: Gap[], services: PanelServices): Node {
  const box = page.createElement("div");
  box.append(warning(page, "Écart avec le serveur : les règles du jeu ont peut-être changé. Le plan peut être faux."));
  const list = page.createElement("ul");
  for (const gap of gaps) {
    list.append(item(page, `${services.guestName(gap.guestId)} — ${gap.figure} : serveur ${gap.server}, calculé ${gap.computed}`));
  }
  box.append(list);
  return box;
}

function heading(page: Document, content: string): Node {
  const element = page.createElement("h2");
  element.textContent = content;
  return element;
}

function text(page: Document, content: string, className?: string): HTMLElement {
  const element = page.createElement("p");
  element.textContent = content;
  if (className) element.className = className;
  return element;
}

function warning(page: Document, content: string): HTMLElement {
  return text(page, content, "cmo-warning");
}

function item(page: Document, content: string): Node {
  const element = page.createElement("li");
  element.textContent = content;
  return element;
}

function button(page: Document, label: string): HTMLButtonElement {
  const element = page.createElement("button");
  element.type = "button";
  element.textContent = label;
  return element;
}

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}
