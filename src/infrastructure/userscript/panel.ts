import type { ApplyResult } from "../../core/application/apply-plan.ts";
import type { Gap } from "../../core/application/compare-with-server.ts";
import type { ProposedPlan } from "../../core/application/propose-plan.ts";
import { Duration } from "../../core/domain/values/duration.ts";
import { note, PanelView, warning, type NumberField } from "./panel-view.ts";
import { PlanPresenter } from "./plan-presenter.ts";
import { MOVE_CAP_LABEL, SEARCH_BUDGET_LABEL, TOKEN_RATE_LABEL } from "./wording.ts";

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

/**
 * @spec panel.open
 * @spec panel.content
 * @spec apply.confirm
 * @spec apply.single-run
 * @spec apply.refresh
 * @spec oracle.show-gaps
 */
export function mountPanel(page: Document, services: PanelServices): void {
  new PanelController(page, services);
}

/** What the panel does when the player opens it, changes a setting or applies the plan. */
class PanelController {
  readonly #services: PanelServices;
  readonly #view: PanelView;
  readonly #presenter: PlanPresenter;
  /** The plan last shown: proposed again as long as the hotel has not changed. */
  #previousPlan: ProposedPlan | undefined;

  constructor(page: Document, services: PanelServices) {
    this.#services = services;
    this.#presenter = new PlanPresenter(services);
    const propose = () => void this.#propose();
    this.#view = new PanelView(page, settingFields(services), { onOpen: propose, onSettingChanged: propose });
  }

  async #propose(): Promise<void> {
    this.#view.showLines(note("Calcul du meilleur plan…"));
    try {
      const started = performance.now();
      const plan = await this.#services.proposePlan(this.#previousPlan);
      const searchTime = Duration.between(started, performance.now());
      this.#showPlan(plan, await this.#services.compareWithServer(), searchTime);
    } catch (failure) {
      this.#view.showLines(warning(`Impossible de lire l'hôtel : ${messageOf(failure)}`));
    }
  }

  #showPlan(plan: ProposedPlan, gaps: Gap[], searchTime: Duration): void {
    this.#previousPlan = plan;
    this.#view.showPlan(this.#presenter.display(plan, gaps, searchTime), () => void this.#applyAndReport(plan));
  }

  async #applyAndReport(plan: ProposedPlan): Promise<void> {
    let report: ApplyResult;
    try {
      report = await this.#services.applyPlan(plan);
    } catch (failure) {
      return this.#view.showLines(warning(`Échec de l'application : ${messageOf(failure)}`));
    }
    if (report.kind === "outdated") {
      this.#showPlan(report.newPlan, await this.#services.compareWithServer(), Duration.ofMilliseconds(0));
      return this.#view.warnAbove("L'hôtel a changé depuis le calcul : voici le nouveau plan. Rien n'a été envoyé.");
    }
    await this.#services.refreshGame();
    if (report.kind === "applied") return this.#view.showLines(note("Plan appliqué."));
    this.#view.showLines(
      warning(`Le jeu a refusé : ${this.#presenter.describe(report.refused, plan)} — « ${report.reason} »`),
      note(`${report.done.length} action(s) faite(s) avant le refus. Rien d'autre n'a été envoyé.`),
    );
  }
}

/**
 * @spec panel.token-rate
 * @spec panel.settings
 */
function settingFields(services: PanelServices): NumberField[] {
  return [
    { id: "cmo-token-rate", label: TOKEN_RATE_LABEL, unit: "C€", min: 0, step: 0.5, read: services.tokenRate, save: services.saveTokenRate },
    { id: "cmo-search-budget", label: SEARCH_BUDGET_LABEL, unit: "s", min: 0.5, step: 0.5, read: services.searchBudget, save: services.saveSearchBudget },
    { id: "cmo-move-cap", label: MOVE_CAP_LABEL, unit: "", min: 0, step: 1, read: services.moveCap, save: services.saveMoveCap },
  ];
}

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}
