import { applyPlan } from "../../core/application/apply-plan.ts";
import { placeAfterRepairs } from "../../core/application/place-after-repairs.ts";
import { compareWithServer } from "../../core/application/compare-with-server.ts";
import type { HotelGateway } from "../../core/application/hotel-gateway.ts";
import { proposePlan, type PlanSettings } from "../../core/application/propose-plan.ts";
import { searchPlan, type PlanSearcher } from "../../core/application/search-plan.ts";
import { valuedAt } from "../../core/application/valued-gateway.ts";
import { CroquemotelGateway } from "../croquemotel/croquemotel-gateway.ts";
import { browserHttp } from "./browser-http.ts";
import { mountPanel } from "./panel.ts";
import { RecordingHttp } from "./recording-http.ts";
import { searchTimeWithin } from "./search-budget.ts";
import { Settings } from "./settings.ts";
import { workerSearcher, type SearchWorker } from "./worker-searcher.ts";

/** The search worker's bundle, inlined by the build. */
declare const SEARCH_WORKER_SOURCE: string;

type NuxtWindow = Window & { $nuxt?: { $store?: { dispatch(action: string): Promise<unknown> } } };

/** Read again at each use: the player may change them between two plans. */
const settings = new Settings(localStorage);

function planSettings(): PlanSettings {
  return { moveCap: settings.moveCap.value(), budget: settings.searchBudget(), tokenRate: settings.tokenRate.value() };
}

function startWorker(): SearchWorker {
  const url = URL.createObjectURL(new Blob([SEARCH_WORKER_SOURCE], { type: "text/javascript" }));
  return new Worker(url) as unknown as SearchWorker;
}

/** Asks the game to reload its hotel; reloads the page if the game's store cannot be reached. */
async function refreshGame(): Promise<void> {
  const store = (window as NuxtWindow).$nuxt?.$store;
  if (store) {
    try {
      await store.dispatch("game/fetchAll");
      return;
    } catch {
      // The store changed shape: a reload always shows the true state.
    }
  }
  window.location.reload();
}

const ROUTE_CHECK_MILLISECONDS = 500;

/** The game is a single-page app: it reaches /game without loading a page, so the userscript runs everywhere and hides off /game. */
function showOnlyOnGamePage(): void {
  const followRoute = () => document.documentElement.classList.toggle("cmo-off", !location.pathname.startsWith("/game"));
  followRoute();
  setInterval(followRoute, ROUTE_CHECK_MILLISECONDS);
}

/** How often the hotel is read again while placements wait for their repair. */
const REPAIR_CHECK_MILLISECONDS = 15_000;

/** Waits, then says whether the waiting is still wanted. */
function pauseFor(milliseconds: number, stillWanted: () => boolean): Promise<boolean> {
  return new Promise(resolve => setTimeout(() => resolve(stillWanted()), milliseconds));
}

const recorder = new RecordingHttp(browserHttp);
const game = new CroquemotelGateway(recorder.http);
const valued = (): HotelGateway => valuedAt(game, settings.valuation());
const searcher: PlanSearcher = workerSearcher({
  startWorker,
  answers: () => recorder.answers(),
  tokenRate: () => settings.tokenRate.value(),
  budget: () => settings.searchBudget(),
  fallback: async (hotel, options) => searchPlan(hotel, searchTimeWithin(settings.searchBudget()), options, () => performance.now()),
});
mountPanel(document, {
  proposePlan: (previousPlan, preview) => proposePlan(valued(), searcher, previousPlan, planSettings(), () => performance.now(), preview),
  applyPlan: plan => applyPlan(valued(), plan, searcher, planSettings(), () => performance.now()),
  placeAfterRepairs: (placements, stillWanted) => placeAfterRepairs(game, placements, () => pauseFor(REPAIR_CHECK_MILLISECONDS, stillWanted)),
  compareWithServer: () => compareWithServer(game),
  directory: game.directory,
  refreshGame,
  settings,
});
showOnlyOnGamePage();
