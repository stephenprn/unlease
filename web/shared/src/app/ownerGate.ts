/**
 * Whose records this app holds in memory, settled or not. Between a change of person (a sign-in, a
 * sign-out, here or in another tab) and the moment the library is theirs (another person's records
 * emptied, the library read again), nothing syncs and nothing of the library is shown: the previous
 * person's records must never go out under the next one's session, nor show on their screen.
 */
import { create } from 'zustand';

export const useOwnerGate = create<{ readonly settled: boolean; /** The records could not be made the person's (the browser's storage refused): the app stays shut, and says so. */ readonly failed: boolean }>(() => ({ settled: true, failed: false }));

export const ownerSettled = (): boolean => useOwnerGate.getState().settled;

export function setOwnerSettled(settled: boolean): void {
  const now = useOwnerGate.getState();
  if (now.settled !== settled || now.failed) useOwnerGate.setState({ settled, failed: false });
}

/** Whose the records are could not be read or written: nothing syncs, nothing shows, until the page is loaded again. */
export function setOwnerFailed(): void {
  useOwnerGate.setState({ settled: false, failed: true });
}
