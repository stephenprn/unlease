/**
 * A subject's news rings on this phone at its hour: the plan is the package's (`planNotices`: the
 * newest briefing not read yet of each subject that rings, at the first ring of its hour after the
 * search, at once while that is less than three hours gone), armed through the suite's alarm book
 * (`planAlarms`): each re-armed when its moment or its words change, cancelled when it is read on any
 * device, its subject binned or turned off, or the phone told to stay quiet. What this phone armed is
 * kept with its preferences. With the app closed, the background sync and `remindersTask` do the same.
 */
import { t } from '@unlease/core/i18n';
import { APP_NAME } from '@unlease/radar/brand';
import { planNotices } from '@unlease/radar/services/schedule';
import { mustArmAgain, planAlarms, readBook, rememberMode, type AlarmEntry } from '@shared/app/alarms';
import { afterTheScreen } from '@shared/app/sync/backgroundTask';
import { pullNow } from '@shared/app/sync/syncManager';
import { showSnack } from '@shared/app/store/uiStore';
import { readPreferences, writePreference } from '@shared/data/repositories/stateRepository';
import { keepRemindersFresh } from '@shared/platform/reminders';
import { armNews, canScheduleExact, disarmNews, ensurePermission, forgetNews, ringNewsNow, type NewsNotification } from '@platform/notifications';

import { bootstrap } from './bootstrap';
import { useLibraryStore } from './store/libraryStore';
import { setPrefs, usePrefsStore } from './store/prefs';

const ARMED = 'radar.armed';
const BOOK = 'radar';
/** How often the news is seen to with the app closed: the background sync brings what the server found. */
export const REFRESH_MINUTES = 60;

const keyOf = (news: NewsNotification): string => JSON.stringify([news.at, news.title, news.body, news.important]);

/** The notifications this phone should ring, by id, from what it holds now. */
export function wantedNews(now: number): Map<string, NewsNotification> {
  const wanted = new Map<string, NewsNotification>();
  if (!usePrefsStore.getState().ringsHere) return wanted;
  const { subjects, briefings, settings } = useLibraryStore.getState();
  for (const notice of planNotices(Object.values(subjects), Object.values(briefings), settings, now)) {
    const subject = subjects[notice.subjectId];
    const briefing = briefings[notice.briefingId];
    if (!subject || !briefing) continue;
    const title = notice.important ? t('Important: {subject}', { subject: subject.title }) : subject.title;
    const long = [briefing.headline, ...briefing.points.slice(0, 3).map(point => `• ${point.text}`)].join('\n');
    wanted.set(notice.key, { id: notice.key, subjectId: subject.id, at: notice.at, title, body: briefing.headline, long, important: notice.important });
  }
  return wanted;
}

/**
 * Whether a notice no longer planned is still news to the person (it rang hours ago, unread): it
 * stays in the shade. Read on any device, its subject binned or quiet, this phone quiet: it goes.
 */
function stillNews(id: string): boolean {
  if (!usePrefsStore.getState().ringsHere) return false;
  const { subjects, briefings } = useLibraryStore.getState();
  const briefing = briefings[id.replace(/^radar-/, '')];
  const subject = briefing ? subjects[briefing.subjectId] : undefined;
  if (!briefing || !subject || briefing.deletedAt !== null || subject.deletedAt !== null || subject.trashedAt !== null || !subject.notify) return false;
  return subject.readAt === null || subject.readAt < briefing.at;
}

let running: Promise<void> = Promise.resolve();

export function reconcileNotices(now: number = Date.now()): Promise<void> {
  running = running.then(async () => {
    const exact = await canScheduleExact().catch(() => false);
    const mode = exact ? 'exact' : 'inexact';
    const { armAll, first } = await mustArmAgain(BOOK, mode);
    const armed = readBook(readPreferences()[ARMED]);
    const wanted = wantedNews(now);
    const entries = new Map<string, AlarmEntry>([...wanted].map(([id, news]) => [id, { at: news.at, key: keyOf(news) }]));
    const plan = planAlarms(entries, armed, now, { armAll, ringLate: !first });
    const next: Record<string, string> = {};
    let failed = false;
    for (const [id, entry] of entries) if (armed.get(id)?.key === entry.key || entry.at <= now) next[id] = entry.key;
    for (const id of plan.arm) {
      if (await armNews(wanted.get(id)!, exact).then(() => true, () => false)) next[id] = entries.get(id)!.key;
      else {
        delete next[id];
        failed = true;
      }
    }
    for (const id of plan.ringNow) await ringNewsNow(wanted.get(id)!).catch(() => undefined);
    for (const id of plan.gone) await (stillNews(id) ? forgetNews(id) : disarmNews(id)).catch(() => undefined);
    writePreference(ARMED, next);
    if (!failed) rememberMode(BOOK, mode);
    const following = Object.values(useLibraryStore.getState().subjects).some(subject => subject.deletedAt === null && subject.trashedAt === null && subject.notify);
    keepRemindersFresh(usePrefsStore.getState().ringsHere && following ? REFRESH_MINUTES : 0);
  });
  running = running.catch(() => undefined);
  return running;
}

/** The headless task (index.js, `remindersTask`): what the server found pulled first, then the news armed. */
export async function runRemindersTask(): Promise<void> {
  if (!bootstrap().ok) return;
  await afterTheScreen();
  await pullNow().catch(() => undefined);
  await reconcileNotices();
}

/** Ringing on this phone asks Android (13 and later) first; refused, it stays off and a slip says why. */
export async function ringHere(on: boolean): Promise<boolean> {
  if (!on) {
    setPrefs({ ringsHere: false });
    return false;
  }
  const allowed = await ensurePermission();
  if (!allowed) {
    showSnack(t('{app}’s notifications are turned off: they are allowed in Android’s settings.', { app: APP_NAME }), undefined, { tone: 'warning' });
    setPrefs({ ringsHere: false });
    return false;
  }
  setPrefs({ ringsHere: true });
  return true;
}
