/**
 * Subscribed calendars read again when the person asks (the web's `feedReading`): one (its row in
 * « Autres agendas »), or all of them (« Tout relire », or Agenda's views pulled down). The server
 * reads and writes; the events it changes come by the sync, asked for once it has answered. A pull
 * stays quiet unless a calendar failed: its slip then leads to where it says why (`see`).
 */
import { t } from '@unlease/core/i18n';
import { HOLIDAYS_FEED_ID } from '@unlease/calendar/models/events';
import { feedsReadWords } from '@unlease/calendar/services/feeds';
import { selectServer, useSettingsStore } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';
import { requestSync } from '@shared/app/sync/syncManager';
import { useLibraryStore } from './store/libraryStore';
import { refreshFeed, refreshFeeds } from './sync/transport';

const failure = (error: unknown): string => (error instanceof Error && error.message ? t(error.message) : t('Server unreachable'));

/** Whether a calendar is followed by its address (the holidays keep their own pace, and a person's calendar is kept by the server as its owner changes it). */
export function followsFeeds(): boolean {
  const { feeds, feedOrder } = useLibraryStore.getState();
  return feedOrder.some(id => id !== HOLIDAYS_FEED_ID && feeds[id] !== undefined && feeds[id].kind !== 'person');
}

/** One calendar read again now. */
export async function readFeedAgain(id: string): Promise<void> {
  const server = selectServer(useSettingsStore.getState());
  if (!server) return;
  try {
    await refreshFeed(server, id);
    requestSync();
    showSnack(t('Calendar read again'), undefined, { tone: 'success' });
  } catch (error) {
    showSnack(failure(error), undefined, { tone: 'error' });
  }
}

/**
 * Every subscription read again now. `quiet` (a pull): no slip when all went well, and none when the
 * server could not be reached (the sync's own line says so).
 */
export async function readFeedsAgain({ quiet = false, see }: { readonly quiet?: boolean; readonly see?: () => void } = {}): Promise<void> {
  const server = selectServer(useSettingsStore.getState());
  if (!server || !followsFeeds()) return;
  try {
    const words = feedsReadWords(await refreshFeeds(server));
    requestSync();
    if (quiet && words.tone === 'success') return;
    showSnack(words.message, words.tone === 'warning' && see ? { label: t('View'), run: see } : undefined, { tone: words.tone });
  } catch (error) {
    if (!quiet) showSnack(failure(error), undefined, { tone: 'error' });
  }
}
