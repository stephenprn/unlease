/**
 * A person's colour: the pigments their tile wears, as pebbles of painted paper (a label's picker,
 * Contacts'), the chosen one ringed in ink and ticked. A radio group: arrows move the choice.
 */
import { memo, useRef, type KeyboardEvent } from 'react';

import { LINE_COLOR_NAMES, LINE_COLORS, type LineColor } from '@unlease/design/colors';
import { pebbleTurn } from '@unlease/design/pebbles';

import { Icon } from '../../components/Icon';
import { PebbleEdge } from '../../components/Outline';
import styles from './accounts.module.css';

/** Grey reads as « no colour »: a person always has one. */
export const PERSON_COLORS: readonly LineColor[] = LINE_COLORS.filter(color => color !== 'grey');

function PersonColorPickerComponent({ value, onChange, label }: { value: string; onChange: (color: LineColor) => void; label: string }) {
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = Math.max(0, PERSON_COLORS.indexOf(value as LineColor));
    const next = PERSON_COLORS[(at + step + PERSON_COLORS.length) % PERSON_COLORS.length]!;
    onChange(next);
    group.current?.querySelector<HTMLButtonElement>(`[data-color='${next}']`)?.focus();
  };
  return (
    <div ref={group} className={styles.swatches} role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {PERSON_COLORS.map((color, index) => {
        const selected = color === value;
        return (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={LINE_COLOR_NAMES[color]}
            data-tip={LINE_COLOR_NAMES[color]}
            data-color={color}
            data-line={color}
            tabIndex={selected || (index === 0 && !PERSON_COLORS.includes(value as LineColor)) ? 0 : -1}
            className={styles.swatch}
            data-pebble-under={pebbleTurn(index + 1)}
            data-still
            onClick={() => onChange(color)}
          >
            <PebbleEdge turn={pebbleTurn(index + 1)} />
            {selected ? <Icon name="check" size={18} /> : null}
          </button>
        );
      })}
    </div>
  );
}

export const PersonColorPicker = memo(PersonColorPickerComponent);
