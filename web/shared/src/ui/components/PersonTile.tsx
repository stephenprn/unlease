/**
 * A person of the server: their initials on a tile of their pigment's wash (text never lies on the
 * pebble), as Contacts draws a face without a photo. It lies on its own pebble, bare at rest: a
 * pointer over a face tints it (as an icon button's), and the chosen one (the sign-in's faces) fills
 * it with the primary's wash, the one organic form marking what is chosen.
 */
import { memo } from 'react';

import { initialsOf, type Person } from '@unlease/core/sync/accounts';
import { isLineColor } from '@unlease/design/colors';
import { pebbleTurnOf } from '@unlease/design/pebbles';

import styles from './person.module.css';

function PersonTileComponent({ person, size = 40, chosen = false, bare = false, className }: { person: Pick<Person, 'id' | 'name' | 'color'>; size?: number; chosen?: boolean; bare?: boolean; className?: string }) {
  const letters = initialsOf(person.name);
  // Bare: the tile alone, without its pebble's room (faces side by side).
  if (bare) {
    return (
      <span className={`${styles.tile} ${className ?? ''}`} data-line={isLineColor(person.color) ? person.color : 'grey'} style={{ width: size, height: size, fontSize: Math.round(size * (letters.length > 1 ? 0.38 : 0.44)) }} aria-hidden="true">
        {letters}
      </span>
    );
  }
  return (
    <span className={styles.slot} data-chosen={chosen || undefined} data-pebble-under={pebbleTurnOf(person.id)} style={{ width: Math.round(size * 1.6), height: Math.round(size * 1.4) }} aria-hidden="true">
      <span className={styles.tile} data-line={isLineColor(person.color) ? person.color : 'grey'} style={{ width: size, height: size, fontSize: Math.round(size * (letters.length > 1 ? 0.38 : 0.44)) }}>
        {letters}
      </span>
    </span>
  );
}

export const PersonTile = memo(PersonTileComponent);
