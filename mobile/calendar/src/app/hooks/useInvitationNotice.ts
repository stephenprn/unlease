/**
 * Someone of the server offers their calendar (`calendar/services/sharedCalendars`): said once on a
 * slip when the invitation arrives, wherever in Agenda this person is, with the way to answer it
 * (« Voir »: « Autres agendas », where it waits). Once per invitation and app: the ids said are kept
 * in the app's own key-value storage, never synced. The web's `useInvitationNotice`.
 */
import { useEffect } from 'react';

import { t } from '@unlease/core/i18n';
import { invitations, invitationWords } from '@unlease/calendar/services/sharedCalendars';
import { selectOnboarded, useSettingsStore } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';
import { readPreferences, writePreference } from '@shared/data/repositories/stateRepository';

import { useLibraryStore } from '../store/libraryStore';

const SAID_KEY = 'calendar.invitationsSaid';

function said(): Set<string> {
  const stored: unknown = readPreferences()[SAID_KEY];
  return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []);
}

/** `see`: what « Voir » does; stable (the effect restarts on a new one). */
export function useInvitationNotice(see: () => void): void {
  const feeds = useLibraryStore(s => s.feeds);
  // Nothing is said over the first run.
  const onboarded = useSettingsStore(selectOnboarded);
  useEffect(() => {
    if (!onboarded) return;
    const waiting = invitations(Object.values(feeds));
    if (waiting.length === 0) return;
    const known = said();
    const fresh = waiting.filter(feed => !known.has(feed.id));
    if (fresh.length === 0) return;
    // Only those still waiting are kept: the list never grows past them.
    writePreference(
      SAID_KEY,
      waiting.map(feed => feed.id),
    );
    showSnack(invitationWords(fresh[0]!), { label: t('See'), run: see });
  }, [feeds, onboarded, see]);
}
