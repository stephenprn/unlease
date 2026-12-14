/** URL lists ("lines") in network order: by position, with "Non classé" last; a protected one never (it shows in its section alone). */
import { useMemo } from 'react';

import { INBOX_ID, type Note } from '@unlease/notes/models/entities';
import { shownOutsideLock } from '@unlease/notes/services/lock';
import { useViewedRoots, viewedRoots } from '@shared/app/store/sharesStore';

import { useLibraryStore, type LibraryState } from '../store/libraryStore';

const selectNotes = (s: LibraryState) => s.notes;
const selectOrder = (s: LibraryState) => s.noteOrder;

export function linesOf(order: readonly string[], notes: LibraryState['notes']): Note[] {
  const lines = order
    .map(id => notes[id])
    .filter((n): n is Note => !!n && n.kind === 'links' && n.deletedAt === null && n.trashedAt === null && shownOutsideLock(n));
  const inbox = lines.filter(n => n.id === INBOX_ID);
  return [...lines.filter(n => n.id !== INBOX_ID), ...inbox];
}

export function useLines(): readonly Note[] {
  const notes = useLibraryStore(selectNotes);
  const order = useLibraryStore(selectOrder);
  return useMemo(() => linesOf(order, notes), [order, notes]);
}

/** The collections a link can be filed into from here: never one someone shares with this person to view. */
export function writableLines(lines: readonly Note[], viewed: ReadonlySet<string> = viewedRoots('note')): readonly Note[] {
  return viewed.size === 0 ? lines : lines.filter(line => !viewed.has(line.id));
}

/** `writableLines` in a component (« Changer de collection », « Ranger un lien »). */
export function useWritableLines(): readonly Note[] {
  const lines = useLines();
  const viewed = useViewedRoots('note');
  return useMemo(() => writableLines(lines, viewed), [lines, viewed]);
}
