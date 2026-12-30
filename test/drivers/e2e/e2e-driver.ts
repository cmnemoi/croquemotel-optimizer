import type { Locator, Page } from "playwright-core";
import type { Equipment } from "../../../src/core/domain/equipment.ts";
import type { ResearchLevels } from "../../../src/core/domain/research.ts";
import { ADVICE_IN_PROGRESS_LABEL, EQUIPMENT_NAMES, ITEM_NAMES, USABLE_ITEM_NAMES } from "../../../src/infrastructure/userscript/wording.ts";
import type { Item, UsableItem } from "../../../src/core/domain/item.ts";
import type { Effect } from "../../../src/core/domain/values/effects.ts";
import type {
  ApplicationView,
  BedroomDeclaration,
  GapView,
  GuestDeclaration,
  HotelDriver,
  LabDeclaration,
  ParcelView,
  PlannedAction,
  PlanView,
  SearchSettingsView,
  ServiceMachineDeclaration,
  WaitingGuestDeclaration,
} from "../../dsl/hotel-driver.ts";
import { SandboxHotel } from "./sandbox-hotel.ts";
import type { Sandbox } from "./sandbox.ts";
import { freshPage, userscriptSource } from "./browser.ts";

const PANEL = "#cmo-panel";
/** The panel is still computing: no plan yet, or the advice still on its way. */
const STILL_COMPUTING = { test: (text: string) => text.includes("Calcul du meilleur plan") || text.includes(ADVICE_IN_PROGRESS_LABEL) };
const TOKEN_RATE = "#cmo-token-rate";
const SEARCH_BUDGET = "#cmo-search-budget";
const MOVE_CAP = "#cmo-move-cap";
const BUYS = "#cmo-buys";
const ROOM_SERVICE = "#cmo-room-service";
const SERVICE_STATUS = "#cmo-service-status";
const ROOM = /en chambre (\d+)/;
const PLACEMENT = /^Placer (.+?) en chambre \d+ \(satisfaction (\d+)\/10\)$/;
const INSTALLATION = /^Poser (.+) en chambre \d+ \((.+) : satisfaction (\d+)\/10\)$/;
const MOVE = /^Déménager (.+) de la chambre \d+ en chambre \d+ \(satisfaction (\d+)\/10\)$/;
const USE = /^(Offrir|Utiliser) (.+) en chambre \d+(?: \((.+) : satisfaction (\d+)\/10\))?$/;
const REPAIR = /^Réparer la chambre (\d+) \(\d+ points?, \d+ C€\)$/;
const AFTER_REPAIR = /^(.+) après la réparation, vers \d+ h \d{2} : relance alors$/;
const SACRIFICE = /^Sacrifier (.+) à l'Institut du bonheur \(salle (\d+)\) : −(\d+) C€(?: en moyenne)? pour les autres clients$/;
const ATTENTION = /^Petites attentions pour .+, chambre (\d+) \(\+\d+ C€ en moyenne\)$/;
const USABLE_NAMED = Object.fromEntries(Object.entries(USABLE_ITEM_NAMES).map(([item, name]) => [name, item])) as Record<string, UsableItem>;
const EQUIPMENT_NAMED = Object.fromEntries(Object.entries(EQUIPMENT_NAMES).map(([equipment, name]) => [name, equipment])) as Record<string, Equipment>;
const BUY = /^Acheter (.+) au Supermarché \(\d+ jetons?\) 🛒$/;
const PARCEL = /Colis idéal : (.+), dégageant (.+), en chambre (\d+) → ([+-]?[\d,]+) C€ sur le séjour(?: en plaçant aussi (.+), avec un autre plan)?/;
const TASTES: Record<string, Effect> = {
  "le voisinage": "neighborhood",
  "l'humidité": "humidity",
  "la chaleur": "heat",
  "le bruit": "noise",
  "les odeurs": "smells",
  "la nourriture": "food",
};
const GIVEN_OFF: Record<string, Effect> = {
  "de l'humidité": "humidity",
  "de la chaleur": "heat",
  "du bruit": "noise",
  "des odeurs": "smells",
  "de la nourriture": "food",
};

/**
 * The e2e driver plays the scenarios like a player: the built userscript runs
 * in the game, in the installed Chrome, against a real server of the remake;
 * plans are read on the panel and applied with its button.
 *
 * @spec panel.open
 * @spec panel.content
 * @spec apply.confirm
 */
export class E2eDriver implements HotelDriver {
  readonly #server: SandboxHotel;
  readonly #sandbox: Sandbox;
  readonly #announced = new Map<string, number>();
  #page: Page | null = null;

  constructor(sandbox: Sandbox) {
    this.#sandbox = sandbox;
    this.#server = new SandboxHotel(sandbox);
  }

  declareTime(time: { day: number; hour: number }): void {
    this.#server.declareTime(time);
  }

  declareHotelLevel(level: number): void {
    this.#server.declareHotelLevel(level);
  }

  declareResearch(research: ResearchLevels): void {
    this.#server.declareResearch(research);
  }

  declareBedroom(alias: string, bedroom: BedroomDeclaration): void {
    this.#server.declareBedroom(alias, bedroom);
  }

  declareIdleStaff(count: number): void {
    this.#server.declareIdleStaff(count);
  }

  declareLab(alias: string, lab: LabDeclaration): void {
    this.#server.declareLab(alias, lab);
  }

  declareServiceMachine(machine: ServiceMachineDeclaration): void {
    this.#server.declareServiceMachine(machine);
  }

  declareTokens(count: number): void {
    this.#server.declareTokens(count);
  }

  declareMoney(amount: number): void {
    this.#server.declareMoney(amount);
  }

  tokensLeft(): Promise<number> {
    return this.#server.tokensLeft();
  }

  isInHotel(guestAlias: string): Promise<boolean> {
    return this.#server.isInHotel(guestAlias);
  }

  attendedRooms(): Promise<string[]> {
    return this.#server.attendedRooms();
  }

  repairedRooms(): Promise<string[]> {
    return this.#server.repairedRooms();
  }

  declareStock(item: Item, count: number): void {
    this.#server.declareStock(item, count);
  }

  declareLodgedGuest(alias: string, guest: GuestDeclaration): void {
    this.#server.declareLodgedGuest(alias, guest);
  }

  declareWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void {
    this.#server.declareWaitingGuest(alias, guest);
  }

  refuseToPlace(): void {
    this.#server.refuseToPlace();
  }

  welcomeWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void {
    this.#server.welcomeWaitingGuest(alias, guest);
  }

  makeServerAnnounce(guestAlias: string, satisfaction: number): void {
    this.#announced.set(guestAlias, satisfaction);
  }

  satisfactionOf(guestAlias: string): Promise<number> {
    return this.#server.satisfactionOf(guestAlias);
  }

  nightGainOf(guestAlias: string): Promise<number> {
    return this.#server.nightGainOf(guestAlias);
  }

  roomOf(guestAlias: string): Promise<string | null> {
    return this.#server.roomOf(guestAlias);
  }

  /** @spec apply.refresh */
  async roomShownByGameOf(guestAlias: string): Promise<string | null> {
    const shown = await this.#opened().evaluate(name => {
      const hotel = (window as any).$nuxt.$store.getters["game/hotel"];
      for (const floor of hotel.floors) {
        for (const room of floor.rooms) if (room.guest?.name === name) return { floor: floor.level, position: room.position };
      }
      return null;
    }, guestAlias);
    return shown ? this.#server.bedroomAliasAt(shown.floor, shown.position) : null;
  }

  async proposePlan(): Promise<PlanView> {
    await this.#server.writeHotel();
    const page = this.#page ?? await this.#openGame();
    if (await page.locator(PANEL).isVisible()) await page.click("#cmo-toggle");
    await page.click("#cmo-toggle");
    await this.#waitForPanel(text => !STILL_COMPUTING.test(text));
    return this.#readPlan();
  }

  /** @spec panel.token-rate */
  async setTokenRate(rate: number): Promise<void> {
    await this.#setSetting(TOKEN_RATE, rate);
  }

  async setSearchBudget(seconds: number): Promise<void> {
    await this.#setSetting(SEARCH_BUDGET, seconds);
  }

  async setMoveCap(moves: number): Promise<void> {
    await this.#setSetting(MOVE_CAP, moves);
  }

  async setBuys(buys: boolean): Promise<void> {
    await this.#changeSetting(BUYS, field => field.setChecked(buys));
  }

  async allowRoomService(): Promise<string> {
    await this.#changeSetting(ROOM_SERVICE, field => field.setChecked(true));
    const status = this.#opened().locator(SERVICE_STATUS).filter({ hasText: "Prochaine vérification" });
    return status.innerText({ timeout: 15_000 });
  }

  async runningWorkers(): Promise<number> {
    return this.#opened().workers().length;
  }

  async shownSearchSettings(): Promise<SearchSettingsView> {
    const page = this.#opened();
    if (!(await page.locator(PANEL).isVisible())) await page.click("#cmo-toggle");
    return { budgetSeconds: Number(await page.locator(SEARCH_BUDGET).inputValue()), moveCap: Number(await page.locator(MOVE_CAP).inputValue()) };
  }

  async #setSetting(selector: string, value: number): Promise<void> {
    await this.#changeSetting(selector, async field => {
      await field.fill(String(value));
      await field.dispatchEvent("change");
    });
  }

  /** Changes a setting in the panel, as the player would, and waits for the plan it changes. */
  async #changeSetting(selector: string, change: (field: Locator) => Promise<void>): Promise<void> {
    await this.#server.writeHotel();
    const page = this.#page ?? await this.#openGame();
    if (!(await page.locator(PANEL).isVisible())) await page.click("#cmo-toggle");
    // Opening the panel starts a plan, which redraws the settings when done: type once it is drawn.
    await this.#waitForPanel(text => !STILL_COMPUTING.test(text));
    await change(page.locator(selector));
    await this.#waitForPanel(text => !STILL_COMPUTING.test(text));
  }

  async revisitGame(): Promise<void> {
    const page = this.#opened();
    await page.reload();
    await page.waitForFunction(() => (window as any).$nuxt?.$store?.getters?.["game/hotel"]?.floors);
    await page.addScriptTag({ content: userscriptSource() });
  }

  async shownTokenRate(): Promise<number> {
    const page = this.#opened();
    if (!(await page.locator(PANEL).isVisible())) await page.click("#cmo-toggle");
    return Number(await page.locator(TOKEN_RATE).inputValue());
  }

  async applyLastPlan(): Promise<ApplicationView> {
    await this.#opened().click(`${PANEL} button`);
    return this.#readApplication();
  }

  /** @spec apply.single-run */
  async applyLastPlanWithDoubleClick(): Promise<ApplicationView> {
    await this.#opened().dblclick(`${PANEL} button`);
    return this.#readApplication();
  }

  async #readApplication(): Promise<ApplicationView> {
    await this.#server.writeHotel();
    const text = await this.#waitForPanel(
      panel => panel.includes("Plan appliqué") || panel.includes("Le jeu a refusé") || panel.includes("L'hôtel a changé"),
    );
    if (text.includes("Plan appliqué")) {
      await this.#opened().waitForFunction(() => !(window as any).$nuxt?.$store?.state?.game?._loading);
      return { kind: "applied" };
    }
    if (text.includes("L'hôtel a changé")) return { kind: "outdated", newPlan: await this.#readPlan() };
    throw new Error(`The panel shows a refusal, which this driver cannot read yet: ${text}`);
  }

  async #openGame(): Promise<Page> {
    const page = await freshPage();
    this.#page = page;
    await page.route("**/api/hotel", async route => {
      try {
        const response = await route.fetch();
        const hotel = await response.json();
        for (const floor of hotel.floors ?? []) {
          for (const room of floor.rooms ?? []) {
            const announced = room.guest ? this.#announced.get(room.guest.name) : undefined;
            if (announced !== undefined) room.satisfaction = announced;
          }
        }
        await route.fulfill({ response, json: hotel });
      } catch (failure) {
        // The game may read its hotel once more as the scenario ends: the page is gone, nobody waits for the answer.
        if (!page.isClosed()) throw failure;
      }
    });
    await page.goto(`${this.#sandbox.url}/game`);
    await page.waitForFunction(() => (window as any).$nuxt?.$store?.getters?.["game/hotel"]?.floors);
    await page.addScriptTag({ content: userscriptSource() });
    return page;
  }

  async #waitForPanel(isReady: (text: string) => boolean): Promise<string> {
    const page = this.#opened();
    const deadline = Date.now() + 15_000;
    for (;;) {
      const text = (await page.locator(PANEL).innerText()).trim();
      if (isReady(text)) return text;
      if (Date.now() > deadline) throw new Error(`The panel never got ready; it shows: ${text}`);
      await page.waitForTimeout(100);
    }
  }

  async #readPlan(): Promise<PlanView> {
    const page = this.#opened();
    const text = await page.locator(PANEL).innerText();
    if (text.includes("Impossible de lire")) throw new Error(text);
    const values = /Recettes restantes estimées : (-?[\d.]+) C€ → (-?[\d.]+) C€/.exec(text);
    if (!values) throw new Error(`The panel shows no value: ${text}`);
    const steps = await page.locator(`${PANEL} ol li`).allInnerTexts();
    const gapLines = await page.locator(`${PANEL} ul li`).allInnerTexts();
    const predictedSatisfactions = new Map<string, number>();
    const actions = steps.map(step => this.#plannedAction(step, predictedSatisfactions));
    return {
      actions,
      optimality: optimalityFrom(text),
      valueBefore: Number(values[1]),
      valueAfter: Number(values[2]),
      departureCosts: Number(/Coûts de départ prévus : (\d+) C€/.exec(text)?.[1] ?? 0),
      gaps: gapLines.map(gapFrom),
      searchTimeShown: /calculé en (moins d'1 ms|\d+ ms|\d+,\d s)/.test(text),
      cacheHitShown: text.includes("retrouvé dans le cache ⚡"),
      applyButton: (await page.locator(`${PANEL} button`).allInnerTexts())[0] ?? null,
      predictedSatisfactions,
      bestParcel: this.#parcelFrom(text),
      parcelsWaiting: Number(/(\d+) colis en attente/.exec(text)?.[1] ?? 0),
    };
  }

  /** @spec parcel.best-suggestion @spec parcel.no-suggestion @spec parcel.unlocks-waiting */
  #parcelFrom(text: string): ParcelView | null {
    if (text.includes("Aucun colis personnalisé") || text.includes("n'en accepte pas d'autre")) return null;
    const parcel = PARCEL.exec(text);
    if (!parcel && text.includes("Le temps a manqué pour essayer tous les colis")) return null;
    if (!parcel) throw new Error(`The panel suggests no parcel and does not say so: ${text}`);
    return {
      room: this.#server.bedroomAliasNumbered(Number(parcel[3])),
      emits: GIVEN_OFF[parcel[2]!]!,
      ...tastesFrom(parcel[1]!),
      unlocks: parcel[5]?.split(/, | et /) ?? [],
      gain: amountOf(parcel[4]!),
    };
  }

  #plannedAction(step: string, predictedSatisfactions: Map<string, number>): PlannedAction {
    const buy = BUY.exec(step);
    if (buy) {
      const item = (Object.keys(ITEM_NAMES) as Item[]).find(key => ITEM_NAMES[key] === buy[1]);
      if (!item) throw new Error(`Unknown item bought: ${buy[1]}`);
      return { kind: "buy", item };
    }
    const sacrifice = SACRIFICE.exec(step);
    if (sacrifice) return { kind: "sacrifice", guest: sacrifice[1]!, lab: this.#server.labAliasNumbered(Number(sacrifice[2])), cost: Number(sacrifice[3]) };
    const attention = ATTENTION.exec(step);
    if (attention) return { kind: "attend", room: this.#server.bedroomAliasNumbered(Number(attention[1])) };
    const repair = REPAIR.exec(step);
    if (repair) return { kind: "repair", room: this.#server.bedroomAliasNumbered(Number(repair[1])) };
    const deferred = AFTER_REPAIR.exec(step);
    if (deferred) return { ...this.#plannedAction(deferred[1]!, predictedSatisfactions), afterRepair: true } as PlannedAction;
    const number = ROOM.exec(step);
    if (!number) throw new Error(`Unreadable step: ${step}`);
    const room = this.#server.bedroomAliasNumbered(Number(number[1]));
    if (step.startsWith("Ramasser")) return { kind: "collect", room };
    const installation = INSTALLATION.exec(step);
    if (installation) {
      predictedSatisfactions.set(installation[2]!, Number(installation[3]));
      return { kind: "equip", equipment: EQUIPMENT_NAMED[installation[1]!]!, room };
    }
    const move = MOVE.exec(step);
    if (move) {
      predictedSatisfactions.set(move[1]!, Number(move[2]));
      return { kind: "move", guest: move[1]!, room };
    }
    const use = USE.exec(step);
    if (use) {
      if (use[3]) predictedSatisfactions.set(use[3], Number(use[4]));
      return { kind: "use", item: USABLE_NAMED[use[2]!]!, room };
    }
    const placement = PLACEMENT.exec(step);
    if (!placement) throw new Error(`Unreadable step: ${step}`);
    predictedSatisfactions.set(placement[1]!, Number(placement[2]));
    return { kind: "assign", guest: placement[1]!, room };
  }

  #opened(): Page {
    if (!this.#page) throw new Error("Open the panel first");
    return this.#page;
  }
}

function optimalityFrom(panel: string): PlanView["optimality"] {
  if (panel.includes("Meilleur plan trouvé, sans garantie")) return "best-found";
  if (panel.includes("Plan optimal")) return "proven";
  throw new Error(`The panel shows no search status: ${panel}`);
}

function amountOf(shown: string): number {
  return Number(shown.replace(",", "."));
}

/** @spec oracle.show-gaps */
function gapFrom(line: string): GapView {
  const gap = /^(.+) — (satisfaction|gain) : serveur (-?[\d.]+), calculé (-?[\d.]+)$/.exec(line);
  if (!gap) throw new Error(`Unreadable gap: ${line}`);
  return { guest: gap[1]!, figure: gap[2] as GapView["figure"], server: Number(gap[3]), computed: Number(gap[4]) };
}

function tastesFrom(description: string): { likes: Effect[]; dislikes: Effect[] } {
  const tastesOf = (verb: string) =>
    description
      .split(", ")
      .filter(part => part.startsWith(verb))
      .flatMap(part => part.slice(verb.length).split(" et "))
      .map(name => TASTES[name]!);
  return { likes: tastesOf("aimant "), dislikes: tastesOf("détestant ") };
}

