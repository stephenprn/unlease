/**
 * « Ajouter en quelques mots » as the phone's sheet (`QuickAddSheet`), opened from the pebble's menu
 * on a phone-sized window: an event typed in a few words (« Dîner chez Paul jeudi 20h »), read here
 * (`readQuickAdd`) and shown as it will be kept before it is; « Créer » keeps it, « Détails » opens the
 * form with it. Words this browser cannot read go to Claude when asked (« Demander à Claude », under
 * the line saying no date was read, once the server's Claude reads them); what Claude could not do is
 * said above the actions. Wider, the header's field does the same (`quickAdd`).
 */
import { useId, useState } from 'react';

import { getLocale, t } from '@unlease/core/i18n';
import { blankDraft } from '@unlease/calendar/services/editing';
import { timeRange, weekdayDay } from '@unlease/calendar/services/eventText';
import { readQuickAdd, type QuickDraft } from '@unlease/calendar/services/quickAdd';
import { deviceZone, instantToWall, isDay, wallToInstant } from '@unlease/calendar/services/time';

import { selectServer, useSettingsStore, type ServerConfig } from '@shared/app/store/settings';
import { useServerSettingsStore } from '@shared/app/store/serverSettings';
import { showSnack } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { Layer } from '@shared/ui/components/Layer';
import { TextField } from '@shared/ui/components/TextField';
import { navigate } from '@shared/ui/router';
import { askParse } from '../../app/api';
import { useNow } from '../../app/hooks/useToday';
import { addEvent } from '../../app/store/actions';
import { setFewWords, useCalendarUi } from '../../app/store/calendarUi';
import { usePrefsStore } from '../../app/store/prefs';
import styles from '../calendar.module.css';
import { paths } from '../routes';

/** What a draft says of when: « jeu. 5 nov. · 20:00 – 21:00 ». */
function whenWords(draft: Pick<QuickDraft, 'start' | 'end'>, zone: string, twelveHours: boolean): string {
  if (isDay(draft.start)) return [weekdayDay(draft.start), t('All day')].join(' · ');
  return `${weekdayDay(draft.start)} · ${timeRange({ allDay: false, startAt: wallToInstant(draft.start, zone), endAt: wallToInstant(draft.end, zone) }, twelveHours)}`;
}

const close = (): void => setFewWords(null);

/** Words this browser could not read, as Claude reads them, from now. */
function readWithClaude(server: ServerConfig, text: string, zone: string): ReturnType<typeof askParse> {
  return askParse(server, { text, lang: getLocale(), now: instantToWall(Date.now(), ''), timeZone: zone });
}

export function QuickAddSheet({ day }: { day: string | null }) {
  const words = useCalendarUi(s => s.fewWords);
  const titleId = useId();
  return (
    <Layer open={words !== null} onDismiss={close} labelledBy={titleId}>
      {words !== null ? <QuickAddBody words={words} day={day} titleId={titleId} /> : null}
    </Layer>
  );
}

function QuickAddBody({ words, day, titleId }: { words: string; day: string | null; titleId: string }) {
  const { today } = useNow();
  const prefs = usePrefsStore();
  const server = useSettingsStore(selectServer);
  const claude = useServerSettingsStore(s => s.settings?.analysis.enabled === true);
  const [text, setText] = useState(words);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const zone = deviceZone();
  // Read from the day shown, never one gone by.
  const from = day && day > today ? day : today;
  const draft = text.trim() ? readQuickAdd(text, from, prefs.eventLength) : null;
  const understood = draft !== null && (draft.foundDay || draft.foundTime);

  const create = (): void => {
    if (!draft || !draft.title) return;
    const reminders = isDay(draft.start) ? prefs.allDayReminders : prefs.reminders;
    const id = addEvent({ ...blankDraft(draft.start, draft.end, zone, reminders), title: draft.title, place: draft.place });
    close();
    showSnack(t('Event saved'), { label: t('Open'), run: () => navigate(paths.event(id)) }, { tone: 'success' });
  };
  const details = (): void => {
    if (!draft) return;
    close();
    navigate(paths.newEvent({ title: draft.title, start: draft.start, end: draft.end, place: draft.place }));
  };
  const ask = async (): Promise<void> => {
    if (!server) return;
    setAsking(true);
    setProblem(null);
    try {
      const { proposal } = await readWithClaude(server, text.trim(), zone);
      if (proposal) {
        close();
        navigate(paths.newEvent({ title: proposal.title, start: proposal.start, end: proposal.end, tz: proposal.timeZone, place: proposal.place, description: proposal.description, url: proposal.url }));
      } else setProblem(t('Claude found no event in these words.'));
    } catch (error) {
      setProblem(error instanceof Error && error.message ? t(error.message) : t('The server isn’t responding'));
    } finally {
      setAsking(false);
    }
  };

  return (
    <DialogFrame
      title={<span id={titleId}>{t('Add in a few words')}</span>}
      onClose={close}
      className={styles.fewWords}
      onSubmit={event => {
        event.preventDefault();
        create();
      }}
      foot={
        <>
          {problem ? (
            <p className={`${styles.footMessage} ${styles.fewWordsProblem} t-meta`} role="alert">
              {problem}
            </p>
          ) : null}
          <Button kind="tonal" disabled={!draft} onClick={details}>
            {t('Details')}
          </Button>
          <Button type="submit" icon="check" disabled={!draft?.title}>
            {t('Create')}
          </Button>
        </>
      }
    >
      <div className={styles.fewWordsBody}>
        <TextField
          value={text}
          onChange={value => {
            setText(value);
            setProblem(null);
          }}
          placeholder={t('Dinner at Paul’s Thursday 8pm')}
          ariaLabel={t('The event in a few words')}
          autoFocus
          autoComplete="off"
          enterKeyHint="done"
        />
        {draft ? (
          <div className={styles.fewWordsPreview}>
            <span className="t-body-strong">{draft.title || t('Untitled')}</span>
            <span className="t-meta">{draft.place ? `${whenWords(draft, zone, prefs.twelveHours)} · ${draft.place}` : whenWords(draft, zone, prefs.twelveHours)}</span>
            {!understood ? <span className="t-meta">{t('No date recognised: the event will be today.')}</span> : null}
            {/* Under the line it answers: three buttons in the foot run off a phone's width. */}
            {server && claude && !understood ? (
              <Button kind="text" icon="sparkle" small busy={asking} className={styles.fewWordsClaude} onClick={() => void ask()}>
                {t('Ask Claude')}
              </Button>
            ) : null}
          </div>
        ) : (
          <p className={`${styles.fewWordsPreview} t-meta`}>{t('A title, a day, a time, a place: “Conference March 12 to 14 at Lyon”, “Gym Monday 6pm for 1h”.')}</p>
        )}
      </div>
    </DialogFrame>
  );
}
