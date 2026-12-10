/**
 * A subject's mark wherever it is listed (the navigation, the chips, search, the bin): the emoji
 * Claude picked for it, so a list of subjects reads at a glance; the newspaper glyph until it has
 * one. A subject at rest (paused, or past its last day) keeps its emoji, receded: its state is said
 * at the row's end, never in place of what it is.
 */
import type { Subject } from '@unlease/radar/models/subject';
import { Icon } from '@shared/ui/components/Icon';
import styles from '../radar.module.css';

export function SubjectMark({ subject, size = 22, recede = false }: { subject: Pick<Subject, 'emoji'>; size?: 20 | 22 | 24; recede?: boolean }) {
  return (
    <span className={styles.subjectMark} data-size={size} data-recede={recede || undefined} aria-hidden>
      {subject.emoji ? <span className={styles.subjectEmoji}>{subject.emoji}</span> : <Icon name="newspaper" size={size} />}
    </span>
  );
}
