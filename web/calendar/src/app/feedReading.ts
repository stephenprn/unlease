/**
 * Subscribed calendars read again when the person asks: one (its row in « Autres agendas », its menu
 * in the navigation) or all of them (« Tout relire »). The server reads and writes; the events it
 * changes come by the sync, live. Each says how it went on a slip; a calendar that failed says why
 * on its own row.
 */
import { t } from '@unlease/core/i18n';
import { feedsReadWords } from '@unlease/calendar/services/feeds';

import { selectServer, useSettingsStore } from '@shared/app/store/settings';
import { showError, showSnack } from '@shared/app/store/ui';
import { refreshFeed, refreshFeeds } from './api';

const failure = (error: unknown): string => (error instanceof Error && error.message ? t(error.message) : t('The server isn’t responding'));

/** One calendar read again now. */
export async function readFeedAgain(id: string): Promise<void> {
  const server = selectServer(useSettingsStore.getState());
  if (!server) return;
  try {
    await refreshFeed(server, id);
    showSnack(t('Calendar read again'), undefined, { tone: 'success' });
  } catch (error) {
    showError(failure(error));
  }
}

/** Every subscribed calendar read again now; when one failed, its slip leads to where it says why (`see`). */
export async function readFeedsAgain(see?: () => void): Promise<void> {
  const server = selectServer(useSettingsStore.getState());
  if (!server) return;
  try {
    const words = feedsReadWords(await refreshFeeds(server));
    showSnack(words.message, words.tone === 'warning' && see ? { label: t('View'), run: see } : undefined, { tone: words.tone });
  } catch (error) {
    showError(failure(error));
  }
}
