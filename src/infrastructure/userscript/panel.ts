import { diagnosticReport } from "./diagnostic.ts";
import type { ApplyResult } from "../../core/application/apply-plan.ts";
import type { Gap } from "../../core/application/compare-with-server.ts";
import type { ProposedPlan } from "../../core/application/propose-plan.ts";
import { Duration } from "../../core/domain/values/duration.ts";
import { messageOf } from "../../core/application/failure-message.ts";
import type { ServiceNews } from "./service-watch.ts";
import { note, PanelView, warning, type SettingFields } from "./panel-view.ts";
import { PlanPresenter, type Directory } from "./plan-presenter.ts";
import { ADVICE_IN_PROGRESS_LABEL, BUYS_LABEL, MOVE_CAP_LABEL, ROOM_SERVICE_LABEL, SEARCH_BUDGET_LABEL, serviceNewsLabel, TOKEN_RATE_LABEL } from "./wording.ts";

declare const SCRIPT_VERSION: string;

/** A number the player sets on the panel; saving returns false when the value is not a valid one. */
type NumberSetting = { value(): number; save(value: number): boolean };

/** A choice the player ticks on the panel. */
type SwitchSetting = { value(): boolean; save(value: boolean): void };

export type PanelSettings = {
  /** C€ per token. */
  tokenRate: NumberSetting;
  /** How long the search may run. */
  searchBudgetSeconds: NumberSetting;
  /** The most guests a plan may move. */
  moveCap: NumberSetting;
  /** Whether the plan may buy from the Supermarket. */
  buys: SwitchSetting;
  /** Whether the tool answers the guests' requests by itself. */
  roomService: SwitchSetting;
};

/** What the panel needs from the rest of the userscript. */
export type PanelServices = {
  proposePlan(previousPlan?: ProposedPlan, preview?: (plan: ProposedPlan) => void): Promise<ProposedPlan>;
  applyPlan(plan: ProposedPlan): Promise<ApplyResult>;
  compareWithServer(): Promise<Gap[]>;
  directory: Directory;
  refreshGame(): Promise<void>;
  settings: PanelSettings;
};

/**
 * @spec panel.open
 * @spec panel.content
 * @spec apply.confirm
 * @spec apply.single-run
 * @spec apply.refresh
 * @spec oracle.show-gaps
 */
export function mountPanel(page: Document, services: PanelServices): { showServiceNews(news: ServiceNews): void } {
  return new PanelController(page, services);
}

/** What the panel does when the player opens it, changes a setting or applies the plan. */
class PanelController {
  readonly #services: PanelServices;
  readonly #view: PanelView;
  readonly #presenter: PlanPresenter;
  #revision = 0;
  /** The plan last shown: proposed again as long as the hotel has not changed. */
  #previousPlan: ProposedPlan | undefined;

  constructor(page: Document, services: PanelServices) {
    this.#services = services;
    this.#presenter = new PlanPresenter(services.directory);
    const propose = () => void this.#propose();
    this.#view = new PanelView(page, settingFields(services.settings), { onOpen: propose, onSettingChanged: propose });
  }

  /** @spec service.status */
  showServiceNews(news: ServiceNews): void {
    this.#view.showServiceStatus(serviceNewsLabel(news));
  }

  async #propose(): Promise<void> {
    const revision = ++this.#revision;
    this.#view.showLines(note("Calcul du meilleur plan…"));
    try {
      const started = performance.now();
      const plan = await this.#services.proposePlan(this.#previousPlan, preview => {
        if (revision !== this.#revision) return;
        const display = this.#presenter.display(preview, [], Duration.between(started, performance.now()));
        this.#view.showPlan({ ...display, parcelAdvice: ADVICE_IN_PROGRESS_LABEL });
      });
      const searchTime = Duration.between(started, performance.now());
      if (revision !== this.#revision) return;
      const gaps = await this.#services.compareWithServer();
      if (revision === this.#revision) this.#showPlan(plan, gaps, searchTime);
    } catch (failure) {
      if (revision !== this.#revision) return;
      this.#view.showLines(warning(`Impossible de lire l'hôtel : ${messageOf(failure)}`));
    }
  }

  #showPlan(plan: ProposedPlan, gaps: Gap[], searchTime: Duration): void {
    this.#previousPlan = plan;
    this.#view.showPlan(this.#presenter.display(plan, gaps, searchTime), () => void this.#applyAndReport(plan));
    if (plan.diagnostic) this.#view.showDiagnostic(diagnosticReport(plan, SCRIPT_VERSION));
  }

  async #applyAndReport(plan: ProposedPlan): Promise<void> {
    let report: ApplyResult;
    const started = performance.now();
    try {
      report = await this.#services.applyPlan(plan);
    } catch (failure) {
      return this.#view.showLines(warning(`Échec de l'application : ${messageOf(failure)}`));
    }
    if (report.kind === "outdated") {
      const searchTime = Duration.between(started, performance.now());
      this.#showPlan(report.newPlan, await this.#services.compareWithServer(), searchTime);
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
 * @spec panel.buys
 * @spec service.opt-in
 */
function settingFields(settings: PanelSettings): SettingFields {
  return {
    numbers: [
      { id: "cmo-token-rate", label: TOKEN_RATE_LABEL, unit: "C€", min: 0, step: 0.5, setting: settings.tokenRate },
      { id: "cmo-search-budget", label: SEARCH_BUDGET_LABEL, unit: "s", min: 0.5, step: 0.5, setting: settings.searchBudgetSeconds },
      { id: "cmo-move-cap", label: MOVE_CAP_LABEL, unit: "", min: 0, step: 1, setting: settings.moveCap },
    ],
    switches: [
      { id: "cmo-buys", label: BUYS_LABEL, setting: settings.buys },
      { id: "cmo-room-service", label: ROOM_SERVICE_LABEL, setting: settings.roomService },
    ],
  };
}
