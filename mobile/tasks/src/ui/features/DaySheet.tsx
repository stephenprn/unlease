/**
 * A day picked in a sheet: today, tomorrow and the days of the week ahead by name, or one typed
 * (DD/MM/YYYY); « Sans date » when the day can be taken away. The task's form, « Lui donner une date »
 * and « Un autre jour » at a review share it.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { settleDate, typeDate } from '@unlease/core/services/dateTyping';
import type { Day } from '@unlease/tasks/models/task';
import { addDays, readTypedDay, todayOf } from '@unlease/tasks/services/days';
import { Button, Icon, ListRow, Sheet, SheetScroll, TextField } from '@shared/ui/components';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { dayName } from './words';

export interface DaySheetProps {
  readonly visible: boolean;
  readonly title: string;
  readonly value?: Day | null;
  /** The first day offered (tomorrow for « Un autre jour »); today by default. */
  readonly from?: Day;
  readonly onPick: (day: Day) => void;
  /** « Sans date », when the day can be taken away. */
  readonly onClear?: () => void;
  readonly onDismiss: () => void;
}

export function DaySheet({ visible, title, value = null, from, onPick, onClear, onDismiss }: DaySheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = Date.now();
  const first = from ?? todayOf(now);
  const days = Array.from({ length: 7 }, (_, index) => addDays(first, index));
  const [typed, setTyped] = useState('');
  const read = typed.trim() ? readTypedDay(typed, false) : null;
  const pick = (day: Day): void => {
    setTyped('');
    onPick(day);
  };
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title={title} tall keepsKeyboard>
      <SheetScroll contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled">
        {days.map(day => (
          <ListRow
            key={day}
            title={dayName(day, now)}
            leading={<Icon name={day === value ? 'check' : 'calendar'} size={24} color={day === value ? theme.color.focus : theme.color.inkMuted} />}
            accessibilityState={{ selected: day === value }}
            onPress={() => pick(day)}
          />
        ))}
        <View style={styles.typed}>
          <TextField
            label={t('Another day')}
            value={typed}
            onChangeText={text => setTyped(before => typeDate(before, text))}
            onBlur={() => setTyped(before => settleDate(before))}
            keyboardType="number-pad"
            help={t('DD/MM/YYYY')}
            error={typed.length >= 10 && !read ? t('A date like 19/07/2026.') : null}
          />
          {read ? <Button kind="tonal" icon="check" label={dayName(read, now)} onPress={() => pick(read)} /> : null}
        </View>
        {onClear ? <ListRow title={t('No date')} icon="close" onPress={onClear} /> : null}
      </SheetScroll>
    </Sheet>
  );
}

const makeStyles = (_theme: Theme) =>
  StyleSheet.create({
    sheet: { paddingHorizontal: 8, paddingBottom: 24, gap: 4 },
    typed: { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  });
