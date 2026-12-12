/** By id: an order that does not depend on the one the server happens to list things in. */
export function sortedById<Identified extends { id: string }>(identified: readonly Identified[]): Identified[] {
  return identified.toSorted((first, second) => (first.id < second.id ? -1 : first.id > second.id ? 1 : 0));
}
