/**
 * Agenda's places as the shell draws them, and its frame: the navigation (Google Agenda's side:
 * the month in small, « Mes agendas » with one's own events and each label ticked or not,
 * « Autres agendas » with the subscriptions and the holidays, what the other apps add; « Importer un
 * agenda » and the bin at its foot, as on the phone: a file comes often to a calendar, an invitation, a
 * ticket, a club's season; the export stays in Réglages), « Ajouter en quelques mots »
 * beside the search, the tab's title of each place. On a phone-sized window the drawer is the
 * phone's (`PhoneNav`) and the pebble opens the phone's menu.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { APPS } from '@unlease/core/apps';
import { getLocale, t } from '@unlease/core/i18n';
import { spotKey } from '@unlease/core/services/spotlight';
import { readQuickAdd } from '@unlease/calendar/services/quickAdd';
import { stepDay, VIEW_NAMES } from '@unlease/calendar/services/eventText';
import { plural } from '@unlease/core/services/format';
import { feedName } from '@unlease/calendar/services/holidays';
import { invitations, isListedFeed } from '@unlease/calendar/services/sharedCalendars';
import { aloneShown, feedKey, labelKey, layerKey, OWN_KEY, shownChoices, type Shown } from '@unlease/calendar/services/shown';
import { pebbleTurnOf } from '@unlease/design/pebbles';
import { addDays, addMinutes, deviceZone, instantToWall, monthGrid, startOfMonth } from '@unlease/calendar/services/time';

import { serverRuns } from '@shared/app/apps';
import { selectServer, useSettingsStore } from '@shared/app/store/settings';
import { useServerSettingsStore } from '@shared/app/store/serverSettings';
import { showError } from '@shared/app/store/ui';
import { FabMenu } from '@shared/ui/components/FabMenu';
import { Icon } from '@shared/ui/components/Icon';
import { LabelCheck } from '@shared/ui/components/LabelMark';
import { Menu, type MenuItem } from '@shared/ui/components/Menu';
import { PebbleEdge } from '@shared/ui/components/Outline';
import { isApple } from '@shared/ui/dom';
import { NavFold, NavGlyph, NavRow, navStyles } from '@shared/ui/navigation/NavParts';
import shell from '@shared/ui/navigation/shell.module.css';
import { navigate, paths as shellPaths, type Arrival, type Route } from '@shared/ui/router';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { askParse } from '../app/api';
import { readFeedAgain } from '../app/feedReading';
import { useItems, LAYER_COLORS } from '../app/hooks/useItems';
import { useNow } from '../app/hooks/useToday';
import { setFeedHidden } from '../app/store/actions';
import { setAskOpen, setFewWords } from '../app/store/calendarUi';
import { useCalendarStore, type CalendarState } from '../app/store/library';
import { openingPeriodView, savePrefs, toggleLabelShown, useOpeningView, usePrefsStore } from '../app/store/prefs';
import { showAllCalendars, showOnlyCalendar, useShownHere } from '../app/store/shown';
import styles from './calendar.module.css';
import { openDailyNote, useDailyNoteOffered } from './features/dailyNote';
import { PhoneNav } from './features/PhoneNav';
import { paths } from './routes';
import { BirthdayScreen } from './screens/BirthdayScreen';
import { CalendarScreen } from './screens/CalendarScreen';
import { EditEventScreen, NewEventScreen } from './screens/EditScreen';
import { EventScreen } from './screens/EventScreen';
import { FeedsScreen } from './screens/FeedsScreen';
import { LabelScreen } from './screens/LabelScreen';
import { LabelsScreen } from './screens/LabelsScreen';
import { TrashScreen } from './screens/TrashScreen';
import { MiniMonth } from './views/MiniMonth';


/** The import's old address (`/agenda/import`): the import is Réglages' page now, the address replaced by its own. */
function MovedImport() {
  useEffect(() => navigate(shellPaths.importer, { replace: true }), []);
  return null;
}

export function CalendarScreens({ route }: { route: Route }) {
  switch (route.name) {
    case 'agenda':
      return <CalendarScreen view={route.view} day={route.day} />;
    case 'agendaEvent':
      return <EventScreen key={route.id} id={route.id} />;
    case 'agendaEdit':
      return <EditEventScreen key={route.id} id={route.id} />;
    case 'agendaNew':
      return <NewEventScreen />;
    case 'agendaBirthday':
      return <BirthdayScreen id={route.id} />;
    case 'agendaLabels':
      return <LabelsScreen />;
    case 'agendaLabel':
      return <LabelScreen key={route.id} id={route.id} />;
    case 'agendaFeeds':
      return <FeedsScreen />;
    case 'agendaImport':
      return <MovedImport />;
    case 'agendaTrash':
      return <TrashScreen />;
    default:
      return null;
  }
}

function titleFor(state: CalendarState, route: Route): string | null {
  switch (route.name) {
    case 'agendaEvent':
    case 'agendaEdit': {
      const event = state.events[route.id];
      return event ? event.title.trim() || t('Untitled') : null;
    }
    case 'agendaNew':
      return t('New event');
    case 'agendaBirthday':
      return t('Birthday');
    case 'agendaLabels':
      return t('Labels');
    case 'agendaLabel':
      return state.labels[route.id]?.name ?? t('Labels');
    case 'agendaFeeds':
      return t('Other calendars');
    case 'agendaImport':
      return t('Import');
    case 'agendaTrash':
      return t('Bin');
    default:
      return null;
  }
}

export const useCalendarTitle = (page: Route): string | null => useCalendarStore(state => titleFor(state, page));

export function calendarPathOf(route: Route): string {
  switch (route.name) {
    case 'agenda':
      return route.view ? paths.view(route.view, route.day ?? instantToWall(Date.now(), '').slice(0, 10)) : paths.home;
    case 'agendaEvent':
      return paths.event(route.id);
    case 'agendaEdit':
      return paths.edit(route.id);
    case 'agendaNew':
      return paths.newEvent();
    case 'agendaBirthday':
      return paths.birthday(route.id);
    case 'agendaLabels':
      return paths.labels;
    case 'agendaLabel':
      return paths.label(route.id);
    case 'agendaFeeds':
      return paths.feeds;
    case 'agendaImport':
      return paths.import;
    case 'agendaTrash':
      return paths.trash;
    default:
      return paths.home;
  }
}

/** An event is still there to go back to (not in the bin, not gone), a label too. */
export function calendarStillThere(route: Route): boolean {
  const state = useCalendarStore.getState();
  if (route.name === 'agendaEvent' || route.name === 'agendaEdit') {
    const event = state.events[route.id];
    return !!event && event.deletedAt === null && event.trashedAt === null;
  }
  if (route.name === 'agendaLabel') return state.labels[route.id]?.deletedAt === null;
  return true;
}

export const calendarOpened = (route: Route): string | null => (route.name === 'agendaEvent' ? spotKey('event', route.id) : null);

/** Back from a place with no history: a form to its event, the rest to the calendar. */
export const calendarBackTo = (route: Route): string => (route.name === 'agendaEdit' ? paths.event(route.id) : paths.home);

/** The day the calendar on screen shows (its address's, else today; « Ma journée » is today's). */
function useShownDay(route: Route, today: string): string {
  return route.name === 'agenda' && route.day && route.view !== 'today' ? route.day : today;
}

/**
 * A calendar shown or hidden, by its colour: a small stone of its pigment (an event of it wears the
 * same at the head of its page), filled and ticked while it shows, its edge alone while hidden. A
 * label wears its tag; a calendar (one's own, a subscription, what another app brings) never does.
 * One's own events without a colour are painted in the primary, and so is their stone (`null`).
 */
function CalendarCheck({ stone, color, checked }: { stone: string; color: string | null; checked: boolean }) {
  const turn = pebbleTurnOf(stone);
  return (
    <span className={styles.calendarCheck} data-line={color ?? undefined} data-checked={checked || undefined} data-pebble-under={turn} data-still aria-hidden="true">
      <PebbleEdge turn={turn} />
      <Icon name="check" size={14} />
    </span>
  );
}

/** « Alt+clic » (« ⌥+clic » on a Mac): a stone so clicked shows its calendar alone, or all of them again. */
const altClick = (): string => t('{key}+click', { key: isApple() ? '⌥' : 'Alt' });

/**
 * A calendar's menu (its row's ⋮, a right-click on the row): « Afficher uniquement celui-ci » unless
 * it shows alone already, « Tout afficher » while one shows alone (or none); empty when there is
 * nothing to offer; then what the row adds (a subscription: « Relire maintenant »). An Alt-click on
 * its stone runs its first showing choice at once (`quick`).
 */
function onlyChoices(only: { readonly key: string; readonly shown: Shown } | undefined, more: readonly MenuItem[] = []): { readonly items: MenuItem[]; readonly quick: (() => void) | null } | null {
  const choices = only ? shownChoices(only.shown, only.key) : { only: false, all: false };
  const alone = only ? aloneShown(only.shown) === only.key : false;
  const shown: MenuItem[] = only
    ? [
        ...(choices.only ? [{ label: t('Show only this one'), icon: 'eye' as const, shortcut: altClick(), onSelect: () => showOnlyCalendar(only.key) }] : []),
        ...(choices.all ? [{ label: t('Show all'), icon: 'restore' as const, ...(alone ? { shortcut: altClick() } : {}), onSelect: showAllCalendars }] : []),
      ]
    : [];
  const items = [...shown, ...more.map((item, at) => (at === 0 && shown.length > 0 ? { ...item, separatorBefore: true } : item))];
  if (items.length === 0) return null;
  return { items, quick: only && shown.length > 0 ? () => (alone ? showAllCalendars() : showOnlyCalendar(only.key)) : null };
}

/** What another app lays on the calendar (`app`): named for what it lays, the app it comes from at the row's end, as the phone's chips. */
function ToggleRow({ label, app, color, checked, onToggle, onNavigate, to, stone, only, actions }: { label: string; app?: string; color: string | null; checked: boolean; onToggle: () => void; onNavigate?: () => void; to?: string; stone?: string; only?: { readonly key: string; readonly shown: Shown }; actions?: readonly MenuItem[] }) {
  const menu = onlyChoices(only, actions);
  const [menuOpen, setMenuOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const appId = useId();
  return (
    <div
      className={menu ? `${navStyles.item} ${styles.calendarRow}` : navStyles.item}
      style={{ paddingRight: 4 }}
      onContextMenu={
        menu
          ? event => {
              event.preventDefault();
              setMenuOpen(true);
            }
          : undefined
      }
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={label}
        aria-describedby={app ? appId : undefined}
        className={navStyles.markSlot}
        style={{ border: 0, borderRadius: 'var(--cut-small)', background: 'transparent', padding: 0, cursor: 'pointer' }}
        onClick={event => (menu?.quick && event.altKey ? menu.quick() : onToggle())}
      >
        {stone ? <CalendarCheck stone={stone} color={color} checked={checked} /> : <LabelCheck color={(color ?? 'green') as Parameters<typeof LabelCheck>[0]['color']} checked={checked} size={22} />}
      </button>
      {to ? (
        <a
          className={`${navStyles.itemName} ${styles.navLink}`}
          href={to}
          onClick={event => {
            event.preventDefault();
            onNavigate?.();
            navigate(to);
          }}
        >
          {label}
        </a>
      ) : (
        <span className={navStyles.itemName}>{label}</span>
      )}
      {app ? (
        <span id={appId} className={`${styles.navApp} t-meta`}>
          {app}
        </span>
      ) : null}
      {menu ? (
        <>
          <span className={styles.navMoreSlot}>
            <button ref={more} type="button" className={styles.navMore} aria-label={t('More actions for {name}', { name: label })} aria-haspopup="menu" aria-expanded={menuOpen} data-tip={t('More actions')} onClick={() => setMenuOpen(true)}>
              <Icon name="more" size={18} />
            </button>
          </span>
          <Menu open={menuOpen} anchor={more} align="start" onDismiss={() => setMenuOpen(false)} items={menu.items} label={t('Actions for {name}', { name: label })} />
        </>
      ) : null}
    </div>
  );
}

export function CalendarNav({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  // A phone-sized window's drawer is the phone's.
  const narrow = useMedia(NARROW);
  return narrow ? <PhoneNav route={route} onNavigate={onNavigate} /> : <WideNav route={route} onNavigate={onNavigate} />;
}

function WideNav({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  const { today } = useNow();
  const shownDay = useShownDay(route, today);
  const [month, setMonth] = useState<string | null>(null);
  const showing = month ?? startOfMonth(shownDay);
  // The six weeks the mini-month always shows (`MiniMonth`), from the week holding the 1st.
  const from = useMemo(() => monthGrid(showing, usePrefsStore.getState().weekStart)[0]![0]!, [showing]);
  const items = useItems(from, addDays(from, 42));
  const busy = useMemo(() => new Set(items.flatMap(item => (item.firstDay === item.lastDay ? [item.firstDay] : [item.firstDay, item.lastDay]))), [items]);
  const prefs = usePrefsStore();
  // Each calendar listed, shown or not: what its menu offers (« Afficher uniquement celui-ci »).
  const listed = useShownHere();
  const sportRuns = useSettingsStore(s => serverRuns('sport', s));
  const { labels, feeds } = useCalendarStore();
  const server = useSettingsStore(selectServer);
  const liveLabels = useMemo(() => Object.values(labels).filter(label => label.deletedAt === null).sort((a, b) => (a.position < b.position ? -1 : 1)), [labels]);
  const liveFeeds = useMemo(() => Object.values(feeds).filter(isListedFeed).sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1)), [feeds]);
  const invited = useMemo(() => invitations(Object.values(feeds)).length, [feeds]);
  const opening = useOpeningView();
  const view = route.name === 'agenda' && route.view ? route.view : opening;
  const shown = useMemo(() => new Set(view === 'day' || view === 'today' ? [shownDay] : []), [view, shownDay]);
  return (
    <>
      <div className={styles.navMini}>
        <MiniMonth
          month={showing}
          weekStart={prefs.weekStart}
          today={today}
          busy={busy}
          shown={shown}
          onStep={direction => setMonth(stepDay('month', showing, direction))}
          onPick={day => {
            onNavigate();
            setMonth(null);
            navigate(paths.view(view === 'year' || view === 'schedule' || view === 'today' ? 'day' : view, day));
          }}
        />
      </div>
      {/* « Ma journée », the day at a glance, then the calendar in the view chosen last. */}
      <NavRow to={paths.view('today', today)} label={VIEW_NAMES.today} leading={<NavGlyph name="today" />} current={route.name === 'agenda' && view === 'today'} onNavigate={onNavigate} />
      <NavRow to={paths.view(openingPeriodView(prefs, false), today)} label={t('Calendar')} leading={<NavGlyph name="calendar" />} current={route.name === 'agenda' && view !== 'today'} onNavigate={onNavigate} />
      <NavFold
        id="calendarOwn"
        title={t('My calendars')}
        action={
          <a
            href={paths.labels}
            className={navStyles.headingAction}
            onClick={event => {
              event.preventDefault();
              onNavigate();
              navigate(paths.labels);
            }}
          >
            {t('Edit')}
          </a>
        }
      >
        <ToggleRow label={t('My events')} color={prefs.ownColor} stone="own" checked={!prefs.hideOwn} onToggle={() => savePrefs({ hideOwn: !prefs.hideOwn })} only={{ key: OWN_KEY, shown: listed }} />
        {liveLabels.map(label => (
          <ToggleRow key={label.id} label={label.name} color={label.color} checked={!prefs.hiddenLabels.includes(label.id)} onToggle={() => toggleLabelShown(label.id)} to={paths.label(label.id)} onNavigate={onNavigate} only={{ key: labelKey(label.id), shown: listed }} />
        ))}
      </NavFold>
      <NavFold
        id="calendarOthers"
        title={t('Other calendars')}
        action={
          <a
            href={paths.feeds}
            className={navStyles.headingAction}
            onClick={event => {
              event.preventDefault();
              onNavigate();
              navigate(paths.feeds);
            }}
          >
            {t('Add')}
          </a>
        }
      >
        {liveFeeds.map(feed => (
          <ToggleRow
            key={feed.id}
            label={feedName(feed)}
            color={feed.color}
            stone={feed.id}
            checked={!feed.hidden}
            onToggle={() => setFeedHidden(feed.id, !feed.hidden)}
            to={paths.feeds}
            onNavigate={onNavigate}
            only={{ key: feedKey(feed.id), shown: listed }}
            actions={server && feed.kind !== 'person' ? [{ label: t('Read again now'), icon: 'refresh', onSelect: () => void readFeedAgain(feed.id) }] : []}
          />
        ))}
        {/* Someone offers their calendar: answered on « Autres agendas ». */}
        {invited > 0 ? <NavRow to={paths.feeds} label={plural(invited, 'invitation')} leading={<NavGlyph name="people" />} current={route.name === 'agendaFeeds'} onNavigate={onNavigate} /> : null}
        {/* What the other apps lay, each named for what it is, its app at the row's end (as the phone's chips). */}
        <ToggleRow label={t('Birthdays')} app={APPS.contacts.name} color={LAYER_COLORS.birthday} stone="birthday" checked={prefs.birthdays} onToggle={() => savePrefs({ birthdays: !prefs.birthdays })} only={{ key: layerKey('birthdays'), shown: listed }} />
        <ToggleRow label={t('Tasks [layer]')} app={APPS.tasks.name} color={LAYER_COLORS.task} stone="task" checked={prefs.tasks} onToggle={() => savePrefs({ tasks: !prefs.tasks })} only={{ key: layerKey('tasks'), shown: listed }} />
        <ToggleRow label={t('Dates in pages')} app={APPS.pages.name} color={LAYER_COLORS.page} stone="page" checked={prefs.pageDates} onToggle={() => savePrefs({ pageDates: !prefs.pageDates })} only={{ key: layerKey('pageDates'), shown: listed }} />
        {/* Sport's sessions: only where the server runs Sport, off until turned on. */}
        {sportRuns ? <ToggleRow label={t('Sport sessions')} app={APPS.sport.name} color={LAYER_COLORS.sport} stone="sport" checked={prefs.sport} onToggle={() => savePrefs({ sport: !prefs.sport })} only={{ key: layerKey('sport'), shown: listed }} /> : null}
        <ToggleRow label={t('Weather')} color="sky" stone="weather" checked={prefs.weather} onToggle={() => savePrefs({ weather: !prefs.weather })} only={{ key: layerKey('weather'), shown: listed }} />
      </NavFold>
    </>
  );
}

export function CalendarNavFoot({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  // On a phone-sized window Claude is the drawer's, as on the phone (wider, the calendar's bar holds it).
  const narrow = useMedia(NARROW);
  const ask = useServerSettingsStore(s => s.settings?.calendar.ask === true && s.settings.analysis.enabled);
  return (
    <>
      {/* Réglages' import page: this row is the chosen place there, Réglages the one it lies within. */}
      <NavRow to={shellPaths.importer} label={t('Import a calendar')} leading={<NavGlyph name="download" />} current={route.name === 'settings' && route.page === 'import'} onNavigate={onNavigate} />
      {narrow && ask ? (
        <button
          type="button"
          className={navStyles.item}
          aria-haspopup="dialog"
          onClick={() => {
            onNavigate();
            setAskOpen(true);
          }}
        >
          <NavGlyph name="sparkle" />
          <span className={navStyles.itemName}>{t('Ask Claude')}</span>
        </button>
      ) : null}
      <NavRow to={paths.trash} label={t('Bin')} leading={<NavGlyph name="trash" />} current={route.name === 'agendaTrash'} onNavigate={onNavigate} />
    </>
  );
}

/** What a few words open: the form, filled with what was read (`readQuickAdd`), or Claude's reading of them. */
export async function quickAdd(words: string, now: number = Date.now()): Promise<void> {
  const typed = words.trim();
  if (!typed) return;
  const today = instantToWall(now, '').slice(0, 10);
  const read = readQuickAdd(typed, today, usePrefsStore.getState().eventLength);
  const settings = useServerSettingsStore.getState().settings;
  const server = useSettingsStore.getState().server;
  if (!read.foundDay && !read.foundTime && server && settings?.analysis.enabled) {
    try {
      const { proposal } = await askParse(server, { text: typed, lang: getLocale(), now: instantToWall(now, ''), timeZone: deviceZone() });
      if (proposal) {
        navigate(paths.newEvent({ title: proposal.title, start: proposal.start, end: proposal.end, tz: proposal.timeZone, place: proposal.place, description: proposal.description, url: proposal.url }));
        return;
      }
    } catch (error) {
      showError(error instanceof Error ? error.message : t('The server isn’t responding'));
    }
  }
  navigate(paths.newEvent({ title: read.title, start: read.start, end: read.end, place: read.place }));
}

/** « Ajouter en quelques mots » and « Créer » beside the search, wide. */
export function CalendarHeaderActions({ route }: { route: Route }) {
  const [words, setWords] = useState('');
  if (route.name === 'agendaNew' || route.name === 'agendaEdit') return null;
  return (
    <form
      className={styles.quickAdd}
      onSubmit={event => {
        event.preventDefault();
        const typed = words;
        setWords('');
        void quickAdd(typed);
      }}
    >
      <input className={styles.quickInput} value={words} onChange={event => setWords(event.target.value)} placeholder={t('Add in a few words')} aria-label={t('Add in a few words')} autoComplete="off" enterKeyHint="go" title={t('“Dinner at Paul’s Thursday 8pm”, “Conference March 12 to 14 at Lyon”')} />
      <button type="submit" className={`${shell.classify} paper`} aria-label={t('Create an event')} data-tip={t('Create an event (C)')} onClick={event => (words.trim() ? undefined : (event.preventDefault(), navigate(paths.newEvent())))}>
        <Icon name="plus" size={20} />
        <span className={shell.classifyLabel}>{t('Create')}</span>
      </button>
    </form>
  );
}

/**
 * A phone-sized window's pebble on the calendar, floating at its foot, the phone's menu: « Événement »
 * (at the next hour of the day shown), « Ajouter en quelques mots » (its sheet) and, with a server
 * running Pages, « Note du jour » (the day shown's page).
 */
export function CalendarBottomBar({ route }: { route: Route; enter: Arrival | null }) {
  const { now, today } = useNow();
  const eventLength = usePrefsStore(s => s.eventLength);
  const daily = useDailyNoteOffered();
  const day = route.name === 'agenda' && route.view !== 'today' && route.day ? route.day : today;
  const create = (): void => {
    const start = `${day}T${String(Math.min(23, new Date(now).getHours() + 1)).padStart(2, '0')}:00`;
    navigate(paths.newEvent({ start, end: addMinutes(start, eventLength) }));
  };
  return (
    <FabMenu
      label={t('Create')}
      actions={[
        { icon: 'calendar', label: t('Event'), run: create },
        { icon: 'sparkle', label: t('Add in a few words'), run: () => setFewWords('') },
        ...(daily ? [{ icon: 'pagePlus' as const, label: t('Today’s note'), run: () => void openDailyNote(day) }] : []),
      ]}
      visible={route.name === 'agenda'}
    />
  );
}
