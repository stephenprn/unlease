/**
 * habits-garden's button: filled terracotta for the one primary action on a surface, matcha wash
 * for a secondary one, deep terracotta text for a tertiary one; danger takes the mirrored shape,
 * filled or as text in the danger ink (a tertiary action that destroys).
 * Disabled, it sinks to a well with its label in the second ink, never a faded pigment; busy keeps
 * its colours and spins. A control everyone reads from its glyph alone (play, pause, reset, a lap,
 * stop) drops its words (`iconOnly`): the glyph larger and in its solid form where it has one (an
 * outlined pause reads as two zeros), its label kept for TalkBack.
 */
import React, { memo } from 'react';
import { ActivityIndicator, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import type { GlyphName } from '@unlease/design/glyphs';
import { SHAPES } from '@unlease/design/shapes';

import { corners } from '../theme/shape';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { Tappable } from './Tappable';

export interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly kind?: 'filled' | 'tonal' | 'text' | 'danger' | 'dangerText';
  readonly icon?: GlyphName;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  /** 32 high, as the web's small button, beside a line of text; its touch target stays 48. */
  readonly small?: boolean;
  /** The one press a screen is for, read from arm's length (Sport's « Commencer une séance », « Série faite »): its words at the title's size, its glyph 24. */
  readonly large?: boolean;
  /** The glyph alone, its label only spoken: for what the world reads at a glance (play, pause, reset). */
  readonly iconOnly?: boolean;
  /** The glyph's size alone (24 by default; 32 on a 64-high button). */
  readonly iconSize?: number;
  /** What a screen reader says when the label alone is short of it (« Suivante »: « Étape suivante »). */
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
}

// Fitted to the button's 48, so its rounded ends never meet into a capsule.
const SHAPE = corners(SHAPES.button);

function ButtonComponent({ label, onPress, kind = 'filled', icon, disabled, busy, small, large, iconOnly, iconSize = 24, accessibilityLabel, style }: ButtonProps) {
  const theme = useTheme();
  const c = theme.color;
  const off = !!disabled && !busy;
  const text = kind === 'text' || kind === 'dangerText';
  const fill = text ? 'transparent' : off ? c.paperHigh : kind === 'filled' ? c.action : kind === 'tonal' ? c.actionContainer : c.danger;
  const ink = off ? c.inkMuted : kind === 'filled' ? c.onAction : kind === 'tonal' ? c.onActionContainer : kind === 'danger' ? c.onDanger : kind === 'dangerText' ? c.danger : c.link;
  const inactive = disabled || busy;
  const filled = kind === 'filled' || kind === 'danger';
  const bare = !!iconOnly && !!icon;
  return (
    <Tappable
      onPress={onPress}
      disabled={inactive}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      onFill={filled}
      ownDisabled
      hitSlop={small ? 8 : undefined}
      style={[styles.button, SHAPE, { backgroundColor: fill }, text ? styles.text : null, small ? styles.small : null, bare ? styles.bare : null, style]}
    >
      {/* A filled button's glyph stands on its own colour: no paper behind it. */}
      {busy ? <ActivityIndicator size="small" color={ink} /> : icon ? <Icon name={icon} size={bare ? iconSize : large ? 24 : 18} color={ink} solid={bare} /> : null}
      {bare ? null : (
        <AppText variant={large ? 'title' : 'label'} color={ink}>
          {label}
        </AppText>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 48, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'flex-start' },
  text: { paddingHorizontal: 14 },
  small: { minHeight: 32, paddingHorizontal: 14 },
  // The glyph alone: never narrower than its own height's target.
  bare: { minWidth: 56, paddingHorizontal: 16 },
});

export const Button = memo(ButtonComponent);
