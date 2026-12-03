import { applyPlan } from "../../core/application/apply-plan.ts";
import { compareWithServer } from "../../core/application/compare-with-server.ts";
import { proposePlan } from "../../core/application/propose-plan.ts";
import { Duration } from "../../core/domain/values/duration.ts";
import { CroquemotelGateway } from "../croquemotel/croquemotel-gateway.ts";
import { browserHttp } from "./browser-http.ts";
import { mountPanel } from "./panel.ts";
import { SearchBudget } from "./search-budget.ts";

/** Search budget until the Web Worker and the settings arrive. */
const SEARCH_BUDGET = Duration.ofSeconds(2);

type NuxtWindow = Window & { $nuxt?: { $store?: { dispatch(action: string): Promise<unknown> } } };

function withinBudget(): SearchBudget {
  return new SearchBudget(SEARCH_BUDGET);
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

/** The game is a single-page app: it reaches /game without loading a page, so the userscript runs everywhere and hides off /game. */
function showOnlyOnGamePage(): void {
  const followRoute = () => document.documentElement.classList.toggle("cmo-off", !location.pathname.startsWith("/game"));
  followRoute();
  setInterval(followRoute, 500);
}

const gateway = new CroquemotelGateway(browserHttp);
mountPanel(document, {
  proposePlan: previousPlan => proposePlan(gateway, withinBudget(), previousPlan),
  applyPlan: plan => applyPlan(gateway, plan, withinBudget()),
  compareWithServer: () => compareWithServer(gateway),
  guestName: guestId => gateway.guestName(guestId),
  roomNumber: bedroomId => gateway.roomNumber(bedroomId),
  refreshGame,
});
showOnlyOnGamePage();
