/**
 * A long page opens at once: its first blocks are drawn with it, the rest right after the first
 * paint, a batch between frames, so a page of a thousand blocks shows its top in a few
 * milliseconds and is whole a moment later. A block shown from elsewhere (a search's result, a
 * table of contents, a source Claude cited) has the page drawn whole first, as does a page come
 * back to with Back or Forward, whose scroll is put back where it was.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';

/** Top-level blocks drawn with the page: more than the tallest window shows. */
export const FIRST_DRAWN = 40;
/** Blocks added in each batch after them. */
const BATCH_DRAWN = 120;
/** A page drawn this soon after Back or Forward is drawn whole, for its scroll to be put back. */
const CAME_BACK_MS = 500;

let poppedAt = Number.NEGATIVE_INFINITY;
if (typeof window !== 'undefined') {
  // In the capture phase: before the router's own listener draws the page.
  window.addEventListener(
    'popstate',
    () => {
      poppedAt = performance.now();
    },
    { capture: true },
  );
}

/** The page asked to be drawn whole. */
let whole: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Draws a page's blocks whole now, the batches not waited for (a block of it is about to be shown). */
export function drawWhole(page: string): void {
  if (whole === page) return;
  whole = page;
  for (const listener of listeners) listener();
}

/**
 * How many of a page's `total` top-level blocks to draw now: the first ones, then a batch more
 * after each paint, until all are (`Infinity` then, so a block added later is drawn at once).
 * The caller is keyed by the page, so another page starts over.
 */
export function useDrawnBlocks(page: string, total: number): number {
  const [count, setCount] = useState(() => (total <= FIRST_DRAWN || performance.now() - poppedAt < CAME_BACK_MS ? Number.POSITIVE_INFINITY : FIRST_DRAWN));
  const wanted = useSyncExternalStore(subscribe, () => whole === page);
  const drawn = wanted ? Number.POSITIVE_INFINITY : count;
  // Asked once: the page opened again later starts with its first blocks again.
  useEffect(
    () => () => {
      if (whole === page) whole = null;
    },
    [page],
  );
  useEffect(() => {
    if (drawn === Number.POSITIVE_INFINITY) return;
    // After the paint: the frame shows what is drawn, then the next batch is made.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => setCount(before => (before + BATCH_DRAWN >= total ? Number.POSITIVE_INFINITY : before + BATCH_DRAWN)));
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [drawn, total]);
  return drawn;
}
