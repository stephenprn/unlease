/**
 * Adding a task in one line, as Todoist's quick add: what is typed at its end is read as the task's
 * day and time (« demain 9h », « le 1/12 »), its rhythm (« tous les lundis », « tous les 7 jours
 * après »), its star (« * ») and its list (« #courses »), shown under the field before Enter saves it. Enter adds and keeps
 * the field for the next one; Escape clears it.
 */
import { useId, useMemo, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { dateShown } from '@unlease/core/services/dates';
import { dateRun } from '@unlease/core/services/richText';
import { readQuickTask } from '@unlease/tasks/services/quickAdd';
import { findList, listTitle } from '@unlease/tasks/services/lists';
import { repeatWords } from '@unlease/tasks/services/repeat';

import { useMinute } from '@shared/app/hooks/useMinute';
import { Icon } from '@shared/ui/components/Icon';
import { quickAdd } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';
import styles from '../tasks.module.css';

export function QuickAdd({ listId, today, placeholder, onAdded, onTyped }: { listId: string; today: boolean; placeholder: string; onAdded?: (id: string) => void; onTyped?: (typed: string) => void }) {
  const now = useMinute();
  const [typed, setTyped] = useState('');
  const hintId = useId();
  const lists = useTasksStore(state => state.lists);
  const read = useMemo(() => readQuickTask(typed, now), [typed, now]);
  const into = read.list ? findList(Object.values(lists), read.list) : null;
  const found: string[] = [];
  if (read.due) {
    const run = dateRun(read.due, read.time);
    if (run) found.push(dateShown(run, now));
  }
  if (read.repeat) found.push(repeatWords(read.repeat));
  if (read.starred) found.push(t('Starred'));
  if (into) found.push(t('in “{list}”', { list: listTitle(into) }));
  const add = (): void => {
    const id = quickAdd(typed, listId, today);
    if (!id) return;
    setTyped('');
    onTyped?.('');
    onAdded?.(id);
  };
  return (
    <div className={styles.quick}>
      <label className={styles.quickField}>
        <Icon name="plus" size={22} />
        <input
          className={`${styles.quickInput} t-body`}
          value={typed}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-describedby={found.length > 0 ? hintId : undefined}
          enterKeyHint="done"
          maxLength={1000}
          onChange={event => {
            setTyped(event.target.value);
            onTyped?.(event.target.value);
          }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              add();
            } else if (event.key === 'Escape' && typed) {
              event.preventDefault();
              event.stopPropagation();
              setTyped('');
              onTyped?.('');
            }
          }}
        />
      </label>
      {found.length > 0 && read.title ? (
        <p id={hintId} className={`${styles.quickFound} t-meta`} aria-live="polite">
          <Icon name="sparkle" size={14} />
          {t('“{title}”, {found}', { title: read.title, found: found.join(' · ') })}
        </p>
      ) : null}
    </div>
  );
}
