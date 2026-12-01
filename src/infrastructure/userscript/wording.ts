import { Duration } from "../../core/domain/values/duration.ts";
import type { Effect } from "../../core/domain/values/effects.ts";
import type { Money } from "../../core/domain/values/money.ts";

const ONE_MILLISECOND = Duration.ofMilliseconds(1);
const ONE_SECOND = Duration.ofSeconds(1);

/** @spec panel.apply-label */
export function applyLabel(actionCount: number): string {
  return actionCount === 1 ? "Appliquer cette action" : `Appliquer ces ${actionCount} actions`;
}

/** @spec panel.search-time */
export function searchTimeLabel(searchTime: Duration): string {
  if (searchTime.isShorterThan(ONE_MILLISECOND)) return "calculé en moins d'1 ms";
  if (searchTime.isShorterThan(ONE_SECOND)) return `calculé en ${Math.round(searchTime.milliseconds)} ms`;
  return `calculé en ${searchTime.seconds.toFixed(1).replace(".", ",")} s`;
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

/** @spec panel.placement-gain */
export function placementLabel(placement: {
  guestName: string;
  isParcel: boolean;
  roomNumber: number;
  gain: Money;
  satisfaction: number;
}): string {
  const parcel = placement.isParcel ? " (colis, ne paie pas)" : "";
  return `Placer ${placement.guestName}${parcel} en chambre ${placement.roomNumber} → ${signed(placement.gain)} sur le séjour (satisfaction ${placement.satisfaction}/10)`;
}

/** @spec parcel.best-suggestion */
export function parcelLabel(parcel: { likes: Effect[]; dislikes: Effect[]; emits: Effect; roomNumber: number; gain: Money }): string {
  const tastes = [
    parcel.likes.length > 0 ? `aimant ${parcel.likes.map(taste => TASTE_NAMES[taste]).join(" et ")}` : null,
    parcel.dislikes.length > 0 ? `détestant ${parcel.dislikes.map(taste => TASTE_NAMES[taste]).join(" et ")}` : null,
  ].filter(Boolean);
  return `Colis idéal : ${tastes.join(", ")}, dégageant ${GIVEN_OFF[parcel.emits]}, en chambre ${parcel.roomNumber} → ${signed(parcel.gain)} sur le séjour 👀`;
}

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
  const amount = Number.isInteger(money.amount) ? String(money.amount) : money.amount.toFixed(1).replace(".", ",");
  return `${money.amount >= 0 ? "+" : ""}${amount} C€`;
}
