/**
 * A person of the server (the web's `PersonTile`): their initials on a tile of their pigment's wash
 * (text never lies on the pebble), as Contacts draws a face without a photo, its corner a frame's
 * capped at 0.3 of the side. It lies on its own pebble, bare at rest; the chosen one (the sign-in's
 * faces) fills it with the primary's wash, the one organic form marking what is chosen.
 */
import React, { memo } from 'react';
import { StyleSheet } from 'react-native';

import { initialsOf, type Person } from '@unlease/core/sync/accounts';
import { isLineColor } from '@unlease/design/colors';
import { pebbleTurnOf } from '@unlease/design/pebbles';
import { RADII } from '@unlease/design/shapes';

import { corners } from '../theme/shape';
import { useTheme } from '../theme/ThemeProvider';
import { fontFamily } from '../theme/typography';
import { AppText } from './AppText';
import { Organic } from './Organic';

function PersonTileComponent({ person, size = 40, chosen = false }: { person: Pick<Person, 'id' | 'name' | 'color'>; size?: number; chosen?: boolean }) {
  const theme = useTheme();
  const letters = initialsOf(person.name);
  const swatch = theme.line[isLineColor(person.color) ? person.color : 'grey'];
  const radius = Math.min(RADII.frame, size * 0.3);
  const type = { color: swatch.text, fontFamily: fontFamily(theme, 'SemiBold'), fontSize: Math.round(size * (letters.length > 1 ? 0.38 : 0.44)), lineHeight: Math.round(size * 0.5) };
  return (
    <Organic
      pebble={pebbleTurnOf(person.id)}
      style={[styles.slot, { width: Math.round(size * 1.6), height: Math.round(size * 1.4) }, chosen ? { backgroundColor: theme.color.actionContainer } : null]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Organic style={[styles.tile, { width: size, height: size, backgroundColor: swatch.tint, borderColor: theme.color.hairline }, corners([radius, radius, radius, radius])]}>
        <AppText style={type}>{letters}</AppText>
      </Organic>
    </Organic>
  );
}

const styles = StyleSheet.create({
  slot: { alignItems: 'center', justifyContent: 'center' },
  tile: { alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
});

export const PersonTile = memo(PersonTileComponent);
