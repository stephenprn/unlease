/**
 * Agenda's drawer on a phone-sized window, the phone's (`navigation/Drawer.tsx` there): « Ma journée »
 * as a place of its own over the calendar's six views (a grid of tiles, the one on screen on the
 * primary's wash); the labels (each opens its events); the calendars one subscribes to, each a switch
 * shown or hidden on every device, then what the other apps lay as toggles two a row (named for what
 * they lay, the app they come from under it); « Importer un agenda », Claude and the bin at its foot
 * (`CalendarNavFoot`), the shell's Réglages and Administration under them. What the head already does
 * (a day, the search) is not repeated here.
 */
import { useMemo, type ReactNode } from 'react';

import { APPS } from '@unlease/core/apps';
import { plural } from '@unlease/core/services/format';
import { t, tc } from '@unlease/core/i18n';
import { PERIOD_VIEWS, VIEW_NAMES, type CalendarView } from '@unlease/calendar/services/eventText';
import { feedName } from '@unlease/calendar/services/holidays';
import { invitations, isListedFeed } from '@unlease/calendar/services/sharedCalendars';
import type { GlyphName } from '@unlease/design/glyphs';
import { pebbleTurnOf } from '@unlease/design/pebbles';

import { SwitchMark } from '@shared/ui/components/Checkbox';
import { Icon } from '@shared/ui/components/Icon';
import { LabelTag } from '@shared/ui/components/LabelMark';
import { NavAction, NavGlyph, NavRow, navStyles } from '@shared/ui/navigation/NavParts';
import { navigate, type Route } from '@shared/ui/router';
import { useNow } from '../../app/hooks/useToday';
import { setFeedHidden } from '../../app/store/actions';
import { useCalendarStore } from '../../app/store/library';
import { savePrefs, useOpeningView, usePrefsStore, type AgendaPrefs } from '../../app/store/prefs';
import { serverRuns } from '@shared/app/apps';
import { useSettingsStore } from '@shared/app/store/settings';
import styles from '../calendar.module.css';
import { paths } from '../routes';
import { VIEW_GLYPHS } from './CalendarHead';

/** What the other apps lay on the calendar, each a toggle shown or not in this browser. */
type Layer = 'birthdays' | 'tasks' | 'pageDates' | 'sport' | 'weather';
const LAYER_GLYPHS: Readonly<Record<Layer, GlyphName>> = { birthdays: 'cake', tasks: 'boxChecked', pageDates: 'page', sport: 'dumbbell', weather: 'sun' };

/** The schedule first, as the phone's tiles. */
const TILE_ORDER: readonly CalendarView[] = ['schedule', ...PERIOD_VIEWS.filter(each => each !== 'schedule')];

/** A section's title over its rows, its action (« Modifier ») at the far end. */
function Heading({ title, action }: { title: string; action?: { readonly label: string; readonly name: string; readonly to: string; readonly onNavigate: () => void } }) {
  return (
    <div className={navStyles.heading}>
      <h2 className={`${navStyles.headingTitle} ${navStyles.headingStill} t-meta-strong`}>{title}</h2>
      {action ? (
        <a
          href={action.to}
          className={navStyles.headingAction}
          aria-label={action.name}
          onClick={event => {
            event.preventDefault();
            action.onNavigate();
            navigate(action.to);
          }}
        >
          {action.label}
        </a>
      ) : null}
    </div>
  );
}

function Section({ children }: { children: ReactNode }) {
  return <section className={`${navStyles.section} ${styles.phoneNavSection}`}>{children}</section>;
}

export function PhoneNav({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  const { today } = useNow();
  const prefs = usePrefsStore();
  const sportRuns = useSettingsStore(s => serverRuns('sport', s));
  const opening = useOpeningView();
  const { labels, feeds } = useCalendarStore();
  const liveLabels = useMemo(() => Object.values(labels).filter(label => label.deletedAt === null).sort((a, b) => (a.position < b.position ? -1 : 1)), [labels]);
  const liveFeeds = useMemo(() => Object.values(feeds).filter(isListedFeed).sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1)), [feeds]);
  const invited = useMemo(() => invitations(Object.values(feeds)).length, [feeds]);
  const view = route.name === 'agenda' ? (route.view ?? opening) : null;
  // A view chosen keeps the day on screen (« Ma journée » is today's).
  const day = route.name === 'agenda' && route.day && view !== 'today' ? route.day : today;
  const go = (to: string): void => {
    onNavigate();
    navigate(to);
  };
  const layers: readonly { readonly key: Layer; readonly title: string; readonly app: string | null }[] = [
    { key: 'birthdays', title: t('Birthdays'), app: APPS.contacts.name },
    { key: 'tasks', title: t('Tasks [layer]'), app: APPS.tasks.name },
    { key: 'pageDates', title: t('Dates in pages'), app: APPS.pages.name },
    // Sport's sessions: only where the server runs Sport.
    ...(sportRuns ? [{ key: 'sport' as const, title: t('Sport sessions'), app: APPS.sport.name }] : []),
    { key: 'weather', title: t('Weather'), app: null },
  ];
  return (
    <>
      <NavRow to={paths.view('today', today)} label={VIEW_NAMES.today} leading={<NavGlyph name="today" />} current={view === 'today'} onNavigate={onNavigate} />
      {/* The calendar's six, three a row: a seventh would stand alone, so « Ma journée » is the row over them. */}
      <div className={styles.viewTiles} role="radiogroup" aria-label={tc('layout', 'View')}>
        {TILE_ORDER.map(each => {
          const on = each === view;
          return (
            <button key={each} type="button" role="radio" aria-checked={on} className={styles.viewTile} onClick={() => go(paths.view(each, day))}>
              <Icon name={VIEW_GLYPHS[each]} size={24} />
              <span className={styles.viewTileName}>{VIEW_NAMES[each]}</span>
            </button>
          );
        })}
      </div>
      <hr className={styles.phoneNavRule} />
      <Section>
        <Heading title={t('Labels')} action={liveLabels.length > 0 ? { label: t('Edit'), name: t('Manage labels'), to: paths.labels, onNavigate } : undefined} />
        {liveLabels.map(label => (
          <NavRow
            key={label.id}
            to={paths.label(label.id)}
            label={label.name}
            leading={
              <span className={navStyles.markSlot}>
                <LabelTag color={label.color} size={20} />
              </span>
            }
            wash={label.color}
            current={route.name === 'agendaLabel' && route.id === label.id}
            onNavigate={onNavigate}
          />
        ))}
        {liveLabels.length === 0 ? <NavAction label={t('Create label')} icon="tag" onClick={() => go(paths.labels)} /> : null}
      </Section>
      <hr className={styles.phoneNavRule} />
      <Section>
        <Heading title={t('Other calendars')} action={{ label: t('Edit'), name: t('Manage subscriptions'), to: paths.feeds, onNavigate }} />
        {liveFeeds.map(feed => {
          const name = feedName(feed) || t('Unnamed calendar');
          return (
            <button key={feed.id} type="button" role="switch" aria-checked={!feed.hidden} className={navStyles.item} onClick={() => setFeedHidden(feed.id, !feed.hidden)}>
              <span className={navStyles.markSlot}>
                <span className={styles.feedStone} data-line={feed.color ?? undefined} data-pebble={pebbleTurnOf(feed.id)} />
              </span>
              <span className={navStyles.itemName}>{name}</span>
              <SwitchMark checked={!feed.hidden} />
            </button>
          );
        })}
        {invited > 0 ? <NavAction label={plural(invited, 'invitation')} icon="people" onClick={() => go(paths.feeds)} /> : null}
        {liveFeeds.length === 0 ? <NavAction label={t('Subscribe to a calendar')} icon="plus" onClick={() => go(paths.feeds)} /> : null}
        <div className={styles.layerToggles} role="group" aria-label={t('From the other apps')}>
          {layers.map(layer => {
            const on = prefs[layer.key];
            return (
              <button key={layer.key} type="button" role="switch" aria-checked={on} aria-label={layer.app ? `${layer.title}, ${layer.app}` : layer.title} className={styles.layerToggle} onClick={() => savePrefs({ [layer.key]: !on } as Partial<AgendaPrefs>)}>
                <Icon name={LAYER_GLYPHS[layer.key]} size={20} />
                <span className={styles.layerWords}>
                  <span className="t-label">{layer.title}</span>
                  {layer.app ? <span className="t-meta">{layer.app}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </Section>
      <hr className={styles.phoneNavRule} />
    </>
  );
}
