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

type ParcelDescription = { likes: Effect[]; dislikes: Effect[]; emits: Effect; roomNumber: number; gain: Money };

/** @spec parcel.best-suggestion */
export function parcelLabel(parcel: ParcelDescription): string {
  return `Colis idéal : ${parcelTraits(parcel)} → ${signed(parcel.gain)} sur le séjour 👀`;
}

/** @spec parcel.unlocks-waiting */
export function unlockingParcelLabel(parcel: ParcelDescription & { unlockedGuestNames: string[] }): string {
  return (
    `Pour la file : un colis ${parcelTraits(parcel)}, permettrait de placer ${listed(parcel.unlockedGuestNames)} avec un autre plan` +
    ` → ${signed(parcel.gain)} sur le séjour. Le plan ci-dessus n'en tient pas compte.`
  );
}

function parcelTraits(parcel: ParcelDescription): string {
  const tastes = [
    parcel.likes.length > 0 ? `aimant ${listed(parcel.likes.map(taste => TASTE_NAMES[taste]))}` : null,
    parcel.dislikes.length > 0 ? `détestant ${listed(parcel.dislikes.map(taste => TASTE_NAMES[taste]))}` : null,
  ].filter(Boolean);
  return `${tastes.join(", ")}, dégageant ${GIVEN_OFF[parcel.emits]}, en chambre ${parcel.roomNumber}`;
}

function listed(words: string[]): string {
  return words.length === 1 ? words[0]! : `${words.slice(0, -1).join(", ")} et ${words.at(-1)}`;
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
