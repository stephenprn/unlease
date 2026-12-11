/**
 * A phone-sized window's capture, as the phone's: the matcha pebble floating at the foot over the
 * board, opening « Créer » (a note, a list, a drawing, a photo, a link). It is where the phone shows
 * it (the notes, a label, the protected notes once open), and steps aside while notes are picked.
 */
import { useRef } from 'react';

import { t } from '@unlease/core/i18n';

import { useBoardStore } from '../../app/store/board';
import { openCapture } from '../../app/store/notesUi';
import { newChecklist, newDrawing, newNote, newPhotoNote } from '../commands';
import { FabMenu } from '@shared/ui/components/FabMenu';
import { useLockOpen } from '@shared/app/lock';
import type { Arrival, Route } from '@shared/ui/router';

/** The board views the phone gives its capture (its `showCapture`): the protected section's once its lock is open. */
function showsCapture(route: Route, lockOpen: boolean): boolean {
  return route.name === 'board' && (route.view === 'notes' || route.view.startsWith('label:') || (route.view === 'protected' && lockOpen));
}

/** Mounted with its page (keyed by it). */
export function BottomBar({ route }: { route: Route; enter?: Arrival | null }) {
  const input = useRef<HTMLInputElement>(null);
  // While notes are picked the foot is the selection's, as on the phone.
  const selecting = useBoardStore(s => s.selection.size > 0);
  const lockOpen = useLockOpen();
  if (route.name !== 'board') return null;
  return (
    <>
      <FabMenu
        label={t('Create')}
        visible={showsCapture(route, lockOpen) && !selecting}
        actions={[
          { icon: 'note', label: t('Note'), run: newNote },
          { icon: 'checklist', label: t('List'), run: newChecklist },
          { icon: 'draw', label: t('Drawing'), run: newDrawing },
          { icon: 'image', label: t('Photo'), run: () => input.current?.click() },
          { icon: 'link', label: t('Link'), run: () => openCapture('') },
        ]}
      />
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={event => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          if (files.length > 0) void newPhotoNote(files);
        }}
      />
    </>
  );
}
