import type { ServiceNews } from "./service-watch.ts";
import type { Equipment } from "../../core/domain/equipment.ts";
import { supermarketPrice, type Item, type UsableItem } from "../../core/domain/item.ts";
import { Duration } from "../../core/domain/values/duration.ts";
import type { Effect } from "../../core/domain/values/effects.ts";
import type { Optimality } from "../../core/domain/search.ts";
import type { Money } from "../../core/domain/values/money.ts";

const ONE_MILLISECOND = Duration.ofMilliseconds(1);
const ONE_SECOND = Duration.ofSeconds(1);

/** @spec panel.apply-label */
export function applyLabel(actionCount: number): string {
  return actionCount === 1 ? "Appliquer cette action" : `Appliquer ces ${actionCount} actions`;
}

const SEARCH_STATUS: Readonly<Record<Optimality, string>> = {
  proven: "Plan optimal",
  "best-found": "Meilleur plan trouvé, sans garantie qu'il soit optimal",
};

/** @spec panel.search-status */
export function searchStatusLabel(optimality: Optimality): string {
  return SEARCH_STATUS[optimality];
}

/** @spec panel.revenue */
export function revenueLabel(before: Money, after: Money): string {
  return `Recettes restantes estimées : ${Math.round(before.amount)} C€ → ${Math.round(after.amount)} C€`;
}

/** @spec panel.departure-costs */
export function departureCostsLabel(costs: Money): string {
  return `Coûts de départ prévus : ${Math.round(costs.amount)} C€`;
}

/** @spec panel.search-time */
export function searchTimeLabel(searchTime: Duration): string {
  if (searchTime.isShorterThan(ONE_MILLISECOND)) return "calculé en moins d'1 ms";
  if (searchTime.isShorterThan(ONE_SECOND)) return `calculé en ${Math.round(searchTime.milliseconds)} ms`;
  return `calculé en ${withOneDecimal(searchTime.seconds)} s`;
}

const TASTE_NAMES: Readonly<Record<Effect, string>> = {
  neighborhood: "le voisinage",
  humidity: "l'humidité",
  heat: "la chaleur",
  noise: "le bruit",
  smells: "les odeurs",
  food: "la nourriture",
};

const GIVEN_OFF: Readonly<Record<Effect, string>> = {
  neighborhood: "du voisinage",
  humidity: "de l'humidité",
  heat: "de la chaleur",
  noise: "du bruit",
  smells: "des odeurs",
  food: "de la nourriture",
};

/** @spec panel.placement-label */
export function placementLabel(placement: {
  guestName: string;
  roomNumber: number;
  satisfaction: number;
}): string {
  return `Placer ${placement.guestName} en chambre ${placement.roomNumber} (satisfaction ${placement.satisfaction}/10)`;
}

/** @spec panel.move-label */
export function moveLabel(move: { guestName: string; fromRoomNumber: number; roomNumber: number; satisfaction: number }): string {
  return `Déménager ${move.guestName} de la chambre ${move.fromRoomNumber} en chambre ${move.roomNumber} (satisfaction ${move.satisfaction}/10)`;
}

/** @spec panel.attend-label */
export function attendLabel(attention: { guestName: string; roomNumber: number; averageGain: number }): string {
  return `Petites attentions pour ${attention.guestName}, chambre ${attention.roomNumber} (+${Math.round(attention.averageGain)} C€ en moyenne)`;
}

/**
 * A sacrifice, and what it costs the stay of the others: on average when
 * Cellule capitonnée spares some of them.
 *
 * @spec lab.witnesses
 */
export function sacrificeLabel(sacrifice: { guestName: string; roomNumber: number; cost: number; someSpared: boolean }): string {
  const cost = `−${Math.round(sacrifice.cost)} C€${sacrifice.someSpared ? " en moyenne" : ""}`;
  return `Sacrifier ${sacrifice.guestName} à l'Institut du bonheur (salle ${sacrifice.roomNumber}) : ${cost} pour les autres clients`;
}

/** @spec panel.repair-label */
export function repairLabel(repair: { roomNumber: number; points: number; cost: number }): string {
  const points = repair.points === 1 ? "1 point" : `${repair.points} points`;
  return `Réparer la chambre ${repair.roomNumber} (${points}, ${Math.round(repair.cost)} C€)`;
}

/**
 * A placement that waits for the end of a repair, and when to ask again:
 * the minute is rounded up, so that the repair is over by then.
 *
 * @spec panel.repair-label
 */
export function deferredPlacementLabel(placement: { guestName: string; roomNumber: number; satisfaction: number; repairEndHour: number }): string {
  return `${placementLabel(placement)} après la réparation, vers ${clockAtOrAfter(placement.repairEndHour)} : relance alors`;
}

const HOURS_PER_DAY = 24;
const MINUTES_PER_HOUR = 60;
/** Game hours are computed: without it, 14 h 30 could round up to 14 h 31. */
const ROUNDING_TOLERANCE = 1e-9;

function clockAtOrAfter(gameHour: number): string {
  const hourOfDay = ((gameHour % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;
  const minutes = Math.ceil(hourOfDay * MINUTES_PER_HOUR - ROUNDING_TOLERANCE);
  return `${Math.floor(minutes / MINUTES_PER_HOUR) % HOURS_PER_DAY} h ${String(minutes % MINUTES_PER_HOUR).padStart(2, "0")}`;
}

/** The names the game shows: `ITEM_NAMES` of the remake. */
export const EQUIPMENT_NAMES: Readonly<Record<Equipment, string>> = {
  radiator: "Radiateur surpuissant",
  humidifier: "Climatiseur déréglé",
  hifi: "Chaîne HIFI",
  dj: "Rockeur sur le retour",
  mummy: "Momie dans le placard",
  buffet: "Buffet à volonté",
  oldBuffet: "Buffet d'il y a un an",
  friend: "Nounours en p'luche",
  isolation: "Caisson d'isolation",
  mattress: "Matelalala",
  fireworks: "Feux d'artifice",
  diamondBed: "Lit de diamants",
  cupboard: "Armoire labyrinthique",
};

/** @spec panel.token-rate */
export const TOKEN_RATE_LABEL = "Valeur d'un jeton :";

/** @spec panel.settings */
export const SEARCH_BUDGET_LABEL = "Temps de calcul :";

/** @spec panel.settings */
export const MOVE_CAP_LABEL = "Déménagements au plus :";

/** @spec panel.buys */
export const BUYS_LABEL = "Acheter au Supermarché";

/** @spec service.opt-in */
export const ROOM_SERVICE_LABEL = "Répondre aux demandes de service tout seul, tant que le jeu est ouvert";

/**
 * What the automatic room service last did; null when it is off.
 *
 * @spec service.status
 * @spec service.no-machine
 */
export function serviceNewsLabel(news: ServiceNews): string | null {
  if (news.kind === "off") return null;
  const next = `Prochaine vérification vers ${timeOfDay(news.nextAt)}.`;
  const heading = `Service en chambre, à ${timeOfDay(news.at)} :`;
  if (news.kind === "failed") return `${heading} jeu injoignable (« ${news.reason} »). ${next}`;
  const { served, withoutMachine, refusals } = news.round;
  return [
    `${heading} ${counted(served, "demande servie", "demandes servies")}.`,
    ...(withoutMachine > 0 ? [`${counted(withoutMachine, "demande", "demandes")} sans machine pour y répondre.`] : []),
    ...refusals.map(reason => `Le jeu a refusé : « ${reason} ».`),
    next,
  ].join(" ");
}

function counted(count: number, one: string, many: string): string {
  return `${count} ${count > 1 ? many : one}`;
}

/** On the player's own clock. */
function timeOfDay(instant: number): string {
  const date = new Date(instant);
  return `${date.getHours()} h ${String(date.getMinutes()).padStart(2, "0")}`;
}

/** The names the game gives the items used at once. */
export const USABLE_ITEM_NAMES: Readonly<Record<UsableItem, string>> = {
  present: "Cadeau de bienvenue",
  bigPresent: "Super pack de bienvenue",
  repairKit: "Vitaclou",
};

/** @spec panel.use-label */
export function useLabel(use: { item: UsableItem; roomNumber: number; guest: { name: string; satisfaction: number } | null }): string {
  const verb = use.item === "repairKit" ? "Utiliser" : "Offrir";
  const guest = use.guest ? ` (${use.guest.name} : satisfaction ${use.guest.satisfaction}/10)` : "";
  return `${verb} ${USABLE_ITEM_NAMES[use.item]} en chambre ${use.roomNumber}${guest}`;
}

/** @spec panel.equip-label */
export function equipLabel(installation: { equipment: Equipment; roomNumber: number; guestName: string; satisfaction: number }): string {
  return `Poser ${EQUIPMENT_NAMES[installation.equipment]} en chambre ${installation.roomNumber} (${installation.guestName} : satisfaction ${installation.satisfaction}/10)`;
}

/** @spec parcel.best-suggestion @spec parcel.unlocks-waiting */
export function parcelLabel(parcel: {
  likes: Effect[];
  dislikes: Effect[];
  emits: Effect;
  roomNumber: number;
  unlockedGuestNames: string[];
  gain: Money;
}): string {
  const tastes = [
    parcel.likes.length > 0 ? `aimant ${listed(parcel.likes.map(taste => TASTE_NAMES[taste]))}` : null,
    parcel.dislikes.length > 0 ? `détestant ${listed(parcel.dislikes.map(taste => TASTE_NAMES[taste]))}` : null,
  ].filter(Boolean);
  const unlocked = parcel.unlockedGuestNames.length > 0 ? ` en plaçant aussi ${listed(parcel.unlockedGuestNames)}, avec un autre plan` : "";
  return `Colis idéal : ${tastes.join(", ")}, dégageant ${GIVEN_OFF[parcel.emits]}, en chambre ${parcel.roomNumber} → ${signed(parcel.gain)} sur le séjour${unlocked} 👀`;
}

function listed(words: string[]): string {
  return words.length === 1 ? words[0]! : `${words.slice(0, -1).join(", ")} et ${words.at(-1)}`;
}

/** Shown in place of the parcel and the purchase while they are worked out, and the plan checked. */
export const ADVICE_IN_PROGRESS_LABEL = "Calcul du colis, de l'achat et vérification en cours…";

/** Every item by the name the game gives it. */
export const ITEM_NAMES: Readonly<Record<Item, string>> = { ...EQUIPMENT_NAMES, ...USABLE_ITEM_NAMES };

/** @spec purchase.in-plan */
export function buyLabel(item: Item): string {
  const price = supermarketPrice(item).count;
  return `Acheter ${ITEM_NAMES[item]} au Supermarché (${price === 1 ? "1 jeton" : `${price} jetons`}) 🛒`;
}



/** @spec parcel.out-of-time */
export const PARCEL_OUT_OF_TIME_LABEL = "Le temps a manqué pour essayer tous les colis.";

/** @spec parcel.no-suggestion */
export const NO_PARCEL_LABEL = "Aucun colis personnalisé ne rapporterait plus sur le séjour.";

/** @spec parcel.reception-ceiling */
export function parcelCeilingLabel(waiting: number): string {
  return `Déjà ${waiting} colis en attente : le jeu n'en accepte pas d'autre.`;
}

/** @spec parcel.waiting-count */
export function parcelsWaitingLabel(waiting: number): string {
  return waiting === 1 ? "Tu as déjà 1 colis en attente." : `Tu as déjà ${waiting} colis en attente.`;
}

function signed(money: Money): string {
  const amount = Number.isInteger(money.amount) ? String(money.amount) : withOneDecimal(money.amount);
  return `${money.amount >= 0 ? "+" : ""}${amount} C€`;
}

/** The French way: a comma before the decimal. */
function withOneDecimal(number: number): string {
  return number.toFixed(1).replace(".", ",");
}
