/**
 * The history: the last twelve weeks' time as bars (this week in the primary), then every session by
 * week, newest first, the week's count in its head; a session a row (its cut-out on its stone, its
 * name, its day and two facts) that opens it.
 */
import { useMemo } from 'react';

import { t } from '@unlease/core/i18n';
import { formatDay } from '@unlease/core/services/format';
import { routinesById, sessionFacts, sessionLook, sessionsByWeek, weekFacts } from '@unlease/sport/services/history';
import { weeklyTotals } from '@unlease/sport/services/progress';

import { useMinute } from '@shared/app/hooks/useMinute';
import { EmblemStone } from '@shared/ui/components/Emblem';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { Link } from '@shared/ui/router';
import { useBook, useSportStore } from '../../app/store/library';
import { WeekBars } from '../features/Chart';
import { paths } from '../routes';
import styles from '../sport.module.css';

export function HistoryScreen() {
  const now = useMinute();
  const sessions = useSportStore(state => state.sessions);
  const routines = useSportStore(state => state.routines);
  const all = useMemo(() => Object.values(sessions), [sessions]);
  const groups = useMemo(() => sessionsByWeek(all, now), [all, now]);
  const weeks = useMemo(() => weeklyTotals(all, now, 12), [all, now]);
  const byId = useMemo(() => routinesById(Object.values(routines)), [routines]);
  const book = useBook();
  return (
    <div className={styles.screen}>
      <header className={styles.pageHead}>
        <h1 className={`${styles.pageTitle} t-display`}>{t('History')}</h1>
      </header>
      {groups.length === 0 ? (
        <EmptyState scene="sessions" title={t('No session yet')} text={t('Each session you finish is kept here, week by week.')} />
      ) : (
        <>
          <WeekBars weeks={weeks} />
          {groups.map(group => (
            <section key={group.week} className={styles.block} aria-label={group.title}>
              <div className={styles.sectionHead}>
                <h2 className={`${styles.sectionTitle} t-section`}>{group.title}</h2>
                <span className="t-meta tabular">{weekFacts(group)}</span>
              </div>
              <ul className={styles.sessionRows}>
                {group.sessions.map(session => {
                  const look = sessionLook(session, byId);
                  return (
                    <li key={session.id}>
                      <Link to={paths.session(session.id)} className={styles.sessionRow}>
                        <EmblemStone id={session.routineId ?? session.activity} emblem={look.art} color={look.color} size={22} width={40} height={40} />
                        <span className={styles.sessionText}>
                          <span className="t-body">{look.title}</span>
                          <span className="t-meta">{[formatDay(session.startedAt, now), ...sessionFacts(session, book, now)].slice(0, 2).join(' · ')}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
