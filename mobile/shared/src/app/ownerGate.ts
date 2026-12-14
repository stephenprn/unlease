/**
 * Whose records this app holds in memory, settled or not (the web's `ownerGate`). Between a change
 * of person (a sign-in, a sign-out, a sibling app's session taken) and the moment the library is
 * theirs (another person's records emptied, the library read again), nothing syncs and nothing of
 * the library is shown: the previous person's records must never go out under the next one's
 * session, nor show on their screen.
 *
 * The gate is read from the settings themselves: it shuts in the very change that names another
 * person, before any other listener of the settings runs, and opens only when `app/owner` says the
 * library is that person's.
 */
import { create } from 'zustand';

import { useSettingsStore, type SettingsState } from './store/settingsStore';

/** Who the settings say is here: the server, signed in or out, and the person. */
export const personKeyOf = (state: SettingsState): string => {
  const server = state.server;
  return server ? `${server.url} ${server.token ? 'in' : 'out'} ${server.account?.id ?? ''}` : '';
};

export const personKey = (): string => personKeyOf(useSettingsStore.getState());

interface OwnerGate {
  /** The person the library was last made theirs for; null until the app's start has claimed its records. */
  readonly settledFor: string | null;
}

const useOwnerGate = create<OwnerGate>(() => ({ settledFor: null }));

/** Whether the library in memory is the person's the settings name now. */
export const ownerSettled = (): boolean => {
  const { settledFor } = useOwnerGate.getState();
  return settledFor === null || settledFor === personKey();
};

/** The records are theirs and the library was read from them (`app/owner`): the app is this person's. */
export function settleOwner(): void {
  const now = personKey();
  if (useOwnerGate.getState().settledFor !== now) useOwnerGate.setState({ settledFor: now });
}

/** `ownerSettled`, in a component: the shell covers the app's screens while it is false. */
export function useOwnerSettled(): boolean {
  const settledFor = useOwnerGate(state => state.settledFor);
  const now = useSettingsStore(personKeyOf);
  return settledFor === null || settledFor === now;
}

/** Test seam. */
export function resetOwnerGate(): void {
  useOwnerGate.setState({ settledFor: null });
}
