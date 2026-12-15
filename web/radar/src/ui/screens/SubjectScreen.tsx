/**
 * Radar's home on the web, a subject at a time: the subjects as chips across the top (those holding
 * something unread marked, the one shown on the primary's wash, « + Sujet » last; from 1100px the
 * docked navigation lists them instead), then the subject shown: its name, how it is followed and
 * when it was last searched (or that Claude is searching, or why it failed), « Actualiser » and its
 * menu; its latest briefing whole on a sheet of paper; the earlier ones under « Plus tôt », each
 * opening in place. Shown, a subject's news counts as read on every device (it rings no more).
 * The header's search finds subjects by their words and those of their briefings. With none, the
 * empty place says what goes here.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { t, tc } from '@unlease/core/i18n';
import { formatRelative, formatReminder } from '@unlease/core/services/format';
import { noResults, searchSummary } from '@unlease/core/services/searchWords';
import type { Briefing } from '@unlease/radar/models/briefing';
import type { Subject } from '@unlease/radar/models/subject';
import { briefingWhen } from '@unlease/radar/services/days';
import { isOver, nextSearchAt, refreshPending, ringHour } from '@unlease/radar/services/schedule';
import { searchRadar } from '@unlease/radar/services/search';
import { subjectStates, type SubjectState } from '@unlease/radar/services/subjects';
import { followWords, searchError } from '@unlease/radar/services/words';

import { useMinute } from '@shared/app/hooks/useMinute';
import { useQuery } from '@shared/app/store/search';
import { CLAUDE_NO_KEY } from '@unlease/core/sync/settings';
import { useServerFeature } from '@shared/app/store/serverSettings';
import { showSnack, showUndo } from '@shared/app/store/ui';
import { Button, Spinner } from '@shared/ui/components/Button';
import { EmojiButton } from '@shared/ui/components/EmojiPicker';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { Menu, type MenuItem } from '@shared/ui/components/Menu';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { Link, navigate } from '@shared/ui/router';
import { markRead, refreshSubject, setNotify, setPaused, setSubjectEmoji, trashSubject } from '../../app/store/actions';
import { useRadarStore } from '../../app/store/library';
import { BriefingView } from '../features/BriefingView';
import { openEditSubject, openNewSubject } from '../features/open';
import { SubjectMark } from '../features/SubjectMark';
import { HOME, paths } from '../routes';
import styles from '../radar.module.css';

/** How long a subject is on screen before its news counts as read. */
const READ_AFTER_MS = 1500;

function useStates(now: number): SubjectState[] {
  const subjects = useRadarStore(state => state.subjects);
  const briefings = useRadarStore(state => state.briefings);
  const settings = useRadarStore(state => state.settings);
  return useMemo(() => subjectStates(Object.values(subjects), Object.values(briefings), settings, now), [subjects, briefings, settings, now]);
}

function Chips({ states, shown }: { states: readonly SubjectState[]; shown: string | null }) {
  return (
    <nav className={styles.chipsRow} aria-label={t('Subjects')}>
      <ul className={styles.chips}>
        {states.map(({ subject, unread }) => (
          <li key={subject.id}>
            <Link to={paths.subject(subject.id)} replace className={`${styles.chip} t-label`} ariaCurrent={subject.id === shown ? 'page' : undefined}>
              {subject.emoji ? <SubjectMark subject={subject} size={20} /> : null}
              <span className={styles.chipName}>{subject.title}</span>
              {unread ? <span className={styles.chipDot} role="img" aria-label={t('New')} /> : null}
            </Link>
          </li>
        ))}
        <li>
          <button type="button" className={`${styles.chipNew} t-label`} onClick={openNewSubject}>
            <Icon name="plus" size={18} />
            {t('Subject')}
          </button>
        </li>
      </ul>
    </nav>
  );
}

/**
 * What the last search came to, in one line under the subject's name: searching, failed, or nothing new
 * (on a phone-sized window, as on the phone, also when it was last searched and when it is searched next).
 */
function StatusLine({ subject, briefings, now, onRetry }: { subject: Subject; briefings: readonly Briefing[]; now: number; onRetry: () => void }) {
  const narrow = useMedia(NARROW);
  const settings = useRadarStore(s => s.settings);
  const claude = useServerFeature('claude');
  if (claude && refreshPending(subject)) {
    return (
      <p className={`${styles.status} t-meta`} role="status">
        <Spinner className={styles.statusSpinner} />
        {t('Claude is reading the news on this subject, in every language…')}
      </p>
    );
  }
  // No key: the notice above the subjects says it once, not each subject again.
  if (subject.status === 'failed' && subject.error && !(subject.error === CLAUDE_NO_KEY && !claude)) {
    return (
      <p className={`${styles.status} ${styles.statusError} t-meta`} role="status">
        <Icon name="error" size={16} />
        <span>{t('The last search failed: {reason}', { reason: searchError(subject.error) })}</span>
        <Button kind="text" small onClick={onRetry}>
          {t('Try again')}
        </Button>
      </p>
    );
  }
  const latest = briefings[0];
  const nothingNew = subject.checkedAt !== null && !!latest && subject.checkedAt > latest.at + 60_000;
  // On a phone-sized window, as on the phone: when it was last searched and when it is searched next, at rest too.
  if (narrow) {
    const parts: string[] = [];
    if (subject.checkedAt !== null) parts.push(nothingNew ? t('Checked {when}: nothing new since the last summary', { when: formatRelative(subject.checkedAt, now) }) : t('Checked {when}', { when: formatRelative(subject.checkedAt, now) }));
    const next = nextSearchAt(subject, settings, now);
    if (next !== null && next > now) parts.push(t('next search {when}', { when: formatReminder(next, now).toLowerCase() }));
    return parts.length > 0 ? (
      <p className={`${styles.status} t-meta`} role="status">
        {parts.join(' · ')}
      </p>
    ) : null;
  }
  // At rest, the head's line says it all: only a search that found nothing new since the summary shown says so.
  if (!nothingNew || subject.checkedAt === null) return null;
  return (
    <p className={`${styles.status} t-meta`} role="status">
      {t('Checked {when}: nothing new since the last summary', { when: formatRelative(subject.checkedAt, now) })}
    </p>
  );
}

/**
 * The subject's emoji before its title, quiet until the pointer comes over it: a press opens the
 * picker. One the person picked can be handed back to Claude, who picks again on the next search.
 */
function SubjectEmoji({ subject }: { subject: Subject }) {
  const pick = (emoji: string | null): void => {
    if (emoji === subject.emoji && emoji !== null) return;
    setSubjectEmoji(subject.id, emoji);
    if (emoji === null) showSnack(t('Claude picks its emoji on its next search.'));
  };
  return (
    <EmojiButton value={subject.emoji} label={t('Change the subject’s emoji')} allowNone={subject.emojiPicked} noneLabel={t('Let Claude choose')} onChange={pick} className={styles.headEmoji}>
      {subject.emoji ? <span className={styles.headEmojiChar}>{subject.emoji}</span> : <Icon name="newspaper" size={26} />}
    </EmojiButton>
  );
}

function SubjectMenu({ subject }: { subject: Subject }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const items: MenuItem[] = [
    { label: t('Edit'), icon: 'edit', onSelect: () => openEditSubject(subject.id) },
    {
      label: subject.paused ? t('Resume') : tc('subject', 'Pause'),
      icon: subject.paused ? 'go' : 'pause',
      onSelect: () => {
        const undo = setPaused(subject.id, !subject.paused);
        showUndo(subject.paused ? t('Searched again') : t('Paused: not searched until you resume it'), undo);
      },
    },
    {
      label: subject.notify ? t('Turn notifications off') : t('Turn notifications on'),
      icon: subject.notify ? 'bellOff' : 'bell',
      onSelect: () => {
        const undo = setNotify(subject.id, !subject.notify);
        showUndo(subject.notify ? t('Its news no longer rings') : t('Its news rings again'), undo);
      },
    },
    {
      label: t('Move to bin'),
      icon: 'trash',
      danger: true,
      onSelect: () => {
        const undo = trashSubject(subject.id);
        navigate(HOME, { replace: true });
        showUndo(t('Subject moved to the bin'), undo);
      },
    },
  ];
  return (
    <>
      <IconButton ref={anchor} icon="more" label={t('More actions')} hasPopup="menu" expanded={open} onClick={() => setOpen(value => !value)} />
      <Menu open={open} anchor={anchor} items={items} label={t('More actions')} onDismiss={() => setOpen(false)} />
    </>
  );
}

function Earlier({ briefings, subject, now, timeZone }: { briefings: readonly Briefing[]; subject: Subject; now: number; timeZone: string }) {
  const titleId = useId();
  if (briefings.length === 0) return null;
  return (
    <section className={styles.earlier} aria-labelledby={titleId}>
      <h2 id={titleId} className={`${styles.partTitle} t-section`}>
        {t('Earlier')}
      </h2>
      <ul className={styles.earlierList}>
        {briefings.map(briefing => (
          <li key={briefing.id}>
            <details className={styles.earlierItem}>
              <summary className={styles.earlierSummary}>
                <span className={`${styles.earlierWhen} t-meta`}>{briefingWhen(briefing.at, now)}</span>
                <span className={`${styles.earlierHeadline} t-body`}>{briefing.headline}</span>
                <Icon name="chevronDown" size={20} className={styles.earlierChevron} />
              </summary>
              <div className={styles.earlierBody}>
                <BriefingView briefing={briefing} subjectTitle={subject.title} timeZone={timeZone} now={now} fresh={false} heading="h3" />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SubjectView({ state, now }: { state: SubjectState; now: number }) {
  const { subject, briefings } = state;
  const settings = useRadarStore(s => s.settings);
  // What was new as the subject opened stays marked while it is on screen.
  const [readBefore] = useState(subject.readAt);
  const latestId = briefings[0]?.id;
  useEffect(() => {
    if (!latestId) return;
    const timer = setTimeout(() => {
      if (document.visibilityState === 'visible') markRead(subject.id);
    }, READ_AFTER_MS);
    return () => clearTimeout(timer);
  }, [subject.id, latestId]);
  const over = isOver(subject, now, settings.timeZone);
  const claude = useServerFeature('claude');
  // Without a key nothing searches yet: the notice says so, no subject says it is being read.
  const searching = claude && refreshPending(subject);
  const refresh = (): void => {
    refreshSubject(subject.id);
    // Without a key it is searched once one is added, as the notice says: nothing to promise now.
    if (claude) showSnack(t('Claude is searching; the news shows here in a minute or two.'));
  };
  const [latest, ...earlier] = briefings;
  return (
    <div className={styles.subject}>
      <header className={styles.subjectHead}>
        <div className={styles.subjectTitles}>
          <div className={styles.subjectTitleRow}>
            <SubjectEmoji subject={subject} />
            <h1 className={`${styles.subjectTitle} t-display`}>{subject.title}</h1>
          </div>
          <p className="t-meta">{followWords(subject, ringHour(subject, settings), over)}</p>
        </div>
        <div className={styles.subjectActions}>
          <Button kind="tonal" icon="refresh" busy={searching} onClick={refresh}>
            {t('Refresh')}
          </Button>
          <SubjectMenu subject={subject} />
        </div>
      </header>
      <StatusLine subject={subject} briefings={briefings} now={now} onRetry={refresh} />
      {latest ? (
        <OutlinedBox kind="panel" lift="card" className={`${styles.sheet} paper`}>
          <BriefingView briefing={latest} subjectTitle={subject.title} timeZone={settings.timeZone} now={now} fresh={readBefore === null || latest.at > readBefore} heading="h2" />
        </OutlinedBox>
      ) : searching ? (
        <OutlinedBox kind="panel" lift="card" className={`${styles.sheet} ${styles.waiting} paper`}>
          <div className={styles.track} aria-hidden="true" />
          <p className="t-body">{t('Claude is searching; the news shows here in a minute or two.')}</p>
        </OutlinedBox>
      ) : subject.checkedAt !== null ? (
        <EmptyLine glyph="newspaper" text={t('Nothing recent on this subject yet: Claude looks again on its next search.')} />
      ) : null}
      <Earlier briefings={earlier} subject={subject} now={now} timeZone={settings.timeZone} />
    </div>
  );
}

function Results({ query, now }: { query: string; now: number }) {
  const subjects = useRadarStore(state => state.subjects);
  const briefings = useRadarStore(state => state.briefings);
  const found = useMemo(() => searchRadar(Object.values(subjects), Object.values(briefings), query), [subjects, briefings, query]);
  return (
    <section aria-label={t('Search results')} className={styles.results}>
      <p className={`${styles.resultCount} t-meta`} role="status">
        {searchSummary(query, found.length)}
      </p>
      {found.length > 0 ? (
        <ul className={styles.resultList}>
          {found.map(hit => (
            <li key={hit.subject.id}>
              <Link to={paths.subject(hit.subject.id)} className={styles.result}>
                <SubjectMark subject={hit.subject} size={24} />
                <span className={styles.resultText}>
                  <span className="t-body-strong">{hit.subject.title}</span>
                  {hit.briefing ? <span className={`${styles.resultLine} t-meta`}>{`${briefingWhen(hit.briefing.at, now)} · ${hit.briefing.headline}`}</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyLine glyph="search" text={noResults(query)} />
      )}
    </section>
  );
}

export function SubjectScreen({ id }: { id: string | null }) {
  const now = useMinute();
  const query = useQuery().trim();
  const states = useStates(now);
  const claude = useServerFeature('claude');
  const shown = (id ? states.find(state => state.subject.id === id) : states[0]) ?? null;
  // The home opens on the subject first in line (unread first) and keeps it: marking it read must not
  // bring the next unread one in its place while it is being read.
  const first = id ? null : (shown?.subject.id ?? null);
  useEffect(() => {
    if (first) navigate(paths.subject(first), { replace: true });
  }, [first]);
  return (
    <div className={styles.screen}>
      {states.length > 0 && !query ? <Chips states={states} shown={shown?.subject.id ?? null} /> : null}
      {!claude && states.length > 0 ? (
        <p className={`${styles.notice} t-meta`}>
          <Icon name="info" size={18} />
          {t('Claude searches your subjects once a key is set in the Administration.')}
        </p>
      ) : null}
      {query ? (
        <Results query={query} now={now} />
      ) : shown ? (
        <SubjectView key={shown.subject.id} state={shown} now={now} />
      ) : states.length === 0 ? (
        <EmptyState scene="radar" title={t('No subjects followed yet')} text={t('Add what you want to keep up with: a phone, a team, a company, an event.')}>
          <Button kind="tonal" icon="plus" onClick={openNewSubject}>
            {t('Follow a subject')}
          </Button>
        </EmptyState>
      ) : (
        <EmptyLine glyph="newspaper" text={t('This subject is no longer here.')} action={{ label: t('Back to your subjects'), onClick: () => navigate(HOME, { replace: true }) }} />
      )}
    </div>
  );
}
