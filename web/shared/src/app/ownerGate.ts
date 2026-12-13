/**
 * Whose records this app holds in memory, settled or not. Between a change of person (a sign-in, a
 * sign-out, here or in another tab) and the moment the library is theirs (another person's records
 * emptied, the library read again), nothing syncs and nothing of the library is shown: the previous
 * person's records must never go out under the next one's session, nor show on their screen.
 */
import { create } from 'zustand';

export const useOwnerGate = create<{ readonly settled: boolean }>(() => ({ settled: true }));

export const ownerSettled = (): boolean => useOwnerGate.getState().settled;

export function setOwnerSettled(settled: boolean): void {
  if (useOwnerGate.getState().settled !== settled) useOwnerGate.setState({ settled });
}
