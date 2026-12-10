/**
 * A subject's mark wherever it is listed (the drawer, the chips, search, the bin): the emoji Claude
 * picked for it, so a list of subjects reads at a glance; the newspaper glyph until it has one. A
 * subject at rest (paused, or past its last day) keeps its emoji, receded: its state is said at the
 * row's end, never in place of what it is.
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Subject } from '@unlease/radar/models/subject';
import { AppText, Icon } from '@shared/ui/components';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

export interface SubjectMarkProps {
  readonly subject: Pick<Subject, 'emoji'>;
  /** The slot it fills: 24 in a row, 18 in a chip. */
  readonly size?: number;
  /** The glyph's ink, when it has no emoji yet. */
  readonly color?: string;
  readonly solid?: boolean;
  /** Paused or over: it steps back. */
  readonly recede?: boolean;
}

export const SubjectMark = memo(function SubjectMark({ subject, size = 24, color, solid = false, recede = false }: SubjectMarkProps) {
  const theme = useTheme();
  const box = { width: size, height: size };
  return (
    <View style={[styles.slot, box, recede ? styles.recede : null]} accessible={false} importantForAccessibility="no-hide-descendants">
      {subject.emoji ? (
        // An emoji draws a little larger than its font size: 0.75 of the slot fills it as a glyph does.
        <AppText style={{ fontSize: Math.round(size * 0.75), lineHeight: size }} allowFontScaling={false}>
          {subject.emoji}
        </AppText>
      ) : (
        <Icon name="newspaper" size={size} color={color ?? theme.color.ink} solid={solid} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  slot: { alignItems: 'center', justifyContent: 'center' },
  recede: { opacity: 0.45 },
});
