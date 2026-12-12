/** What went wrong, in words: anything can be thrown, not only errors. */
export function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}
