/**
 * Picking a day, dropped from what opened it (a sheet under 720px): today, tomorrow, the next days of
 * the week by name, « Sans date » when a task may have none, and a typed date for anything further
 * (« 12/01/2027 », in the browser's order). A pick closes it.
 */
import { useId, useRef, useState, type RefObject } from 'react';

import { t } from '@unlease/core/i18n';
import { dateShown } from '@unlease/core/services/dates';
import { settleDate, typeDate } from '@unlease/core/services/dateTyping';
import { dateRun } from '@unlease/core/services/richText';
import { addDays } from '@unlease/tasks/services/days';

import { Icon } from '@shared/ui/components/Icon';
import { Popover } from '@shared/ui/components/Popover';
import { TextField } from '@shared/ui/components/TextField';
import { monthFirst, readTypedDay, typedDayOf } from './typedDay';
import styles from '../tasks.module.css';

export interface DayPickerProps {
  readonly open: boolean;
  readonly anchor: RefObject<HTMLElement | null>;
  readonly day: string | null;
  readonly today: string;
  readonly now: number;
  /** Offers « Sans date » (null). */
  readonly none?: boolean;
  readonly label?: string;
  readonly onPick: (day: string | null) => void;
  readonly onDismiss: () => void;
}

export function DayPicker({ open, anchor, day, today, now, none = false, label, onPick, onDismiss }: DayPickerProps) {
  const [first] = useState(monthFirst);
  const [typed, setTyped] = useState(() => (day ? typedDayOf(day, first) : ''));
  const typedId = useId();
  const field = useRef<HTMLInputElement>(null);
  const days = [0, 1, 2, 3, 4, 5, 6].map(offset => addDays(today, offset));
  const read = readTypedDay(typed, first);
  const choose = (picked: string | null): void => {
    setTyped(picked ? typedDayOf(picked, first) : '');
    onPick(picked);
  };
  return (
    <Popover open={open} anchor={anchor} onDismiss={onDismiss} label={label ?? t('Pick a day')} rows width={300}>
      <ul className={styles.dayChoices} role="listbox" aria-label={label ?? t('Pick a day')}>
        {days.map(each => (
          <li key={each}>
            <button type="button" role="option" aria-selected={each === day} className={`${styles.dayChoice} t-body`} onClick={() => choose(each)}>
              <Icon name={each === today ? 'today' : 'calendar'} size={20} />
              <span className={styles.dayChoiceName}>{dateShown(dateRun(each)!, now)}</span>
              {each === day ? <Icon name="check" size={20} /> : null}
            </button>
          </li>
        ))}
        {none ? (
          <li>
            <button type="button" role="option" aria-selected={day === null} className={`${styles.dayChoice} t-body`} onClick={() => choose(null)}>
              <Icon name="close" size={20} />
              <span className={styles.dayChoiceName}>{t('No date')}</span>
              {day === null ? <Icon name="check" size={20} /> : null}
            </button>
          </li>
        ) : null}
      </ul>
      <form
        className={styles.dayTyped}
        onSubmit={event => {
          event.preventDefault();
          if (read) choose(read);
        }}
      >
        <TextField
          label={t('Another day')}
          kind="number"
          name={typedId}
          value={typed}
          onChange={text => setTyped(before => typeDate(before, text, first ? 'monthFirst' : 'dayFirst'))}
          onBlur={() => setTyped(before => settleDate(before))}
          inputMode="numeric"
          enterKeyHint="done"
          help={read ? dateShown(dateRun(read)!, now) : first ? t('MM/DD/YYYY, then Enter.') : t('DD/MM/YYYY, then Enter.')}
          ariaLabel={t('Another day')}
        />
        <input ref={field} type="submit" hidden />
      </form>
    </Popover>
  );
}
