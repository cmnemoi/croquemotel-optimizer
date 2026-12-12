import { applyPlan } from "../../core/application/apply-plan.ts";
import { compareWithServer } from "../../core/application/compare-with-server.ts";
import type { HotelGateway } from "../../core/application/hotel-gateway.ts";
import { proposePlan, searchingWithin, type PlanSearcher } from "../../core/application/propose-plan.ts";
import { valuedAt } from "../../core/application/valued-gateway.ts";
import { CroquemotelGateway } from "../croquemotel/croquemotel-gateway.ts";
import { browserHttp } from "./browser-http.ts";
import { mountPanel } from "./panel.ts";
import { RecordingHttp } from "./recording-http.ts";
import { SearchBudget } from "./search-budget.ts";
import { SearchSettings } from "./search-settings.ts";
import { TokenRateSetting } from "./token-rate-setting.ts";
import { workerSearcher, type SearchWorker } from "./worker-searcher.ts";

/** The search worker's bundle, inlined by the build. */
declare const SEARCH_WORKER_SOURCE: string;

type NuxtWindow = Window & { $nuxt?: { $store?: { dispatch(action: string): Promise<unknown> } } };

const searchSettings = new SearchSettings(localStorage);

/** Read again at each search: the player may change the settings between two plans. */
function withinBudget(): SearchBudget {
  return new SearchBudget(searchSettings.budget());
}

function searchOptions() {
  return { moveCap: searchSettings.moveCap() };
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

const recorder = new RecordingHttp(browserHttp);
const game = new CroquemotelGateway(recorder.http);
const tokenRate = new TokenRateSetting(localStorage);
/** Read again at each use: the player may change the rate between two plans. */
const valued = (): HotelGateway => valuedAt(game, tokenRate.valuation());
const searcher: PlanSearcher = workerSearcher({
  startWorker,
  answers: () => recorder.answers(),
  tokenRate: () => tokenRate.rate(),
  budget: () => searchSettings.budget(),
  fallback: (hotel, options) => searchingWithin(withinBudget())(hotel, options),
});
mountPanel(document, {
  proposePlan: previousPlan => proposePlan(valued(), searcher, previousPlan, searchOptions()),
  applyPlan: plan => applyPlan(valued(), plan, searcher, searchOptions()),
  compareWithServer: () => compareWithServer(game),
  guestName: guestId => game.guestName(guestId),
  roomNumber: bedroomId => game.roomNumber(bedroomId),
  refreshGame,
  tokenRate: () => tokenRate.rate(),
  saveTokenRate: rate => tokenRate.save(rate),
  searchBudget: () => searchSettings.budgetSeconds(),
  saveSearchBudget: seconds => searchSettings.saveBudget(seconds),
  moveCap: () => searchSettings.moveCap(),
  saveMoveCap: moves => searchSettings.saveMoveCap(moves),
});
showOnlyOnGamePage();
