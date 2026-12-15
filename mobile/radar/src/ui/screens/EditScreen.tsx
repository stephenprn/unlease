/**
 * A subject's form on the phone, a full-screen dialog (× at the top bar's start, « Enregistrer » at
 * its foot): what to follow (the keyboard up for a new one), how often Claude searches it (what that
 * costs a month), whether its news rings and at what hour (the default, or its own), the last day it
 * is followed. Choices open sheets of rows; leaving with changes asks first.
 */
import React, { useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { regionMonthFirst, settleDate, typeDate } from '@unlease/core/services/dateTyping';
import { isClaudeModel } from '@unlease/core/sync/settings';
import { SUBJECT_LIMITS, type RefreshRate } from '@unlease/radar/models/subject';
import { HALF_HOURS, readTypedDay, typedDayOf } from '@unlease/radar/services/days';
import { costLine, RATE_CHOICES, RATE_NAMES } from '@unlease/radar/services/words';
import { createSubject, saveSubject, type SubjectDraft } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { selectModel, useSettingsStore } from '@shared/app/store/settingsStore';
import { useServerFeature } from '@shared/app/hooks/useServerFeature';
import { showSnack } from '@shared/app/store/uiStore';
import { Button, EdgeScrollView, FormFoot, Ground, Icon, ListRow, PickerField, Sheet, SheetScroll, TextField, TopBar, useUnsaved } from '@shared/ui/components';
import { SwitchRow } from '@shared/ui/features/appearance/SwitchRow';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import type { ScreenProps } from '../navigation/types';

const blank: SubjectDraft = { title: '', every: 'day', notifyAt: null, notify: true, endsOn: null };

export function EditScreen({ navigation, route }: ScreenProps<'Edit'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const id = route.params?.id ?? null;
  const subject = useLibraryStore(s => (id ? s.subjects[id] : undefined));
  const defaultHour = useLibraryStore(s => s.settings.notifyAt);
  const model = useSettingsStore(selectModel);
  const claude = useServerFeature('claude');
  const [initial] = useState<SubjectDraft>(() => (subject ? { title: subject.title, every: subject.every, notifyAt: subject.notifyAt, notify: subject.notify, endsOn: subject.endsOn } : blank));
  const [draft, setDraft] = useState(initial);
  // Dates in the order the phone's region writes them, as the web does.
  const [first] = useState(regionMonthFirst);
  const [endText, setEndText] = useState(initial.endsOn ? typedDayOf(initial.endsOn, first) : '');
  const [sent, setSent] = useState(false);
  const [sheet, setSheet] = useState<'every' | 'hour' | null>(null);
  const set = (patch: Partial<SubjectDraft>): void => setDraft(current => ({ ...current, ...patch }));
  const endsOn = endText.trim() ? readTypedDay(endText, first) : null;
  const titleProblem = draft.title.trim() ? null : t('Type what you want to follow.');
  const endProblem = endText.trim() && endsOn === null ? (first ? t('A date like 07/19/2026.') : t('A date like 19/07/2026.')) : null;
  const dirty = JSON.stringify({ ...draft, endText }) !== JSON.stringify({ ...initial, endText: initial.endsOn ? typedDayOf(initial.endsOn, first) : '' });
  const unsaved = useUnsaved(dirty);
  const close = (): void => navigation.goBack();

  const save = (): void => {
    setSent(true);
    if (titleProblem || endProblem) return;
    unsaved.saved();
    const ready: SubjectDraft = { ...draft, endsOn };
    if (subject) {
      saveSubject(subject.id, ready);
      navigation.goBack();
      showSnack(t('Subject saved'), undefined, { tone: 'success' });
    } else {
      const made = createSubject(ready);
      navigation.navigate('Home', { subjectId: made });
      showSnack(claude ? t('Claude is searching; the news shows here in a minute or two.') : t('Subject saved'), undefined, { tone: 'success' });
    }
  };

  const hourShown = draft.notifyAt ?? t('The default hour ({hour})', { hour: defaultHour });
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={subject ? t('Edit the subject') : t('Follow a subject')} onBack={unsaved.guard(close)} closes />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TextField
            label={t('Subject')}
            value={draft.title}
            onChangeText={title => set({ title })}
            maxLength={SUBJECT_LIMITS.title}
            autoFocus={!subject}
            returnKeyType="done"
            help={t('As you would search for it: “Pixel 11 GrapheneOS”, “Euro 2026”, “electricity prices in France”.')}
            error={sent ? titleProblem : null}
          />
          <PickerField
            label={t('Searched')}
            value={RATE_NAMES[draft.every]}
            onPress={() => setSheet('every')}
            help={model && isClaudeModel(model) ? t('{cost}, from your Claude budget.', { cost: costLine(draft.every, model) }) : undefined}
          />
          <SwitchRow icon="bell" title={t('Notify me')} supporting={t('When a search finds something new; never for a quiet day.')} value={draft.notify} onChange={notify => set({ notify })} />
          {draft.notify && draft.every !== 'manual' ? <PickerField label={t('At')} value={hourShown} onPress={() => setSheet('hour')} /> : null}
          <TextField
            label={t('Follow until')}
            optional
            value={endText}
            onChangeText={text => setEndText(before => typeDate(before, text, first ? 'monthFirst' : 'dayFirst'))}
            onBlur={() => setEndText(before => settleDate(before))}
            keyboardType="number-pad"
            help={first ? t('MM/DD/YYYY: after this day it is no longer searched, as after a final.') : t('DD/MM/YYYY: after this day it is no longer searched, as after a final.')}
            error={sent ? endProblem : null}
          />
        </EdgeScrollView>
        <FormFoot screen>
          <Button kind="text" label={t('Cancel')} onPress={unsaved.guard(close)} />
          <Button icon={subject ? 'check' : 'plus'} label={subject ? t('Save') : t('Follow')} onPress={save} />
        </FormFoot>
      </KeyboardAvoidingView>
      <Sheet visible={sheet === 'every'} onDismiss={() => setSheet(null)} title={t('Searched')}>
        <SheetScroll contentContainerStyle={styles.sheet}>
          {RATE_CHOICES.map((rate: RefreshRate) => (
            <ListRow
              key={rate}
              title={RATE_NAMES[rate]}
              supporting={model && isClaudeModel(model) ? costLine(rate, model) : undefined}
              leading={<Icon name={rate === draft.every ? 'check' : 'refresh'} size={24} color={rate === draft.every ? theme.color.focus : theme.color.inkMuted} />}
              accessibilityState={{ selected: rate === draft.every }}
              onPress={() => {
                set({ every: rate });
                setSheet(null);
              }}
            />
          ))}
        </SheetScroll>
      </Sheet>
      <Sheet visible={sheet === 'hour'} onDismiss={() => setSheet(null)} title={t('At')} tall>
        <SheetScroll contentContainerStyle={styles.sheet}>
          {[null, ...HALF_HOURS].map(hour => {
            const on = draft.notifyAt === hour;
            return (
              <ListRow
                key={hour ?? 'default'}
                title={hour ?? t('The default hour ({hour})', { hour: defaultHour })}
                leading={<Icon name={on ? 'check' : 'clock'} size={24} color={on ? theme.color.focus : theme.color.inkMuted} />}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  set({ notifyAt: hour });
                  setSheet(null);
                }}
              />
            );
          })}
        </SheetScroll>
      </Sheet>
      {unsaved.dialog}
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    fill: { flex: 1 },
    content: { padding: 16, paddingBottom: 32, gap: 16 },
    sheet: { paddingHorizontal: 8, paddingBottom: 24, gap: 4 },
  });
