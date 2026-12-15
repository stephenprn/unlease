/**
 * Sport's bin: the sessions and routines put there, each restored with a press, emptied after a week
 * by the server, or at once with « Vider la corbeille ».
 */
import { useMemo, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { formatDay } from '@unlease/core/services/format';
import { routinesById, sessionLook } from '@unlease/sport/services/history';
import { routineTitle } from '@unlease/sport/services/routines';

import { useMinute } from '@shared/app/hooks/useMinute';
import { Button } from '@shared/ui/components/Button';
import { Confirm } from '@shared/ui/components/Dialog';
import { EmblemStone } from '@shared/ui/components/Emblem';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { emptyBin, restoreRoutine, restoreSession } from '../../app/store/actions';
import { useSportStore } from '../../app/store/library';
import styles from '../sport.module.css';

export function BinScreen() {
  const now = useMinute();
  const sessions = useSportStore(state => state.sessions);
  const routines = useSportStore(state => state.routines);
  const [asking, setAsking] = useState(false);
  const byId = useMemo(() => routinesById(Object.values(routines)), [routines]);
  const binnedSessions = Object.values(sessions).filter(session => session.trashedAt !== null && session.deletedAt === null);
  const binnedRoutines = Object.values(routines).filter(routine => routine.trashedAt !== null && routine.deletedAt === null);
  const empty = binnedSessions.length + binnedRoutines.length === 0;
  return (
    <div className={styles.screen}>
      <header className={styles.pageHead}>
        <h1 className={`${styles.pageTitle} t-display`}>{t('Bin')}</h1>
        {empty ? null : (
          <Button kind="dangerText" icon="trash" onClick={() => setAsking(true)}>
            {t('Empty the bin')}
          </Button>
        )}
      </header>
      {empty ? (
        <EmptyState scene="trash" title={t('The bin is empty')} text={t('Sessions and routines deleted stay here a week.')} />
      ) : (
        <ul className={styles.sessionRows}>
          {binnedRoutines.map(routine => (
            <li key={routine.id} className={styles.binRow}>
              <EmblemStone id={routine.id} emblem={routine.art} color={routine.color} size={22} width={40} height={40} />
              <span className={styles.sessionText}>
                <span className="t-body">{routineTitle(routine)}</span>
                <span className="t-meta">{t('Routine')}</span>
              </span>
              <Button kind="text" icon="restore" small onClick={() => restoreRoutine(routine.id)}>
                {t('Restore')}
              </Button>
            </li>
          ))}
          {binnedSessions.map(session => {
            const look = sessionLook(session, byId);
            return (
              <li key={session.id} className={styles.binRow}>
                <EmblemStone id={session.routineId ?? session.activity} emblem={look.art} color={look.color} size={22} width={40} height={40} />
                <span className={styles.sessionText}>
                  <span className="t-body">{look.title}</span>
                  <span className="t-meta">{formatDay(session.startedAt, now)}</span>
                </span>
                <Button kind="text" icon="restore" small onClick={() => restoreSession(session.id)}>
                  {t('Restore')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Confirm
        open={asking}
        title={t('Empty the bin?')}
        message={t('What is in it is deleted for good, on every device.')}
        confirmLabel={t('Empty the bin')}
        danger
        onConfirm={() => {
          emptyBin();
          setAsking(false);
        }}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}
