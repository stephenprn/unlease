/**
 * The time, again at each step while `active`: a few times a second for a countdown, each second
 * for a session's chronometer. Inactive, it holds still and costs nothing; a tab coming back to the
 * front catches up at once.
 */
import { useEffect, useState } from 'react';

export function useTick(step: number, active: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return undefined;
    const first = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), step);
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [step, active]);
  return now;
}
