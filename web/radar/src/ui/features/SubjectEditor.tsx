/**
 * A subject's form, over the page it was opened from (a whole page on a phone-sized window, as the
 * phone's full-screen form, its bin left to the subject's menu): what to
 * follow, how often Claude searches it (what that costs a month, once the server says which model it
 * runs), whether its news rings and at what hour (the default one, or its own), and the last day it
 * is followed. A new subject is searched at once; leaving with changes asks first.
 */
import { useEffect, useEffectEvent, useId, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { isBlank } from '@unlease/core/services/formChecks';
import { settleDate, typeDate } from '@unlease/core/services/dateTyping';
import { isClaudeModel } from '@unlease/core/sync/settings';
import { SUBJECT_LIMITS, type RefreshRate } from '@unlease/radar/models/subject';
import { HALF_HOURS, readTypedDay, typedDayOf } from '@unlease/radar/services/days';
import { costLine, RATE_CHOICES, RATE_NAMES } from '@unlease/radar/services/words';

import { useServerSettingsStore } from '@shared/app/store/serverSettings';
import { showSnack, showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { SwitchMark } from '@shared/ui/components/Checkbox';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { FormMessage } from '@shared/ui/components/FormMessage';
import { Icon } from '@shared/ui/components/Icon';
import { Layer } from '@shared/ui/components/Layer';
import { SelectField } from '@shared/ui/components/SelectField';
import { TextField } from '@shared/ui/components/TextField';
import { useForm } from '@shared/ui/components/useForm';
import { useUnsaved } from '@shared/ui/components/useUnsaved';
import { navigate } from '@shared/ui/router';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { createSubject, saveSubject, trashSubject, type SubjectDraft } from '../../app/store/actions';
import { useRadarStore } from '../../app/store/library';
import { HOME, paths } from '../routes';
import styles from '../radar.module.css';

const DEFAULT_HOUR = 'default';

/** Whether this browser's region writes a date month first (« 07/19/2026 »). */
function monthFirst(): boolean {
  try {
    const parts = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date(2026, 6, 19));
    return parts.findIndex(part => part.type === 'month') < parts.findIndex(part => part.type === 'day');
  } catch {
    return false;
  }
}

function ToggleRow({ title, meta, on, onChange }: { title: string; meta: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={styles.toggle} onClick={() => onChange(!on)}>
      <Icon name="bell" size={24} />
      <span className={styles.toggleText}>
        <span className="t-body">{title}</span>
        <span className="t-meta">{meta}</span>
      </span>
      <SwitchMark checked={on} />
    </button>
  );
}

export function SubjectEditor({ id, closing, under, onClose }: { id: string | null; closing: boolean; under: string; onClose: () => void }) {
  const titleId = useId();
  const narrow = useMedia(NARROW);
  const subject = useRadarStore(state => (id ? state.subjects[id] : undefined));
  const defaultHour = useRadarStore(state => state.settings.notifyAt);
  const model = useServerSettingsStore(state => state.settings?.analysis.model);
  const [first] = useState(monthFirst);
  const [initial] = useState<SubjectDraft>(() => (subject ? { title: subject.title, every: subject.every, notifyAt: subject.notifyAt, notify: subject.notify, endsOn: subject.endsOn } : { title: '', every: 'day', notifyAt: null, notify: true, endsOn: null }));
  const [draft, setDraft] = useState(initial);
  const [endText, setEndText] = useState(() => (initial.endsOn ? typedDayOf(initial.endsOn, first) : ''));
  const set = (patch: Partial<SubjectDraft>): void => setDraft(current => ({ ...current, ...patch }));
  const endsOn = isBlank(endText) ? null : readTypedDay(endText, first);
  const form = useForm({
    title: isBlank(draft.title) ? t('Type what you want to follow.') : null,
    end: !isBlank(endText) && endsOn === null ? (first ? t('A date like 07/19/2026.') : t('A date like 19/07/2026.')) : null,
  });
  const dirty = JSON.stringify({ ...draft, endText }) !== JSON.stringify({ ...initial, endText: initial.endsOn ? typedDayOf(initial.endsOn, first) : '' });
  const unsaved = useUnsaved(dirty && !closing, { page: under });
  const cancel = unsaved.guard(onClose);
  const gone = id !== null && (!subject || subject.deletedAt !== null) && !closing;

  const save = (): void => {
    const ready: SubjectDraft = { ...draft, endsOn };
    unsaved.saved();
    if (subject) {
      saveSubject(subject.id, ready);
      onClose();
      showSnack(t('Subject saved'), undefined, { tone: 'success' });
    } else {
      const made = createSubject(ready);
      navigate(paths.subject(made), { replace: true });
      showSnack(t('Claude is searching; the news shows here in a minute or two.'), undefined, { tone: 'success' });
    }
  };

  const bin = (): void => {
    if (!subject) return;
    const undo = trashSubject(subject.id);
    unsaved.saved();
    navigate(HOME, { replace: true });
    showUndo(t('Subject moved to the bin'), undo);
  };

  // ⌘/Ctrl+Entrée and ⌘/Ctrl+S save from anywhere in the form.
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (closing || !(event.metaKey || event.ctrlKey) || event.altKey || !(event.key === 'Enter' || event.key.toLowerCase() === 's')) return;
    event.preventDefault();
    void form.submit(save);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent): void => onShortcut(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  if (gone) {
    return (
      <Layer open={!closing} onDismiss={onClose} label={t('Subject not found')} routed>
        <DialogFrame title={t('Subject not found')} onClose={onClose} foot={<Button onClick={onClose}>{t('Close')}</Button>}>
          <p className="t-body">{t('It was deleted, or has not reached this device yet.')}</p>
        </DialogFrame>
      </Layer>
    );
  }

  const hourOptions = [{ value: DEFAULT_HOUR, label: t('The default hour ({hour})', { hour: defaultHour }) }, ...HALF_HOURS.map(hour => ({ value: hour, label: hour }))];
  return (
    <>
      <Layer open={!closing} onDismiss={cancel} routed labelledBy={titleId} full={narrow}>
        <DialogFrame
          title={subject ? t('Edit the subject') : t('Follow a subject')}
          titleId={titleId}
          onClose={cancel}
          page={narrow}
          className={styles.editor}
          onSubmit={form.onSubmit(save)}
          foot={
            <>
              {subject && !narrow ? (
                <Button kind="dangerText" icon="trash" className={styles.footStart} onClick={bin}>
                  {t('Move to bin')}
                </Button>
              ) : null}
              <FormMessage form={form} />
              <Button kind="text" onClick={cancel}>
                {t('Cancel')}
              </Button>
              <Button type="submit" icon={subject ? 'check' : 'plus'} busy={form.busy}>
                {subject ? t('Save') : t('Follow')}
              </Button>
            </>
          }
        >
          <TextField
            label={t('Subject')}
            kind="text"
            field={form.field('title')}
            value={draft.title}
            onChange={title => set({ title })}
            maxLength={SUBJECT_LIMITS.title}
            autoFocus={!subject}
            enterKeyHint="done"
            help={t('As you would search for it: “Pixel 11 GrapheneOS”, “Euro 2026”, “electricity prices in France”.')}
          />
          <SelectField<RefreshRate>
            label={t('Searched')}
            value={draft.every}
            options={RATE_CHOICES.map(rate => ({ value: rate, label: RATE_NAMES[rate] }))}
            onChange={every => set({ every })}
            help={model && isClaudeModel(model) ? t('{cost}, from your Claude budget.', { cost: costLine(draft.every, model) }) : undefined}
          />
          <div className={styles.toggles}>
            <ToggleRow title={t('Notify me')} meta={t('When a search finds something new; never for a quiet day.')} on={draft.notify} onChange={notify => set({ notify })} />
          </div>
          {draft.notify && draft.every !== 'manual' ? (
            <SelectField
              label={t('At')}
              value={draft.notifyAt ?? DEFAULT_HOUR}
              options={hourOptions}
              onChange={hour => set({ notifyAt: hour === DEFAULT_HOUR ? null : hour })}
              help={t('Claude searches a little before, so the news is fresh when it rings.')}
            />
          ) : null}
          <TextField
            label={t('Follow until')}
            optional
            kind="number"
            field={form.field('end')}
            value={endText}
            onChange={text => setEndText(before => typeDate(before, text, first ? 'monthFirst' : 'dayFirst'))}
            onBlur={() => setEndText(before => settleDate(before))}
            inputMode="numeric"
            className={styles.dayField}
            help={first ? t('MM/DD/YYYY: after this day it is no longer searched, as after a final.') : t('DD/MM/YYYY: after this day it is no longer searched, as after a final.')}
          />
        </DialogFrame>
      </Layer>
      {unsaved.dialog}
    </>
  );
}
