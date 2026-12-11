/**
 * A phone-sized window (under 720px) draws Tasks as the phone app does: its rows on the ground rather
 * than on a sheet of paper, its heads, folds and forms in the phone's order. From 720px the web keeps
 * its own layout.
 */
import type { ReactNode } from 'react';

import { OutlinedBox } from '@shared/ui/components/Outline';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import styles from '../tasks.module.css';

export const useNarrow = (): boolean => useMedia(NARROW);

/** Outside React (a module's `isHome`, read while the shell renders, which follows the same query). */
export const isNarrow = (): boolean => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(NARROW).matches;

/** A list's rows: on one sheet of paper from 720px, on the ground under it, as the phone lists them. */
export function RowSheet({ label, children }: { label?: string; children: ReactNode }) {
  const narrow = useNarrow();
  if (narrow) {
    return (
      <ul className={`${styles.rows} ${styles.groundRows}`} aria-label={label}>
        {children}
      </ul>
    );
  }
  return (
    <OutlinedBox kind="panel" className={`${styles.sheet} paper`}>
      <ul className={styles.rows} aria-label={label}>
        {children}
      </ul>
    </OutlinedBox>
  );
}
