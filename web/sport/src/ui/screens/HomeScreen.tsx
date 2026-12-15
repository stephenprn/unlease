/**
 * Sport's home: one large « Commencer une séance », then « Autre activité »; a session running
 * takes its place, with its chronometer and « Reprendre ». Under it the routines, each a card with
 * its cut-out on its stone, its exercises and sets counted, a large start pebble at its end; then the
 * week so far and its last sessions.
 */
import { useMemo, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { isLiveRoutine, type Routine } from '@unlease/sport/models/routine';
import { pastSessions, routinesById, runningSession, sessionFacts, sessionLook } from '@unlease/sport/services/history';
import { weeklyTotals } from '@unlease/sport/services/progress';
import { routineFacts, routineTitle } from '@unlease/sport/services/routines';
import { elapsedSeconds } from '@unlease/sport/services/session';
import { formatClockTime, formatLength } from '@unlease/sport/services/units';
import { formatRelative } from '@unlease/core/services/format';

import { useMinute } from '@shared/app/hooks/useMinute';
import { Button } from '@shared/ui/components/Button';
import { EmblemStone } from '@shared/ui/components/Emblem';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { IconButton } from '@shared/ui/components/IconButton';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { Link, navigate } from '@shared/ui/router';
import { unlockSound } from '../../app/alert';
import { createRoutine, startSession } from '../../app/store/actions';
import { useBook, useSportStore } from '../../app/store/library';
import { useTick } from '../../app/useTick';
import { ActivityPicker } from '../features/ActivityPicker';
import { paths } from '../routes';
import styles from '../sport.module.css';

/** A session started now, opened. */
export function begin(options: { readonly routineId?: string | null; readonly activity?: string } = {}): void {
  unlockSound();
  navigate(paths.session(startSession(options)));
}

function Running({ id }: { readonly id: string }) {
  const session = useSportStore(state => state.sessions[id]);
  const routines = useSportStore(state => state.routines);
  const now = useTick(1000, true);
  if (!session) return null;
  const look = sessionLook(session, routinesById(Object.values(routines)));
  return (
    <OutlinedBox kind="panel" lift="card" className={`${styles.running} paper`}>
      <EmblemStone id={session.routineId ?? session.activity} emblem={look.art} color={look.color} size={34} width={64} height={64} />
      <div className={styles.runningText}>
        <span className="t-meta-strong">{t('Session under way')}</span>
        <span className="t-body-strong">{look.title}</span>
      </div>
      <span className={`${styles.runningClock} tabular`}>{formatClockTime(elapsedSeconds(session, now))}</span>
      <Button icon="go" className={styles.bigButton} onClick={() => navigate(paths.session(id))}>
        {t('Resume')}
      </Button>
    </OutlinedBox>
  );
}

function RoutineCard({ routine }: { readonly routine: Routine }) {
  const facts = routineFacts(routine);
  const title = routineTitle(routine);
  return (
    <li className={styles.routineItem}>
      <OutlinedBox kind="card" lift="card" className={`${styles.routine} paper`}>
        <Link to={paths.routine(routine.id)} className={styles.routineMain}>
          <EmblemStone id={routine.id} emblem={routine.art} color={routine.color} size={30} width={56} height={56} />
          <span className={styles.routineText}>
            <span className={`${styles.routineTitle} t-body-strong`}>{title}</span>
            <span className="t-meta">{facts.exercises === 0 ? t('No exercise yet') : `${plural(facts.exercises, 'exercise')} · ${plural(facts.sets, 'set')}`}</span>
          </span>
        </Link>
        <IconButton icon="go" label={t('Start “{routine}”', { routine: title })} className={styles.routineStart} size={28} onClick={() => begin({ routineId: routine.id })} disabled={facts.exercises === 0} />
      </OutlinedBox>
    </li>
  );
}

export function HomeScreen() {
  const now = useMinute();
  const sessions = useSportStore(state => state.sessions);
  const routinesMap = useSportStore(state => state.routines);
  const [activities, setActivities] = useState(false);
  const all = useMemo(() => Object.values(sessions), [sessions]);
  const running = useMemo(() => runningSession(all), [all]);
  const routines = useMemo(() => Object.values(routinesMap).filter(isLiveRoutine).sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0)), [routinesMap]);
  const byId = useMemo(() => routinesById(Object.values(routinesMap)), [routinesMap]);
  const week = useMemo(() => weeklyTotals(all, now, 1)[0]!, [all, now]);
  const recent = useMemo(() => pastSessions(all).slice(0, 3), [all]);
  const book = useBook();
  return (
    <div className={styles.screen}>
      {running ? (
        <Running id={running.id} />
      ) : (
        <section className={styles.start} aria-label={t('Start a session')}>
          <Button icon="go" stretch className={styles.startButton} iconSize={28} onClick={() => begin()}>
            {t('Start a session')}
          </Button>
          <Button kind="text" onClick={() => setActivities(true)}>
            {t('Another activity')}
          </Button>
        </section>
      )}
      <section className={styles.block} aria-labelledby="sport-routines">
        <div className={styles.sectionHead}>
          <h2 id="sport-routines" className={`${styles.sectionTitle} t-section`}>
            {t('Routines')}
          </h2>
          {routines.length > 0 ? (
            <Button kind="text" icon="plus" small onClick={() => navigate(paths.routine(createRoutine('')))}>
              {t('New routine')}
            </Button>
          ) : null}
        </div>
        {routines.length === 0 ? (
          <EmptyState scene="sport" title={t('Your routines')} text={t('The exercises you do together, their sets and weights, started in one press.')}>
            <Button kind="tonal" icon="plus" onClick={() => navigate(paths.routine(createRoutine('')))}>
              {t('Create a routine')}
            </Button>
          </EmptyState>
        ) : (
          <ul className={styles.routines}>
            {routines.map(routine => (
              <RoutineCard key={routine.id} routine={routine} />
            ))}
          </ul>
        )}
      </section>
      {recent.length > 0 ? (
        <section className={styles.block} aria-labelledby="sport-week">
          <div className={styles.sectionHead}>
            <h2 id="sport-week" className={`${styles.sectionTitle} t-section`}>
              {t('Latest sessions')}
            </h2>
            <span className="t-meta tabular">{week.sessions > 0 ? t('This week: {facts}', { facts: `${plural(week.sessions, 'session')} · ${formatLength(week.seconds)}` }) : t('None this week')}</span>
          </div>
          <ul className={styles.sessionRows}>
            {recent.map(session => {
              const look = sessionLook(session, byId);
              return (
                <li key={session.id}>
                  <Link to={paths.session(session.id)} className={styles.sessionRow}>
                    <EmblemStone id={session.routineId ?? session.activity} emblem={look.art} color={look.color} size={22} width={40} height={40} />
                    <span className={styles.sessionText}>
                      <span className="t-body">{look.title}</span>
                      <span className="t-meta">{[formatRelative(session.startedAt, now), ...sessionFacts(session, book, now)].slice(0, 2).join(' · ')}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Link to={paths.history} className={`${styles.more} t-body`}>
            {t('All your sessions')}
          </Link>
        </section>
      ) : null}
      <ActivityPicker
        open={activities}
        onClose={() => setActivities(false)}
        onPick={activity => {
          setActivities(false);
          begin({ activity });
        }}
      />
    </div>
  );
}
