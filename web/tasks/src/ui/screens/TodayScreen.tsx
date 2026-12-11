/**
 * « Ma journée », Tasks' home: the day's tasks, planned or falling on it, late ones first, the done
 * ones folded under them. Its head says the day and how far along it is (« 3 sur 5 faites »), calmly
 * when the day holds more than a full day's worth. Before anything is planned, a panel invites the
 * plan (« Planifier »), saying what waits; what was left over from the days before asks to be decided
 * (« Décider »). A typed line adds a task for today; « Faire le point » looks back on the day.
 */
import { useEffect, useMemo, useState } from 'react';

import { getLocale, t } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';
import { todayOf } from '@unlease/tasks/services/days';
import { listsInOrder, listTitle } from '@unlease/tasks/services/lists';
import { todayView } from '@unlease/tasks/services/today';
import { dayProgress } from '@unlease/tasks/services/words';

import { useMinute } from '@shared/app/hooks/useMinute';
import { useQuery } from '@shared/app/store/search';
import { Button } from '@shared/ui/components/Button';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { Icon } from '@shared/ui/components/Icon';
import { OutlinedBox } from '@shared/ui/components/Outline';
import type { Route } from '@shared/ui/router';
import { dayOf, settleDays } from '../../app/store/actions';
import { dayList, taskList, useTasksStore } from '../../app/store/library';
import { ListTabs } from '../features/ListTabs';
import { RowSheet, useNarrow } from '../features/narrow';
import { openPlanner, openReview } from '../features/open';
import { QuickAdd } from '../features/QuickAdd';
import { Results } from '../features/Results';
import { TaskRow } from '../features/TaskRow';
import { DoneFold } from './ListScreen';
import styles from '../tasks.module.css';

/** The day as its head says it: « Lundi 7 décembre ». */
export function dayTitle(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const words = new Intl.DateTimeFormat(getLocale() === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(year!, month! - 1, date!, 12));
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The evening, when looking back on the day is offered first (the phone's from 16:00). */
const EVENING_HOUR = 17;
const PHONE_EVENING_HOUR = 16;

export function TodayScreen({ route }: { route: Route }) {
  const now = useMinute();
  const today = todayOf(now);
  const state = useTasksStore();
  const all = useMemo(() => taskList(state), [state]);
  const view = useMemo(() => todayView(all, dayList(state), state.settings, today, dayOf), [all, state, today]);
  const names = useMemo(() => new Map(listsInOrder(Object.values(state.lists)).map(list => [list.id, listTitle(list)])), [state.lists]);
  const [showDone, setShowDone] = useState(false);
  const narrow = useNarrow();

  const query = useQuery().trim();

  // A later day looked at: the days before are written down, what was left over settles.
  useEffect(() => settleDays(), [today]);

  if (query) {
    return (
      <div className={styles.screen}>
        <Results query={query} />
      </div>
    );
  }

  const open = view.open;
  const doneCount = view.done.length;
  const leftoverDays = [...new Set(view.leftovers.map(task => task.planned!))].sort();
  const evening = new Date(now).getHours() >= (narrow ? PHONE_EVENING_HOUR : EVENING_HOUR);
  const subtasks = (id: string) => {
    const own = all.filter(task => task.parentId === id && task.deletedAt === null && task.trashedAt === null);
    return own.length > 0 ? { done: own.filter(task => task.done).length, total: own.length } : null;
  };

  const listName = (listId: string): string | null => (listId === DEFAULT_LIST_ID ? null : (names.get(listId) ?? null));

  if (narrow) {
    // The phone's day, in its order: the head (with « Planifier » once something is planned, else the
    // invitation's panel), what was left over, the line, the rows on the ground, « Terminées
    // aujourd’hui » folded, then « Faire le point » on its own.
    return (
      <div className={`${styles.screen} ${styles.phonePlace}`}>
        <ListTabs route={route} />
        <header className={styles.phoneHead}>
          <h1 className={`${styles.dayTitle} t-display`}>{dayTitle(today)}</h1>
          {view.total > 0 ? (
            <p className={`${styles.dayMeta} t-meta`}>
              <span className="tabular">{dayProgress(doneCount, view.total)}</span>
              {view.full ? <span className={styles.full}>{t('A full day')}</span> : null}
            </p>
          ) : null}
          {view.planned || view.closed ? (
            <div className={styles.phoneHeadActions}>
              <Button kind="tonal" small icon="sun" onClick={openPlanner}>
                {t('Plan')}
              </Button>
            </div>
          ) : null}
        </header>
        {!view.planned && !view.closed ? (
          <OutlinedBox kind="panel" className={`${styles.invite} paper`}>
            <p className={styles.inviteHead}>
              <Icon name="sun" size={24} />
              <span className="t-title">{t('Plan your day')}</span>
            </p>
            <p className={`${styles.inviteText} t-body`}>{t('Pick a few tasks, or add what today is for.')}</p>
            <Button icon="sun" onClick={openPlanner}>
              {t('Plan')}
            </Button>
          </OutlinedBox>
        ) : null}
        {leftoverDays.length > 0 ? (
          <div className={styles.leftover} role="status">
            <Icon name="refresh" size={18} />
            <p className={`${styles.leftoverText} t-meta`}>{plural(view.leftovers.length, 'task left from before', 'tasks left from before')}</p>
            <Button kind="text" small onClick={() => openReview(leftoverDays[leftoverDays.length - 1])}>
              {t('Decide')}
            </Button>
          </div>
        ) : null}
        <QuickAdd listId={DEFAULT_LIST_ID} today placeholder={t('Add a task for today')} />
        {open.length > 0 ? (
          <RowSheet label={t('To do today')}>
            {open.map(row => (
              <TaskRow key={row.task.id} task={row.task} today={today} now={now} done={false} listName={listName(row.task.listId)} subtasks={subtasks(row.task.id)} stale={row.stale} inDay />
            ))}
          </RowSheet>
        ) : view.total > 0 ? (
          <EmptyLine glyph="check" text={t('Everything planned for today is done.')} align="center" role="status" />
        ) : null}
        {doneCount > 0 ? (
          <DoneFold title={t('Done today ({count})', { count: doneCount })} open={showDone} onToggle={() => setShowDone(!showDone)}>
            {view.done.map(row => (
              <TaskRow key={row.task.id} task={row.task} today={today} now={now} done inDay listName={listName(row.task.listId)} />
            ))}
          </DoneFold>
        ) : null}
        {view.total > 0 && !view.closed ? (
          <div className={styles.lookBack}>
            <Button kind={evening ? 'tonal' : 'text'} icon="moon" onClick={() => openReview(null)}>
              {t('Look back on the day')}
            </Button>
          </div>
        ) : null}
        {view.closed ? <EmptyLine glyph="moon" text={t('Day looked back on')} align="center" /> : null}
      </div>
    );
  }

  return (
    <div className={styles.screen}>
      <ListTabs route={route} />
      <header className={styles.dayHead}>
        <div className={styles.dayTitles}>
          <h1 className={`${styles.dayTitle} t-display`}>{dayTitle(today)}</h1>
          {view.total > 0 ? (
            <p className={`${styles.dayMeta} t-meta`}>
              <span className="tabular">{dayProgress(doneCount, view.total)}</span>
              {view.full ? <span className={styles.full}>{t('A full day')}</span> : null}
            </p>
          ) : null}
        </div>
        {view.total > 0 ? (
          <div className={styles.dayActions}>
            <Button kind="tonal" small icon="sun" onClick={openPlanner}>
              {t('Plan')}
            </Button>
            {!view.closed ? (
              <Button kind={evening ? 'tonal' : 'text'} small icon="moon" onClick={() => openReview(null)}>
                {t('Look back')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </header>

      {leftoverDays.length > 0 ? (
        <OutlinedBox kind="panel" className={`${styles.notice} paper`} role="status">
          <Icon name="refresh" size={22} />
          <p className={`${styles.noticeText} t-body`}>{plural(view.leftovers.length, 'task left from before', 'tasks left from before')}</p>
          <Button kind="tonal" small onClick={() => openReview(leftoverDays[leftoverDays.length - 1])}>
            {t('Decide')}
          </Button>
        </OutlinedBox>
      ) : null}

      {view.closed ? (
        <p className={`${styles.closedLine} t-meta`}>
          <Icon name="moon" size={16} />
          {t('Day looked back on')}
        </p>
      ) : null}

      <QuickAdd listId={DEFAULT_LIST_ID} today placeholder={t('Add a task for today')} />

      {view.total === 0 ? (
        <EmptyState scene="today" title={t('Your day is open')} text={t('Pick a few tasks, or add what today is for.')}>
          <Button icon="sun" onClick={openPlanner}>
            {t('Plan my day')}
          </Button>
        </EmptyState>
      ) : (
        <>
          {open.length > 0 ? (
            <OutlinedBox kind="panel" className={`${styles.sheet} paper`}>
              <ul className={styles.rows} aria-label={t('To do today')}>
                {open.map(row => (
                  <TaskRow
                    key={row.task.id}
                    task={row.task}
                    today={today}
                    now={now}
                    done={false}
                    listName={row.task.listId === DEFAULT_LIST_ID ? null : (names.get(row.task.listId) ?? null)}
                    subtasks={subtasks(row.task.id)}
                    stale={row.stale}
                    inDay
                  />
                ))}
              </ul>
            </OutlinedBox>
          ) : (
            <p className={`${styles.allDone} t-body`} role="status">
              <Icon name="check" size={20} />
              {t('All done for today.')}
            </p>
          )}
          {doneCount > 0 ? (
            <DoneFold title={t('Done today ({count})', { count: doneCount })} open={showDone} onToggle={() => setShowDone(!showDone)}>
              {view.done.map(row => (
                <TaskRow key={row.task.id} task={row.task} today={today} now={now} done inDay listName={row.task.listId === DEFAULT_LIST_ID ? null : (names.get(row.task.listId) ?? null)} />
              ))}
            </DoneFold>
          ) : null}
        </>
      )}
    </div>
  );
}
