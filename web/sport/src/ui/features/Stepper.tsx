/**
 * A number set with the thumb, made for the gym floor: its value large in the middle (tabular), a
 * 56 square « − » and « + » either side, the value typed when pressed (as it is shown: « 22,5 », a
 * length « 1:30 » read by `read`). Empty, it shows last time's value faint, which a « + » or « − » starts
 * from. Emptied, it is cleared; typed as nothing it reads, it keeps its value. Arrows step it too.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { t } from '@unlease/core/i18n';
import { readTyped } from '@unlease/sport/services/units';

import { Icon } from '@shared/ui/components/Icon';
import styles from '../sport.module.css';

export interface StepperProps {
  readonly label: string;
  /** The value in the unit shown, or null. */
  readonly value: number | null;
  /** What an empty one shows faint, and steps from (last time's). */
  readonly hint?: number | null;
  readonly step: number;
  readonly unit?: string;
  readonly format: (value: number) => string;
  readonly onChange: (value: number | null) => void;
  /** Whole numbers only (reps, a level). */
  readonly whole?: boolean;
  /** How a value typed reads: a plain number by default (the field opens on the value as shown). */
  readonly read?: (text: string) => number | null;
}

export function Stepper({ label, value, hint = null, step, unit, format, onChange, whole, read = readTyped }: StepperProps) {
  const id = useId();
  const [typing, setTyping] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (typing !== null) input.current?.select();
  }, [typing]);
  const base = value ?? hint ?? 0;
  const move = (by: number): void => {
    const next = Math.max(0, Math.round((base + by) * 1000) / 1000);
    onChange(whole ? Math.round(next) : next);
  };
  const commit = (): void => {
    if (typing === null) return;
    setTyping(null);
    if (!typing.trim()) return onChange(null);
    const typed = read(typing);
    if (typed !== null) onChange(whole ? Math.round(typed) : typed);
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') commit();
    else if (event.key === 'Escape') setTyping(null);
  };
  const shown = value !== null ? format(value) : hint !== null ? format(hint) : '–';
  return (
    <div className={styles.stepper} role="group" aria-labelledby={id}>
      <span id={id} className={`${styles.stepperLabel} t-meta`}>
        {label}
        {unit ? <span className={styles.stepperUnit}> · {unit}</span> : null}
      </span>
      <div className={styles.stepperRow}>
        <button type="button" className={styles.stepperButton} onClick={() => move(-step)} aria-label={t('{what} minus {step}', { what: label, step: format(step) })} disabled={base <= 0}>
          <Icon name="minus" size={28} />
        </button>
        {typing !== null ? (
          <input
            ref={input}
            className={`${styles.stepperInput} tabular`}
            value={typing}
            inputMode="decimal"
            aria-label={label}
            onChange={event => setTyping(event.target.value)}
            onBlur={commit}
            onKeyDown={onKey}
          />
        ) : (
          <button type="button" className={`${styles.stepperValue} tabular`} data-hint={value === null && hint !== null ? '' : undefined} onClick={() => setTyping(value !== null ? format(value) : '')} aria-label={t('{what}: {value}, type another', { what: label, value: shown })}>
            {shown}
          </button>
        )}
        <button type="button" className={styles.stepperButton} onClick={() => move(step)} aria-label={t('{what} plus {step}', { what: label, step: format(step) })}>
          <Icon name="plus" size={28} />
        </button>
      </div>
    </div>
  );
}
