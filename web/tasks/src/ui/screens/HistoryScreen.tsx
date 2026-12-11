/**
 * « Historique »: the days as they went, the newest first, by week. A day says in one line how much
 * of its plan was done, what was done besides, and the start of the word left on it. A day opens whole: its plan and what became of each task (done, put off to which
 * day, back to its list, let go, left open), then what was done besides, then its word. No streaks:
 * a day missed is just a day.
 */
import { useMemo } from 'react';

import { getLocale, t, tc } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { dateShown } from '@unlease/core/services/dates';
import { dateRun } from '@unlease/core/services/richText';
import type { DayEntry, DayOutcome } from '@unlease/tasks/models/day';
import { todayOf, weekStart } from '@unlease/tasks/services/days';
import { historyDays, type HistoryDay } from '@unlease/tasks/services/history';
import { listsInOrder, listTitle } from '@unlease/tasks/services/lists';
import type { GlyphName } from '@unlease/design/glyphs';

import { useMinute } from '@shared/app/hooks/useMinute';
import { Button } from '@shared/ui/components/Button';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { Icon } from '@shared/ui/components/Icon';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { PageHead } from '@shared/ui/navigation/PageHead';
import { Link } from '@shared/ui/router';
import { dayOf } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';
import { RowSheet, useNarrow } from '../features/narrow';
import { openReview, openTask } from '../features/open';
import { paths } from '../routes';
import styles from '../tasks.module.css';

/** « lun. 7 décembre », « Today »… as a day's row names it. */
const dayName = (day: string, now: number): string => dateShown(dateRun(day)!, now);

/** The week's head: « Cette semaine », « La semaine dernière », « Semaine du 23 novembre ». */
function weekName(monday: string, thisMonday: string): string {
  if (monday === thisMonday) return t('This week');
  const [year, month, date] = monday.split('-').map(Number);
  const last = new Date(year!, month! - 1, date! + 7, 12);
  const [ty, tm, td] = thisMonday.split('-').map(Number);
  if (last.getTime() === new Date(ty!, tm! - 1, td!, 12).getTime()) return t('Last week');
  const words = new Intl.DateTimeFormat(getLocale() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', ...(year === ty ? {} : { year: 'numeric' }) }).format(new Date(year!, month! - 1, date!, 12));
  return t('Week of {day}', { day: words });
}

function useHistory(): { readonly days: readonly HistoryDay[]; readonly today: string; readonly now: number } {
  const now = useMinute();
  const today = todayOf(now);
  const tasks = useTasksStore(state => state.tasks);
  const kept = useTasksStore(state => state.days);
  const days = useMemo(() => historyDays(Object.values(tasks), Object.values(kept), today, dayOf), [tasks, kept, today]);
  return { days, today, now };
}

/** What a day came to, in one line: « 4 sur 6 faites · 1 en plus ». */
function dayLine(day: HistoryDay): string {
  const besides = day.entries.filter(entry => !entry.planned && entry.outcome === 'done').length;
  const plannedDone = day.entries.filter(entry => entry.planned && entry.outcome === 'done').length;
  const parts: string[] = [];
  if (day.planned > 0) parts.push(t('{done} of {total} done', { done: plannedDone, total: day.planned }));
  if (besides > 0) parts.push(day.planned > 0 ? t('{count} more', { count: besides }) : plural(besides, 'task done', 'tasks done'));
  return parts.join(' · ');
}

export function HistoryScreen() {
  const { days, today, now } = useHistory();
  const thisMonday = weekStart(today);
  const weeks = useMemo(() => {
    const out: { monday: string; days: HistoryDay[] }[] = [];
    for (const day of days) {
      const monday = weekStart(day.day);
      const last = out[out.length - 1];
      if (last && last.monday === monday) last.days.push(day);
      else out.push({ monday, days: [day] });
    }
    return out;
  }, [days]);
  const narrow = useNarrow();
  return (
    <div className={styles.screen}>
      <PageHead title={t('History')} />
      {narrow && days.length > 0 ? (
        // The phone's: one list of days on the ground, the newest first, each led by its moon once looked back on.
        <RowSheet>
          {days.map(day => (
            <li key={day.day} className={styles.rowItem}>
              <Link to={paths.day(day.day)} className={styles.historyRow}>
                <Icon name={day.closed ? 'moon' : 'today'} size={24} className={styles.historyClosed} />
                <span className={styles.historyText}>
                  <span className="t-body">{dayName(day.day, now)}</span>
                  <span className={`${styles.historyNote} t-meta`}>{[dayLine(day) || t('Nothing done'), day.note.trim().split('\n')[0]].filter(Boolean).join(' · ')}</span>
                </span>
              </Link>
            </li>
          ))}
        </RowSheet>
      ) : weeks.length === 0 ? (
        <EmptyState scene="history" title={t('No days yet')} text={t('Each day you plan or tick is kept here.')} />
      ) : (
        weeks.map(week => (
          <section key={week.monday} className={styles.week} aria-label={weekName(week.monday, thisMonday)}>
            <h2 className={`${styles.weekHead} t-section`}>{weekName(week.monday, thisMonday)}</h2>
            <OutlinedBox kind="panel" className={`${styles.sheet} paper`}>
              <ul className={styles.rows}>
                {week.days.map(day => {
                  return (
                    <li key={day.day} className={styles.rowItem}>
                      <Link to={paths.day(day.day)} className={styles.historyRow}>
                        <span className={styles.historyText}>
                          <span className="t-body-strong">{dayName(day.day, now)}</span>
                          {/* One line: what the day came to, then the start of its word. */}
                          <span className={`${styles.historyNote} t-meta`}>{[dayLine(day) || t('Nothing done'), day.note.trim() ? `« ${day.note.trim().split('\n')[0]} »` : ''].filter(Boolean).join(' · ')}</span>
                        </span>
                        {day.closed ? <Icon name="moon" size={18} className={styles.historyClosed} /> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </OutlinedBox>
          </section>
        ))
      )}
    </div>
  );
}

/** A day as the calendar names it, whatever today is (« dim. 6 décembre »): what was decided then stays true. */
function calendarDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Intl.DateTimeFormat(getLocale() === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'long' }).format(new Date(year!, month! - 1, date!, 12));
}

const OUTCOME_GLYPHS: Readonly<Record<DayOutcome, GlyphName>> = { done: 'check', tomorrow: 'arrowRight', moved: 'arrowRight', list: 'undo', dropped: 'trash', open: 'minus' };

function outcomeWords(entry: DayEntry): string {
  switch (entry.outcome) {
    case 'done':
      return entry.routine ? t('Done, it comes back') : tc('task', 'Done');
    case 'tomorrow':
    case 'moved':
      return entry.to ? t('Put off to {day}', { day: calendarDay(entry.to) }) : t('Put off');
    case 'list':
      return t('Back to its list');
    case 'dropped':
      return t('Let go');
    default:
      return t('Left open');
  }
}

function EntryRow({ entry, listName }: { entry: DayEntry; listName: string | null }) {
  const live = useTasksStore(state => {
    const task = state.tasks[entry.task];
    return task !== undefined && task.deletedAt === null;
  });
  const body = (
    <>
      <span className={styles.outcome} data-outcome={entry.outcome}>
        <Icon name={OUTCOME_GLYPHS[entry.outcome]} size={18} />
      </span>
      <span className={styles.historyText}>
        <span className="t-body">{entry.title || t('Untitled task')}</span>
        <span className="t-meta">{[outcomeWords(entry), listName].filter(Boolean).join(' · ')}</span>
      </span>
    </>
  );
  return (
    <li className={styles.rowItem}>
      {live ? (
        <button type="button" className={styles.historyRow} onClick={() => openTask(entry.task)}>
          {body}
        </button>
      ) : (
        <div className={styles.historyRow}>{body}</div>
      )}
    </li>
  );
}

export function HistoryDayScreen({ day }: { day: string }) {
  const { days, today, now } = useHistory();
  const lists = useTasksStore(state => state.lists);
  const names = useMemo(() => new Map(listsInOrder(Object.values(lists)).map(list => [list.id, listTitle(list)])), [lists]);
  const found = days.find(each => each.day === day);
  const planned = found?.entries.filter(entry => entry.planned) ?? [];
  const besides = found?.entries.filter(entry => !entry.planned) ?? [];
  const name = dayName(day, now);
  const narrow = useNarrow();
  if (narrow) {
    // The phone's day: its line, then the plan, what was done besides and its word, each a panel headed inside.
    return (
      <div className={styles.screen}>
        <PageHead title={name.charAt(0).toUpperCase() + name.slice(1)} />
        {!found ? (
          <EmptyState scene="history" title={t('Nothing kept for this day')} text={t('Nothing was planned or done that day.')} />
        ) : (
          <>
            <p className={`${styles.lead} t-meta`}>{dayLine(found) || t('Nothing done')}</p>
            {planned.length > 0 ? (
              <OutlinedBox kind="panel" className={`${styles.dayPanel} paper`}>
                <h2 className="t-section">{t('The plan')}</h2>
                <ul className={styles.rows}>
                  {planned.map(entry => (
                    <EntryRow key={entry.task} entry={entry} listName={names.get(entry.list) ?? null} />
                  ))}
                </ul>
              </OutlinedBox>
            ) : null}
            {besides.length > 0 ? (
              <OutlinedBox kind="panel" className={`${styles.dayPanel} paper`}>
                <h2 className="t-section">{t('Done besides')}</h2>
                <ul className={styles.rows}>
                  {besides.map(entry => (
                    <EntryRow key={entry.task} entry={entry} listName={names.get(entry.list) ?? null} />
                  ))}
                </ul>
              </OutlinedBox>
            ) : null}
            {found.note.trim() ? (
              <OutlinedBox kind="panel" className={`${styles.dayPanel} paper`}>
                <h2 className="t-section">{t('A word on the day')}</h2>
                <p className={`${styles.dayPanelNote} t-body`}>{found.note.trim()}</p>
              </OutlinedBox>
            ) : null}
          </>
        )}
        {day <= today && !found?.closed ? (
          <div>
            <Button kind="tonal" icon="moon" onClick={() => openReview(day === today ? null : day)}>
              {day === today ? t('Look back on today') : t('Look back on this day')}
            </Button>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className={styles.screen}>
      <PageHead title={name.charAt(0).toUpperCase() + name.slice(1)} />
      {found ? <p className={`${styles.lead} t-meta`}>{dayLine(found) || t('Nothing done')}</p> : null}
      {!found ? (
        <EmptyState scene="history" title={t('Nothing kept for this day')} text={t('Nothing was planned or done that day.')} />
      ) : (
        <>
          {planned.length > 0 ? (
            <section className={styles.week}>
              <h2 className={`${styles.weekHead} t-section`}>{t('The plan')}</h2>
              <OutlinedBox kind="panel" className={`${styles.sheet} paper`}>
                <ul className={styles.rows}>
                  {planned.map(entry => (
                    <EntryRow key={entry.task} entry={entry} listName={names.get(entry.list) ?? null} />
                  ))}
                </ul>
              </OutlinedBox>
            </section>
          ) : null}
          {besides.length > 0 ? (
            <section className={styles.week}>
              <h2 className={`${styles.weekHead} t-section`}>{t('Done besides')}</h2>
              <OutlinedBox kind="panel" className={`${styles.sheet} paper`}>
                <ul className={styles.rows}>
                  {besides.map(entry => (
                    <EntryRow key={entry.task} entry={entry} listName={names.get(entry.list) ?? null} />
                  ))}
                </ul>
              </OutlinedBox>
            </section>
          ) : null}
          {found.note ? (
            <blockquote className={`${styles.dayNote} t-body`}>
              <Icon name="bubble" size={20} />
              <p>{found.note}</p>
            </blockquote>
          ) : null}
        </>
      )}
      {day <= today && !found?.closed ? (
        <div>
          <Button kind="tonal" icon="moon" onClick={() => openReview(day === today ? null : day)}>
            {day === today ? t('Look back on today') : t('Look back on this day')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
