/**
 * Tasks' import (`AppModule.importer`, the shell's `/tasks/settings/import` and the first run's step),
 * the four steps every app shares (`core/services/importFlow`): Google Takeout's `Tasks.json` (or the
 * `.zip` holding it) picked or dropped; what it holds, each task with what becomes of it; the one
 * choice (bring what is done already); then one batch, its slip taking it all back.
 */
import { useMemo, useState } from 'react';
import { unzipSync } from 'fflate';

import { t } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { IMPORT_WORDS, type ImportStep } from '@unlease/core/services/importFlow';
import { DEFAULT_IMPORT_CHOICES, importCountWords, planGoogleImport, readGoogleTasks, type GoogleList, type TasksImportChoices } from '@unlease/tasks/services/importing';
import type { GlyphName } from '@unlease/design/glyphs';

import { showUndo } from '@shared/app/store/ui';
import { writeLocal } from '@shared/app/store/records';
import { Button } from '@shared/ui/components/Button';
import { Icon } from '@shared/ui/components/Icon';
import { ChoiceSwitch, ImportCounts, ImportDrop, ImportFrame, ImportInstructions, ImportPreview, ImportProgress, ImportReport, ImportSheet } from '@shared/ui/features/importing/ImportFlow';
import settings from '@shared/ui/features/settings/settings.module.css';
import type { ImportWizardProps } from '@shared/modules';
import { navigate } from '@shared/ui/router';
import { undoImport } from '../../../app/store/actions';
import { useTasksStore } from '../../../app/store/library';
import { HOME } from '../../routes';
import styles from '../../tasks.module.css';

/** Ids for a plan only shown: the one written is planned again, with real ones. */
const shownIds = (): (() => string) => {
  let n = 0;
  return () => `shown-${(n += 1)}`;
};

/** The file read: Takeout's `Tasks.json`, alone or in its `.zip`; or why not. */
async function readFile(file: File): Promise<GoogleList[] | string> {
  try {
    let text: string;
    if (/\.zip$/i.test(file.name) || /zip/i.test(file.type)) {
      const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => /(^|\/)Tasks\.json$/i.test(entry.name) });
      const found = Object.values(entries)[0];
      if (!found) return t('No Tasks.json in this archive: tick “Tasks” in Google Takeout.');
      text = new TextDecoder().decode(found);
    } else text = await file.text();
    const read = readGoogleTasks(JSON.parse(text));
    return read ?? t('This file does not read as Google Tasks’ export.');
  } catch {
    return t('This file does not read as Google Tasks’ export.');
  }
}

export function TasksImport({ embedded = false, onFlow, onImported }: ImportWizardProps) {
  const tasks = useTasksStore(state => state.tasks);
  const lists = useTasksStore(state => state.lists);
  const [step, setStep] = useState<ImportStep>('source');
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [read, setRead] = useState<GoogleList[] | null>(null);
  const [choices, setChoices] = useState<TasksImportChoices>(DEFAULT_IMPORT_CHOICES);
  const [report, setReport] = useState<{ readonly imported: string[]; readonly skipped: string[] } | null>(null);
  const [now] = useState(() => Date.now());
  const plan = useMemo(() => (read ? planGoogleImport(read, Object.values(lists), Object.values(tasks), choices, now, shownIds()) : null), [read, lists, tasks, choices, now]);

  const take = (files: readonly File[]): void => {
    const file = files[0];
    if (!file) return;
    setReading(true);
    void readFile(file).then(found => {
      setReading(false);
      if (typeof found === 'string') {
        setProblem(found);
        return;
      }
      setProblem(null);
      setRead(found);
      setReport(null);
      setStep('preview');
      onFlow?.(true);
    });
  };

  const restart = (): void => {
    setRead(null);
    setReport(null);
    setStep('source');
    onFlow?.(false);
  };

  const write = (): void => {
    if (!read) return;
    setStep('import');
    window.setTimeout(() => {
      const state = useTasksStore.getState();
      const final = planGoogleImport(read, Object.values(state.lists), Object.values(state.tasks), choices, Date.now());
      if (final.changes.length > 0) writeLocal(final.changes);
      setReport({
        imported: final.counts.tasks > 0 ? [plural(final.counts.tasks, 'task'), ...(final.counts.lists > 0 ? [plural(final.counts.lists, 'new list', 'new lists')] : [])] : [],
        skipped: [...(final.counts.same > 0 ? [t('{tasks} here already', { tasks: plural(final.counts.same, 'task') })] : []), ...(final.counts.doneLeft > 0 ? [t('{tasks} done left out', { tasks: plural(final.counts.doneLeft, 'task') })] : [])],
      });
      if (final.counts.tasks > 0) {
        showUndo(t('{tasks} imported', { tasks: plural(final.counts.tasks, 'task') }), () => undoImport(final));
        onImported?.();
      }
      onFlow?.(false);
    }, 0);
  };

  if (step === 'source' || !read || !plan) {
    return (
      <ImportFrame step="source" embedded={embedded} title={t('Your Google Tasks')} lead={t('Your lists and their tasks, subtasks and days, from Google Takeout.')}>
        <ImportSheet title={t('From Google Tasks')}>
          <div className={settings.block}>
            <ImportInstructions steps={[t('On a computer, open takeout.google.com, untick everything, then tick “Tasks” alone.'), t('Google emails you a .zip archive: download it.'), t('Drop the archive here as it is, or the Tasks.json file inside it.')]} />
            <ImportDrop label={t('Drop the .zip archive or Tasks.json')} meta={t('or click to choose it')} accept=".json,.zip,application/json,application/zip" reading={reading} readingLabel={t('Reading your tasks…')} inputLabel={t('Google Tasks’ export')} onFiles={take} />
            {problem ? (
              <p className={`${styles.importProblem} t-body`} role="alert">
                <Icon name="alert" size={20} />
                {problem}
              </p>
            ) : null}
            <p className="t-meta">{IMPORT_WORDS.private}</p>
          </div>
        </ImportSheet>
      </ImportFrame>
    );
  }

  const action = plan.counts.tasks > 0 ? t('Import {tasks}', { tasks: plural(plan.counts.tasks, 'task') }) : t('Import');
  if (step === 'preview' || step === 'choices') {
    return (
      <ImportFrame
        step={step}
        embedded={embedded}
        title={IMPORT_WORDS.previewTitle}
        lead={IMPORT_WORDS.previewLead}
        back={
          <Button kind="text" onClick={restart}>
            {t('Back')}
          </Button>
        }
        forward={
          <Button icon="download" onClick={write} disabled={plan.counts.tasks === 0}>
            {action}
          </Button>
        }
      >
        <ImportSheet label={IMPORT_WORDS.previewTitle}>
          <div className={settings.block}>
            <ImportCounts lines={importCountWords(plan, read).map(line => ({ ...line, icon: line.icon as GlyphName }))} />
          </div>
        </ImportSheet>
        <ImportSheet label={IMPORT_WORDS.choicesTitle}>
          <ChoiceSwitch title={t('Bring the tasks done already')} meta={t('They go under “Done” in their lists, with the day they were done.')} checked={choices.done} onChange={done => setChoices({ done })} />
        </ImportSheet>
        <ImportPreview entries={plan.entries} label={t('The file’s tasks')} />
      </ImportFrame>
    );
  }

  return (
    <ImportFrame step="import" embedded={embedded} title={report ? IMPORT_WORDS.doneTitle : IMPORT_WORDS.importingTitle} lead={report ? t('Everything that just came in can go again: “Undo” on the message.') : IMPORT_WORDS.importingLead}>
      {report ? (
        <ImportReport imported={report.imported} skipped={report.skipped}>
          <div className={styles.importActions}>
            {embedded ? null : <Button onClick={() => navigate(HOME)}>{t('See my tasks')}</Button>}
            <Button kind="text" icon="download" onClick={restart}>
              {IMPORT_WORDS.another}
            </Button>
          </div>
        </ImportReport>
      ) : (
        <ImportProgress label={t('Writing the tasks…')} />
      )}
    </ImportFrame>
  );
}
