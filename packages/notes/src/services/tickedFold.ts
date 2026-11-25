/**
 * The checklists whose ticked items are folded away on this device, a preference never synced:
 * another device keeps its own. The group shows by default, so only the folded lists are kept, the
 * most recently folded last, and the oldest are forgotten past `FOLDED_KEPT`.
 */

/** Enough for every list a person keeps folded; the oldest fold past it opens again. */
export const FOLDED_KEPT = 500;

/** The stored list, whatever was stored: ids only, each once. */
export function readFolded(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw.filter((id): id is string => typeof id === 'string' && id !== '');
  return [...new Set(ids)].slice(-FOLDED_KEPT);
}

/** The list with one checklist folded or opened again. */
export function withFolded(folded: readonly string[], noteId: string, fold: boolean): readonly string[] {
  const others = folded.filter(id => id !== noteId);
  return fold ? [...others, noteId].slice(-FOLDED_KEPT) : others;
}
