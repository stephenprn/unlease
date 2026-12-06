/**
 * How due a task that comes back « after » is (Tody's gauge, made calm): a short track filling as the
 * time since it was last done nears its rhythm, in the second ink while calm, the primary once due,
 * Safran once late; never the danger's red, which makes chores a reproach.
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { duenessStep } from '@unlease/tasks/services/repeat';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

function GaugeComponent({ value, width = 56 }: { value: number; width?: number }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const step = duenessStep(value);
  const color = step === 'late' ? theme.color.waiting : step === 'due' ? theme.color.focus : theme.color.inkFaint;
  return (
    <View style={[styles.track, { width }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.fill, { width: Math.max(4, Math.min(1, value) * width), backgroundColor: color }]} />
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    track: { height: 6, borderRadius: 3, backgroundColor: theme.color.track, overflow: 'hidden' },
    fill: { height: 6, borderRadius: 3 },
  });

export const Gauge = memo(GaugeComponent);
