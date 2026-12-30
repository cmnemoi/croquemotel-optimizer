import { applyPlan } from "../../core/application/apply-plan.ts";
import { compareWithServer } from "../../core/application/compare-with-server.ts";
import type { HotelGateway } from "../../core/application/hotel-gateway.ts";
import { proposePlan, type PlanSettings } from "../../core/application/propose-plan.ts";
import { searchPlan, type PlanSearcher } from "../../core/application/search-plan.ts";
import { serveGuests, type ServiceRound } from "../../core/application/serve-guests.ts";
import { valuedAt } from "../../core/application/valued-gateway.ts";
import { CroquemotelGateway } from "../croquemotel/croquemotel-gateway.ts";
import { CroquemotelServiceGateway } from "../croquemotel/croquemotel-service-gateway.ts";
import { browserHttp } from "./browser-http.ts";
import { mountPanel } from "./panel.ts";
import { RecordingHttp } from "./recording-http.ts";
import { searchTimeWithin } from "./search-budget.ts";
import { ServiceWatch } from "./service-watch.ts";
import { Settings } from "./settings.ts";
import { workerSearcher, type SearchWorker } from "./worker-searcher.ts";

/** The search worker's bundle, inlined by the build. */
declare const SEARCH_WORKER_SOURCE: string;

type NuxtWindow = Window & { $nuxt?: { $store?: { dispatch(action: string): Promise<unknown> } } };

/** Read again at each use: the player may change them between two plans. */
const settings = new Settings(localStorage);

function planSettings(): PlanSettings {
  return { moveCap: settings.moveCap.value(), budget: settings.searchBudget(), tokenRate: settings.tokenRate.value(), buys: settings.buys.value() };
}

function startWorker(): SearchWorker {
  const url = URL.createObjectURL(new Blob([SEARCH_WORKER_SOURCE], { type: "text/javascript" }));
  return new Worker(url) as unknown as SearchWorker;
}

/** Asks the game to reload its hotel; false if the game's store cannot be reached. */
async function reloadGameHotel(): Promise<boolean> {
  const store = (window as NuxtWindow).$nuxt?.$store;
  if (!store) return false;
  try {
    await store.dispatch("game/fetchAll");
    return true;
  } catch {
    return false;
  }
}

/** When the store changed shape, a reload of the page always shows the true state. */
async function refreshGame(): Promise<void> {
  if (!(await reloadGameHotel())) window.location.reload();
}

/** Never reloads the page: the player asked for nothing just now, and may be in the middle of something. */
async function serveAndShow(): Promise<ServiceRound> {
  const round = await serveGuests(rooms);
  if (round.served > 0) await reloadGameHotel();
  return round;
}

const ROUTE_CHECK_MILLISECONDS = 500;
const SERVICE_TICK_MILLISECONDS = 60_000;

/** The game is a single-page app: it reaches /game without loading a page, so the userscript runs everywhere and hides off /game. */
function showOnlyOnGamePage(): void {
  const followRoute = () => document.documentElement.classList.toggle("cmo-off", !location.pathname.startsWith("/game"));
  followRoute();
  setInterval(followRoute, ROUTE_CHECK_MILLISECONDS);
}

const recorder = new RecordingHttp(browserHttp);
const game = new CroquemotelGateway(recorder.http);
/** Apart from the recorder: the search worker must read the hotel the plan was computed on. */
const rooms = new CroquemotelServiceGateway(browserHttp);
const valued = (): HotelGateway => valuedAt(game, settings.valuation());
const searcher: PlanSearcher = workerSearcher({
  startWorker,
  answers: () => recorder.answers(),
  tokenRate: () => settings.tokenRate.value(),
  budget: () => settings.searchBudget(),
  fallback: async (hotel, options) => searchPlan(hotel, searchTimeWithin(settings.searchBudget()), options, () => performance.now()),
});
const panel = mountPanel(document, {
  proposePlan: (previousPlan, preview) => proposePlan(valued(), searcher, previousPlan, planSettings(), () => performance.now(), preview),
  applyPlan: plan => applyPlan(valued(), plan, searcher, planSettings(), () => performance.now()),
  compareWithServer: () => compareWithServer(game),
  directory: game.directory,
  refreshGame,
  settings: {
    ...settings,
    roomService: {
      value: () => settings.roomService.value(),
      save: isOn => {
        settings.roomService.save(isOn);
        void serviceWatch.tick();
      },
    },
  },
});
const serviceWatch = new ServiceWatch({
  isOn: () => settings.roomService.value(),
  serve: serveAndShow,
  now: () => Date.now(),
  report: news => panel.showServiceNews(news),
});
void serviceWatch.tick();
setInterval(() => void serviceWatch.tick(), SERVICE_TICK_MILLISECONDS);
showOnlyOnGamePage();
