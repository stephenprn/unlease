/**
 * A swipe across the calendar turns its period, as the phone's pages do (`PeriodPager`): a finger
 * thrown sideways, clearly more across than down, goes to the period after (to the left) or before.
 * Only under a finger: a mouse keeps its arrows and its keys.
 */
import { useRef, type TouchEvent } from 'react';

/** How far across (px) a finger travels to turn, and how much more across than down. */
const SWIPE_DISTANCE = 64;
const ACROSS = 1.6;
/** A slower move is a drag on the page (a scroll, an event moved), not a swipe. */
const SWIPE_MS = 700;

export interface SwipeHandlers {
  readonly onTouchStart?: (event: TouchEvent<HTMLElement>) => void;
  readonly onTouchEnd?: (event: TouchEvent<HTMLElement>) => void;
}

export function useSwipe(onStep: ((direction: 1 | -1) => void) | null): SwipeHandlers {
  const start = useRef<{ readonly x: number; readonly y: number; readonly at: number } | null>(null);
  if (!onStep) return {};
  return {
    onTouchStart: event => {
      const touch = event.touches[0];
      start.current = event.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY, at: event.timeStamp } : null;
    },
    onTouchEnd: event => {
      const from = start.current;
      start.current = null;
      const touch = event.changedTouches[0];
      if (!from || !touch || event.timeStamp - from.at > SWIPE_MS) return;
      const across = touch.clientX - from.x;
      const down = touch.clientY - from.y;
      if (Math.abs(across) < SWIPE_DISTANCE || Math.abs(across) < Math.abs(down) * ACROSS) return;
      onStep(across < 0 ? 1 : -1);
    },
  };
}
