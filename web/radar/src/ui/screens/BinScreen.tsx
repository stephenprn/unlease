/**
 * Radar's bin: the subjects binned, their briefings with them, each kept a week (then the server
 * tombstones them). A subject restored is searched again on its schedule; « Supprimer définitivement »
 * and « Vider la corbeille » ask first.
 */
import { useMemo, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { formatRelative, plural } from '@unlease/core/services/format';
import { TRASH_RETENTION_DAYS } from '@unlease/radar/models/subject';
import { binnedSubjects } from '@unlease/radar/services/subjects';

import { useMinute } from '@shared/app/hooks/useMinute';
import { showSnack, showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { Confirm } from '@shared/ui/components/Dialog';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { IconButton } from '@shared/ui/components/IconButton';
import { PageHead } from '@shared/ui/navigation/PageHead';
import { deleteForGood, emptyBin, restoreSubject } from '../../app/store/actions';
import { useRadarStore } from '../../app/store/library';
import { SubjectMark } from '../features/SubjectMark';
import styles from '../radar.module.css';

export function BinScreen() {
  const now = useMinute();
  const subjects = useRadarStore(state => state.subjects);
  const binned = useMemo(() => binnedSubjects(Object.values(subjects)), [subjects]);
  const [asking, setAsking] = useState<'all' | string | null>(null);
  const confirm = (): void => {
    if (asking === 'all') {
      const count = emptyBin();
      showSnack(t('Bin emptied: {count}', { count: plural(count, 'subject') }), undefined, { tone: 'success' });
    } else if (asking) {
      deleteForGood(asking);
      showSnack(t('Subject deleted for good'), undefined, { tone: 'success' });
    }
    setAsking(null);
  };
  return (
    <div className={styles.screen}>
      <PageHead title={t('Bin')} action={binned.length > 0 ? { icon: 'broom', label: t('Empty the bin'), onClick: () => setAsking('all') } : undefined} />
      {binned.length > 0 ? (
        <>
          <p className={`${styles.binNotice} t-meta`}>{t('Subjects in the bin are deleted after {days} days, with their summaries.', { days: TRASH_RETENTION_DAYS })}</p>
          <ul className={styles.binList}>
            {binned.map(subject => (
              <li key={subject.id} className={`${styles.binRow} paper`}>
                <SubjectMark subject={subject} size={24} />
                <span className={`${styles.resultText} ${styles.binText}`}>
                  <span className="t-body-strong">{subject.title}</span>
                  <span className="t-meta">{t('Binned {when}', { when: formatRelative(subject.trashedAt ?? now, now) })}</span>
                </span>
                <Button kind="tonal" small icon="restore" onClick={() => showUndo(t('Subject restored'), restoreSubject(subject.id))}>
                  {t('Restore')}
                </Button>
                <IconButton icon="trash" label={t('Delete for good')} shape={2} onClick={() => setAsking(subject.id)} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState scene="trash" title={t('The bin is empty')} text={t('Subjects you bin stay here {days} days, time to change your mind.', { days: TRASH_RETENTION_DAYS })} />
      )}
      <Confirm
        open={asking !== null}
        title={asking === 'all' ? t('Empty the bin?') : t('Delete for good?')}
        message={asking === 'all' ? t('The subjects and their summaries go for good, on every device.') : t('The subject and its summaries go for good, on every device.')}
        confirmLabel={asking === 'all' ? t('Empty') : t('Delete')}
        danger
        onConfirm={confirm}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}
