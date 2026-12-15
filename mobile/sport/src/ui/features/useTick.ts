/** The time, again at each step while `active` (a countdown, a chronometer); still and free otherwise. */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function useTick(step: number, active: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), step);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [step, active]);
  return now;
}
