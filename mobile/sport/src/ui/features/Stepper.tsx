/**
 * A number set with the thumb, made for the gym floor (the web's `Stepper`): its value large in the
 * middle (tabular), « − » and « + » at the ends of a track, each 56 across; the value pressed is
 * typed (as it is shown: « 22,5 », a length « 1:30 » read by `read`). Empty, it shows last time's value faint,
 * which « − » and « + » start from. Emptied, it is cleared; typed as nothing it reads, it keeps its value.
 */
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { SHAPES } from '@unlease/design/shapes';
import { readTyped } from '@unlease/sport/services/units';
import { AppText, Icon, Organic, Tappable } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

export interface StepperProps {
  readonly label: string;
  readonly value: number | null;
  readonly hint?: number | null;
  readonly step: number;
  readonly unit?: string;
  readonly format: (value: number) => string;
  readonly onChange: (value: number | null) => void;
  readonly whole?: boolean;
  /** How a value typed reads: a plain number by default (the field opens on the value as shown). */
  readonly read?: (text: string) => number | null;
}

export function Stepper({ label, value, hint = null, step, unit, format, onChange, whole, read = readTyped }: StepperProps) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [typing, setTyping] = useState<string | null>(null);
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
  const shown = value !== null ? format(value) : hint !== null ? format(hint) : '–';
  return (
    <View style={styles.stepper} accessibilityRole="adjustable" accessibilityLabel={label}>
      <AppText variant="metaStrong">
        {label}
        {unit ? <AppText variant="meta" color={theme.color.inkFaint}>{` · ${unit}`}</AppText> : null}
      </AppText>
      <Organic style={styles.track}>
        <Tappable accessibilityLabel={t('{what} minus {step}', { what: label, step: format(step) })} onPress={() => move(-step)} disabled={base <= 0} style={styles.end}>
          <Icon name="minus" size={28} color={base <= 0 ? theme.color.inkFaint : theme.color.onActionContainer} />
        </Tappable>
        {typing !== null ? (
          <TextInput
            autoFocus
            value={typing}
            onChangeText={setTyping}
            onBlur={commit}
            onSubmitEditing={commit}
            keyboardType="decimal-pad"
            selectTextOnFocus
            accessibilityLabel={label}
            style={[styles.value, styles.input]}
          />
        ) : (
          <Tappable accessibilityLabel={t('{what}: {value}, type another', { what: label, value: shown })} onPress={() => setTyping(value !== null ? format(value) : '')} style={styles.middle} noTint>
            <AppText variant="display" color={value === null && hint !== null ? theme.color.inkFaint : theme.color.ink} style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
              {shown}
            </AppText>
          </Tappable>
        )}
        <Tappable accessibilityLabel={t('{what} plus {step}', { what: label, step: format(step) })} onPress={() => move(step)} style={styles.end}>
          <Icon name="plus" size={28} color={theme.color.onActionContainer} />
        </Tappable>
      </Organic>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    stepper: { gap: 6, flex: 1, minWidth: 0 },
    track: { flexDirection: 'row', alignItems: 'center', padding: 4, gap: 4, backgroundColor: theme.color.track, ...corners(SHAPES.track) },
    end: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.actionContainer, ...corners(SHAPES.button) },
    middle: { flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' },
    value: { fontSize: 32, lineHeight: 38, fontVariant: ['tabular-nums'], textAlign: 'center' },
    input: { flex: 1, height: 56, color: theme.color.ink, backgroundColor: theme.color.fieldVeil, fontFamily: 'Signika-SemiBold', padding: 0, ...corners(SHAPES.field) },
  });
}
