/**
 * Tasks' import on the phone (the web's `TasksImport`), the four steps every app shares
 * (`core/services/importFlow`), the screen's whole body under its top bar (`ImportScreen`) or a step of
 * the first run (`ImportHost`): Google Takeout's `Tasks.json`, or the `.zip` holding it, chosen; what
 * it holds, each task with what becomes of it; the one choice (bring what is done already); then one
 * batch, its slip taking it all back.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { t } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { IMPORT_WORDS, type ImportStep } from '@unlease/core/services/importFlow';
import type { GlyphName } from '@unlease/design/glyphs';
import { DEFAULT_IMPORT_CHOICES, importCountWords, planGoogleImport, type GoogleList, type TasksImportChoices } from '@unlease/tasks/services/importing';
import { pickGoogleTasks } from '@app/importing';
import { undoImport, writeImport } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { showSnack } from '@shared/app/store/uiStore';
import { AppText, Button, Icon } from '@shared/ui/components';
import { ChoiceSwitch, ImportBlock, ImportCounts, ImportFrame, ImportInstructions, ImportPreview, ImportProgress, ImportReport, ImportSheet, useImportHost, type ImportWizardProps } from '@shared/ui/features/importing/ImportFlow';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';

import type { RootStackParamList } from '../../navigation/types';

/** Ids for a plan only shown: the one written is planned again, with real ones. */
const shownIds = (): (() => string) => {
  let n = 0;
  return () => `shown-${(n += 1)}`;
};

export function TasksImport({ onFlow, onImported }: ImportWizardProps) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { embedded } = useImportHost();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const tasks = useLibraryStore(s => s.tasks);
  const lists = useLibraryStore(s => s.lists);
  const [step, setStep] = useState<ImportStep>('source');
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [read, setRead] = useState<readonly GoogleList[] | null>(null);
  const [choices, setChoices] = useState<TasksImportChoices>(DEFAULT_IMPORT_CHOICES);
  const [report, setReport] = useState<{ readonly imported: string[]; readonly skipped: string[] } | null>(null);
  const [now] = useState(() => Date.now());
  const plan = useMemo(() => (read ? planGoogleImport(read, Object.values(lists), Object.values(tasks), choices, now, shownIds()) : null), [read, lists, tasks, choices, now]);

  const pick = async (): Promise<void> => {
    setReading(true);
    const found = await pickGoogleTasks();
    setReading(false);
    if (found.status === 'cancel') return;
    if (found.status === 'error') {
      setProblem(found.message);
      return;
    }
    setProblem(null);
    setRead(found.lists);
    setReport(null);
    setStep('preview');
    onFlow?.(true);
  };

  const restart = useCallback((): void => {
    setRead(null);
    setReport(null);
    setProblem(null);
    setStep('source');
    onFlow?.(false);
  }, [onFlow]);

  const write = (): void => {
    if (!read) return;
    setStep('import');
    // A frame for the progress, then the batch, planned against the tasks as they are now.
    setTimeout(() => {
      const state = useLibraryStore.getState();
      const final = planGoogleImport(read, Object.values(state.lists), Object.values(state.tasks), choices, Date.now());
      const count = writeImport(final);
      setReport({
        imported: count > 0 ? [plural(count, 'task'), ...(final.counts.lists > 0 ? [plural(final.counts.lists, 'new list', 'new lists')] : [])] : [],
        skipped: [...(final.counts.same > 0 ? [t('{tasks} here already', { tasks: plural(final.counts.same, 'task') })] : []), ...(final.counts.doneLeft > 0 ? [t('{tasks} done left out', { tasks: plural(final.counts.doneLeft, 'task') })] : [])],
      });
      if (count > 0) {
        showSnack(t('{tasks} imported', { tasks: plural(count, 'task') }), { label: t('Undo'), run: () => undoImport(final) }, { tone: 'success' });
        onImported?.();
      }
      onFlow?.(false);
    }, 16);
  };

  if (step === 'source' || !read || !plan) {
    return (
      <ImportFrame step="source" title={t('Your Google Tasks')} lead={t('Your lists and their tasks, subtasks and days, from Google Takeout.')}>
        <ImportSheet title={t('From Google Tasks')}>
          <ImportBlock>
            <ImportInstructions
              steps={[
                t('On a computer, open takeout.google.com, untick everything, then tick “Tasks” alone.'),
                t('Google emails you a .zip archive: download it.'),
                t('Choose the archive here as it is, or the Tasks.json file inside it.'),
              ]}
            />
            <Button label={t('Choose the .zip archive or Tasks.json')} icon="download" busy={reading} onPress={() => void pick()} />
            {problem ? (
              <View style={styles.problem} accessibilityLiveRegion="polite">
                <Icon name="alert" size={20} color={theme.color.danger} />
                <AppText variant="body" color={theme.color.danger} style={styles.flex}>
                  {problem}
                </AppText>
              </View>
            ) : null}
            <AppText variant="meta">{IMPORT_WORDS.private}</AppText>
          </ImportBlock>
        </ImportSheet>
      </ImportFrame>
    );
  }

  if (step === 'preview' || step === 'choices') {
    return (
      <ImportFrame
        step={step}
        title={IMPORT_WORDS.previewTitle}
        lead={IMPORT_WORDS.previewLead}
        onBack={restart}
        back={<Button kind="text" label={t('Back')} onPress={restart} />}
        forward={<Button icon="download" label={plan.counts.tasks > 0 ? t('Import {tasks}', { tasks: plural(plan.counts.tasks, 'task') }) : t('Import')} disabled={plan.counts.tasks === 0} onPress={write} />}
      >
        <ImportSheet>
          <ImportCounts lines={importCountWords(plan, read).map(line => ({ ...line, icon: line.icon as GlyphName }))} />
        </ImportSheet>
        <ImportSheet>
          <ChoiceSwitch title={t('Bring the tasks done already')} meta={t('They go under “Done” in their lists, with the day they were done.')} checked={choices.done} onChange={done => setChoices({ done })} />
        </ImportSheet>
        <ImportPreview entries={plan.entries} />
      </ImportFrame>
    );
  }

  return (
    <ImportFrame step="import" title={report ? IMPORT_WORDS.doneTitle : IMPORT_WORDS.importingTitle} lead={report ? t('Everything that just came in can go again: “Undo” on the message.') : IMPORT_WORDS.importingLead}>
      {report ? (
        <ImportReport imported={report.imported} skipped={report.skipped}>
          <View style={styles.actions}>
            {embedded ? null : <Button label={t('See my tasks')} onPress={() => navigation.navigate('Home')} />}
            <Button kind="text" icon="download" label={IMPORT_WORDS.another} onPress={restart} />
          </View>
        </ImportReport>
      ) : (
        <ImportProgress label={t('Writing the tasks…')} />
      )}
    </ImportFrame>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    flex: { flex: 1 },
    problem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  });
