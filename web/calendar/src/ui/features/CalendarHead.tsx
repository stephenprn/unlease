/**
 * The calendar's head on a phone-sized window, the phone's (`CalendarScreen`'s own head) laid over
 * the shell's search strip (`HeaderCover`): the menu, the period's title with its chevron (a press
 * picks a day, the phone's `DayPickerSheet`), « Aujourd'hui » as today's date on its page, the
 * views' switcher (the view's glyph and a chevron; its name too where the window has the room) and
 * the search. The search button steps the head aside for the strip, its field focused; the head
 * comes back once the field is left with nothing in it.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { t } from '@unlease/core/i18n';
import type { GlyphName } from '@unlease/design/glyphs';
import { PERIOD_VIEWS, stepDay, VIEW_NAMES, viewDays, viewTitle, type CalendarView } from '@unlease/calendar/services/eventText';
import { partsOf, startOfMonth } from '@unlease/calendar/services/time';

import { useQuery } from '@shared/app/store/search';
import { setDrawerOpen } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import controls from '@shared/ui/components/controls.module.css';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton, pebbleUnder } from '@shared/ui/components/IconButton';
import { Layer } from '@shared/ui/components/Layer';
import { Menu } from '@shared/ui/components/Menu';
import { isEditable } from '@shared/ui/dom';
import { SEARCH_INPUT_ID } from '@shared/ui/navigation/Header';
import { navigate, parseRoute, useLocation, type Route } from '@shared/ui/router';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { useNow } from '../../app/hooks/useToday';
import { setSearching, useCalendarUi } from '../../app/store/calendarUi';
import { useOpeningView, usePrefsStore, useShownWeekdays } from '../../app/store/prefs';
import styles from '../calendar.module.css';
import { paths } from '../routes';
import { MiniMonth } from '../views/MiniMonth';

/** The views' glyphs, the phone's (its drawer's tiles, « Changer de vue »'s menu, the bar's switcher). */
export const VIEW_GLYPHS: Readonly<Record<CalendarView, GlyphName>> = { today: 'today', schedule: 'list', day: 'rows', threeDays: 'columns', week: 'grid', month: 'calendar', year: 'apps' };

/** Where the switcher names its view beside the glyph's chevron, as the phone's bar from 480 wide. */
const ROOMY = '(min-width: 480px)';

/** The head is on: a phone-sized window, the calendar on screen, no search under way. */
export function useCalendarHeadOn(): boolean {
  const narrow = useMedia(NARROW);
  const { path } = useLocation();
  const searching = useCalendarUi(s => s.searching);
  const query = useQuery();
  return narrow && !searching && query.length === 0 && parseRoute(path).name === 'agenda';
}

/** « Aujourd'hui »: today's number on Onde's day page (`datePage`, the phone's too), never the calendar's glyph. */
export function TodayJump({ today, onJump }: { today: string; onJump: () => void }) {
  return (
    <button type="button" className={controls.iconButton} {...pebbleUnder(1)} aria-label={t('Today')} data-tip={t('Today (T)')} onClick={onJump}>
      <span className={styles.todayMark} aria-hidden="true">
        <Icon name="datePage" size={24} />
        <span className="tabular">{partsOf(today).day}</span>
      </span>
    </button>
  );
}

/** « Aller au jour »: the month in small, a sheet on a phone-sized window, « Aujourd'hui » at its foot. */
function DayPicker({ open, day, today, shown, onDismiss, onDay }: { open: boolean; day: string; today: string; shown: ReadonlySet<string>; onDismiss: () => void; onDay: (day: string) => void }) {
  const weekStart = usePrefsStore(s => s.weekStart);
  const [month, setMonth] = useState(day);
  // Opened, it shows the day's month.
  const [opened, setOpened] = useState(open);
  if (opened !== open) {
    setOpened(open);
    if (open) setMonth(day);
  }
  const pick = (chosen: string): void => {
    onDismiss();
    onDay(chosen);
  };
  return (
    <Layer open={open} onDismiss={onDismiss} label={t('Go to day')}>
      <DialogFrame
        title={t('Go to day')}
        onClose={onDismiss}
        className={styles.dayPicker}
        foot={
          <Button kind="text" onClick={() => pick(today)}>
            {t('Today')}
          </Button>
        }
      >
        <div className={styles.titlePicker}>
          <MiniMonth month={month} weekStart={weekStart} today={today} shown={shown} onStep={direction => setMonth(stepDay('month', month, direction))} onPick={pick} />
        </div>
      </DialogFrame>
    </Layer>
  );
}

/** Its search pressed: the head steps aside for the strip, its field focused at once (the keyboard comes with the press). */
function startSearch(): void {
  flushSync(() => setSearching(true));
  document.getElementById(SEARCH_INPUT_ID)?.focus();
}

/** The head, over the search strip while it is on (`useCalendarHeadOn`). */
export const CalendarHeaderCover = memo(function CalendarHeaderCover({ route }: { route: Route }) {
  const on = useCalendarHeadOn();
  const searching = useCalendarUi(s => s.searching);
  const query = useQuery();
  // The search left with nothing in it (its field left empty, or emptied by its × or Back): the head comes back.
  const searched = useRef(query);
  useEffect(() => {
    const before = searched.current;
    searched.current = query;
    if (searching && before.length > 0 && query.length === 0 && document.activeElement?.id !== SEARCH_INPUT_ID) setSearching(false);
  }, [searching, query]);
  useEffect(() => {
    if (!searching) return undefined;
    const left = (event: FocusEvent): void => {
      if ((event.target as HTMLElement | null)?.id === SEARCH_INPUT_ID && (event.target as HTMLInputElement).value.length === 0) setSearching(false);
    };
    document.addEventListener('focusout', left);
    return () => document.removeEventListener('focusout', left);
  }, [searching]);
  // Elsewhere (another page, a wide window), the next visit opens on the head.
  useEffect(() => {
    if (route.name !== 'agenda' && useCalendarUi.getState().searching) setSearching(false);
  }, [route.name]);
  if (!on || route.name !== 'agenda') return null;
  return <Head route={route} />;
});

function Head({ route }: { route: Extract<Route, { name: 'agenda' }> }) {
  const { today } = useNow();
  const opening = useOpeningView();
  const weekStart = usePrefsStore(s => s.weekStart);
  const weekdays = useShownWeekdays();
  const roomy = useMedia(ROOMY);
  const view = route.view ?? opening;
  const isToday = view === 'today';
  const day = isToday ? today : (route.day ?? today);
  const title = viewTitle(view, view === 'month' ? startOfMonth(day) : day, weekStart, weekdays);
  const [picking, setPicking] = useState(false);
  const [views, setViews] = useState(false);
  const switcher = useRef<HTMLButtonElement>(null);
  const shown = new Set(view === 'day' || view === 'threeDays' || view === 'week' ? viewDays(view, day, weekStart, weekdays) : []);
  // « / » searches from anywhere: the head steps aside first, so the shell's key finds the strip's field within reach.
  useEffect(() => {
    const slash = (event: KeyboardEvent): void => {
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !isEditable(event.target)) flushSync(() => setSearching(true));
    };
    document.addEventListener('keydown', slash, true);
    return () => document.removeEventListener('keydown', slash, true);
  }, []);
  return (
    <div className={styles.phoneHead}>
      <IconButton icon="menu" label={t('Menu')} onClick={() => setDrawerOpen(true)} />
      <button type="button" className={styles.headTitle} aria-haspopup="dialog" aria-expanded={picking} aria-label={t('Pick a day: {period}', { period: title })} onClick={() => setPicking(true)}>
        {/* The period's name fades in as its period arrives. */}
        <span key={title} className={`${styles.headTitleWords} t-title`}>
          {title}
        </span>
        <Icon name="chevronDown" size={18} />
      </button>
      {isToday ? null : <TodayJump today={today} onJump={() => navigate(paths.view(view, today), { replace: true })} />}
      <button ref={switcher} type="button" className={styles.viewSwitchButton} data-named={roomy || undefined} aria-label={`${t('Change view')}, ${VIEW_NAMES[view]}`} aria-haspopup="menu" aria-expanded={views} onClick={() => setViews(true)}>
        {roomy ? <span className="t-label">{VIEW_NAMES[view]}</span> : <Icon name={VIEW_GLYPHS[view]} size={22} />}
        <Icon name="chevronDown" size={roomy ? 16 : 12} />
      </button>
      <IconButton icon="search" label={t('Search')} shape={2} onClick={startSearch} />
      <Menu
        open={views}
        anchor={switcher}
        onDismiss={() => setViews(false)}
        label={t('Change view')}
        // The calendar's six: « Ma journée » is the drawer's place over them, so none is ticked there.
        items={PERIOD_VIEWS.map(each => ({ label: VIEW_NAMES[each], icon: each === view ? 'check' : VIEW_GLYPHS[each], onSelect: () => navigate(paths.view(each, day)) }))}
      />
      <DayPicker open={picking} day={day} today={today} shown={shown} onDismiss={() => setPicking(false)} onDay={picked => navigate(paths.view(isToday ? 'day' : view, picked), { replace: !isToday })} />
    </div>
  );
}
