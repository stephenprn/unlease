/**
 * How many of a long list's items to draw: a first screenful as it opens, then the rest a batch at
 * a time once that is on screen, so a list of hundreds opens at once instead of holding the screen
 * back while it draws them all. Once whole it stays whole: an item added later is drawn at once.
 * `first` is read as the list opens; keep it steady. A new `restart` (a search's words) paces the
 * list again from its first screenful, as a list just opened.
 */
import { useEffect, useState } from 'react';

/** The rest starts this long after the first draw, so the screen's first frame comes first. */
const REST_AFTER_MS = 60;

export interface Paced {
  /** How many items to draw, from the first. */
  readonly count: number;
  /** Every item is drawn: what comes in from here on may move. */
  readonly whole: boolean;
}

export function usePaced(total: number, first: number, batch = 40, restart?: unknown): Paced {
  const [limit, setLimit] = useState(() => (total <= first ? Infinity : first));
  const [pacedFor, setPacedFor] = useState(restart);
  if (pacedFor !== restart) {
    setPacedFor(restart);
    setLimit(total <= first ? Infinity : first);
  }
  useEffect(() => {
    if (limit === Infinity) return;
    const timer = setTimeout(() => setLimit(n => (n + batch >= total ? Infinity : n + batch)), limit === first ? REST_AFTER_MS : 0);
    return () => clearTimeout(timer);
  }, [limit, total, first, batch]);
  return { count: Math.min(limit, total), whole: limit === Infinity };
}
