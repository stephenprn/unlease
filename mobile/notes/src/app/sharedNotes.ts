/**
 * What other people share with this phone's person, as Carnet's actions and screens ask it of a note
 * or a collection (`@shared/app/store/sharesStore`): someone else's is left, never binned, and its
 * links are its owner's; one shared to view takes no link, and nothing in it is changed from here.
 */
import type { ShareInfo } from '@unlease/core/sync/sharing';
import { sharedRoot, viewedRoots } from '@shared/app/store/sharesStore';

/** The share of someone else's this very note or collection is (this person a member of it); null for one's own. */
export function othersShare(noteId: string): ShareInfo | null {
  const share = sharedRoot('note', noteId);
  return share && share.role !== 'owner' ? share : null;
}

/** The share of a collection someone shares with this person to view; null when links can be filed into it. */
export function viewedShare(noteId: string): ShareInfo | null {
  return viewedRoots('note').has(noteId) ? sharedRoot('note', noteId) : null;
}
