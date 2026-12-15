/**
 * The planning, Google's « Planning »: the days ahead that hold something, each with its events in
 * order (their hours, their colour, their title and place), « Afficher plus » going further while
 * something lies further; nothing on these days, the view's empty state, centred, alone. What is
 * over lies back, as in « Ma journée »; on a phone-sized window each title is over its time and
 * place, as the phone's rows (the search's results), and the view itself is the phone's
 * (`PhoneSchedule`). An event not over whose place a map can find has « Y aller » at its end
 * (`DirectionsButton`).
 */
import { Fragment, memo, useEffect, useMemo, useRef, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { formatClock } from '@unlease/core/services/format';
import type { LineColor } from '@unlease/design/colors';
import type { GlyphName } from '@unlease/design/glyphs';
import { pebbleTurnOf } from '@unlease/design/pebbles';
import { clockWords, dayDistance, dayTitle, longDay, shortMonth, shortWeekday, timeRange } from '@unlease/calendar/services/eventText';
import { directionsTo } from '@unlease/calendar/services/links';
import type { Occurrence } from '@unlease/calendar/services/occurrences';
import { addDays, daysBetween, partsOf, weekdayOf } from '@unlease/calendar/services/time';

import { kindOf, useColorOf, useItems, useNextBusyDay, type ItemKind } from '../../app/hooks/useItems';
import { useNow } from '../../app/hooks/useToday';
import { anchorOf, openPeek } from '../../app/store/calendarUi';
import { usePrefsStore } from '../../app/store/prefs';
import { Button } from '@shared/ui/components/Button';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { Icon } from '@shared/ui/components/Icon';
import { useScrollEdges } from '@shared/ui/components/scrollEdges';
import { navigate } from '@shared/ui/router';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { DirectionsButton } from '../features/PlaceAndLink';
import styles from '../calendar.module.css';
import { paths } from '../routes';
import { RootFaces } from '@shared/ui/features/sharing/ShareDialog';

/** Days a page of the planning reaches; « Afficher plus » adds as many. */
const SPAN = 30;

/** How far past the days shown « Afficher plus » looks for something: a year, as the year's view reads. */
const LOOK_AHEAD = 365;

export function ScheduleView({ day, today }: { day: string; today: string }) {
  // A phone-sized window draws the phone's (`PhoneSchedule`).
  return useMedia(NARROW) ? <PhoneSchedule from={day} today={today} /> : <WideSchedule day={day} today={today} />;
}

function WideSchedule({ day, today }: { day: string; today: string }) {
  const [span, setSpan] = useState(SPAN);
  const end = addDays(day, span);
  const items = useItems(day, end);
  // The first day past those shown that holds something, looked for only under a list (never under
  // the empty state); none within the year, nothing more to show.
  const next = useNextBusyDay(end, items.length > 0 ? LOOK_AHEAD : 0);
  // « Afficher plus » reaches that day and a page after it, so what it shows is never only empty days.
  const more = next ? () => setSpan(Math.max(span, daysBetween(day, next)) + SPAN) : undefined;
  return <ScheduleList from={day} days={span} items={items} today={today} onMore={more} />;
}

/**
 * The days of [from, from + days) that something touches, each with what touches it, in the items'
 * order: each item filed under its own days, not every day searched through every item.
 */
function daysHolding(items: readonly Occurrence[], from: string, days: number): { day: string; items: Occurrence[] }[] {
  const end = addDays(from, days);
  const held = new Map<string, Occurrence[]>();
  for (const item of items) {
    const last = item.lastDay < end ? item.lastDay : addDays(end, -1);
    for (let each = item.firstDay > from ? item.firstDay : from; each <= last; each = addDays(each, 1)) {
      const list = held.get(each);
      if (list) list.push(item);
      else held.set(each, [item]);
    }
  }
  return [...held.keys()].sort().map(day => ({ day, items: held.get(day)! }));
}

/** The same occurrence as it was drawn: its event (the record, kept while it does not change) and its times. */
const sameItem = (a: Occurrence, b: Occurrence): boolean => a === b || (a.key === b.key && a.event === b.event && a.start === b.start && a.end === b.end && a.startAt === b.startAt && a.endAt === b.endAt);

interface ScheduleRowProps {
  readonly item: Occurrence;
  readonly color: LineColor;
  readonly over: boolean;
  readonly twelveHours: boolean;
  readonly narrow: boolean;
}

/** An event of the planning: drawn again only when it changes, not at every change of the calendar or every minute. */
const ScheduleRow = memo(
  function ScheduleRow({ item, color, over, twelveHours, narrow }: ScheduleRowProps) {
    const place = item.event.place.trim();
    const time = timeRange(item, twelveHours);
    const directions = over ? '' : directionsTo(place);
    return (
      <li className={directions ? styles.withEnd : undefined}>
        <button type="button" className={styles.scheduleItem} data-line={color ?? undefined} data-over={over || undefined} onClick={event => openPeek(item.key, anchorOf(event.currentTarget))}>
          <span className={styles.swatch} aria-hidden="true" />
          <span className={`${styles.scheduleTime} t-meta tabular`}>{narrow && place ? `${time} · ${place}` : time}</span>
          <span className={`${styles.scheduleTitle} t-body`}>
            {item.event.title.trim() || t('Untitled')}
            {place && !narrow ? <span className={styles.muted}>{` · ${place}`}</span> : null}
          </span>
          <RootFaces type="calendarEvent" id={item.seriesId} />
        </button>
        {directions ? <DirectionsButton place={directions} compact className={styles.rowEnd} /> : null}
      </li>
    );
  },
  (a, b) => sameItem(a.item, b.item) && a.color === b.color && a.over === b.over && a.twelveHours === b.twelveHours && a.narrow === b.narrow,
);

/** Days and their events, in order; also the search's results. */
export function ScheduleList({ from, days, items, today, onMore }: { from: string; days: number; items: readonly Occurrence[]; today: string; onMore?: () => void }) {
  const twelveHours = usePrefsStore(s => s.twelveHours);
  const colorOf = useColorOf();
  const { now } = useNow();
  const narrow = useMedia(NARROW);
  // Days past the panel's top or foot fade there, as far as they run on.
  const scheduleEdges = useScrollEdges({ fade: 'y' });
  const groups = useMemo(() => daysHolding(items, from, days), [from, days, items]);
  return (
    <div className={`${styles.frame} paper`} data-outline="panel">
      <div ref={scheduleEdges} className={styles.schedule}>
        {groups.length === 0 ? (
          // The view's empty place, centred in it as « Ma journée »'s is.
          <div className={styles.scheduleEmpty}>
            <EmptyState scene="reminders" title={t('Nothing planned')} text={t('No events on these days. “Create” adds one.')} />
          </div>
        ) : null}
        {groups.map(group => (
          <section key={group.day} className={styles.scheduleDay} aria-label={longDay(group.day)}>
            {/* « lun. 16 nov. », the day's number the line's weight. */}
            <div className={styles.scheduleDate} data-today={group.day === today || undefined} aria-hidden="true">
              <span className="t-meta">{shortWeekday(weekdayOf(group.day))}</span>
              <strong className="tabular">{partsOf(group.day).day}</strong>
              <span className="t-meta">{shortMonth(partsOf(group.day).month)}</span>
            </div>
            <ul className={styles.scheduleItems}>
              {group.items.map(item => (
                <ScheduleRow key={item.key} item={item} color={colorOf(item)} over={item.endAt <= now} twelveHours={twelveHours} narrow={narrow} />
              ))}
            </ul>
          </section>
        ))}
        {onMore && groups.length > 0 ? (
          <div className={styles.moreLater}>
            <Button kind="text" icon="arrowDown" onClick={onMore}>
              {t('Show more')}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Days the phone's schedule reads at a time, and the most it reads (two years), as the phone's. */
const STEP_DAYS = 60;
const MOST_DAYS = 730;

/** A day's heading: « Lundi 16 novembre » this year, « Vendredi 1 janvier 2027 » past it (the phone's). */
function scheduleDayTitle(day: string, today: string): string {
  return day.slice(0, 4) === today.slice(0, 4) ? dayTitle(day) : longDay(day);
}

/** What an item of a day says of when, as the phone's rows: « Toute la journée », « Jusqu'à 10:00 », « À partir de 18:00 », its hours. */
function timeOn(item: Occurrence, day: string, twelveHours: boolean): string {
  const kind = kindOf(item.key);
  if (kind === 'task' || kind === 'page') return item.allDay ? t('All day') : clockWords(formatClock(item.startAt), twelveHours);
  if (kind === 'event' && item.event.dayOff) return t('Day off');
  if (item.allDay || (item.firstDay < day && item.lastDay > day)) return t('All day');
  if (item.firstDay < day) return t('Until {clock}', { clock: clockWords(formatClock(item.endAt), twelveHours) });
  if (item.lastDay > day) return t('From {clock}', { clock: clockWords(formatClock(item.startAt), twelveHours) });
  return timeRange(item, twelveHours);
}

/** What is over on a day: everything of a day gone by; today, an event ended, a page's moment past; a task or a birthday never. */
function overOn(item: Occurrence, day: string, today: string, now: number): boolean {
  if (day !== today) return day < today;
  const kind = kindOf(item.key);
  if (kind === 'task' || kind === 'birthday') return false;
  if (kind === 'page') return !item.allDay && item.startAt <= now;
  return item.endAt <= now;
}

/** Where today's panel draws the now line: before the first item with a time that starts after now, else after the last; none when nothing has a time. */
function nowLineAt(items: readonly Occurrence[], day: string, today: string, now: number): number | null {
  if (day !== today) return null;
  const timed = items.map((item, index) => ({ item, index })).filter(({ item }) => !item.allDay && item.firstDay === day);
  if (timed.length === 0) return null;
  return timed.find(({ item }) => item.startAt > now)?.index ?? items.length;
}

const LAYER_GLYPHS: Readonly<Record<Exclude<ItemKind, 'event'>, GlyphName>> = { birthday: 'cake', task: 'boxChecked', page: 'page', sport: 'dumbbell' };

/** Where a row leads, as the phone's: an event's page, a birthday's; what another app lays, its popover (which opens that app). */
function openRow(item: Occurrence, element: HTMLElement): void {
  const kind = kindOf(item.key);
  if (kind === 'event') navigate(paths.event(item.seriesId, item.repeats ? item.occurrence : null));
  else if (kind === 'birthday') navigate(paths.birthday(item.key.split(':')[1]!));
  else openPeek(item.key, anchorOf(element));
}

interface PhoneRowProps {
  readonly item: Occurrence;
  readonly day: string;
  readonly color: LineColor;
  readonly over: boolean;
  readonly underWay: boolean;
  readonly twelveHours: boolean;
}

/** A thing of a day on its panel, the phone's `AgendaRow`: its calendar's stone or its layer's glyph in the 24 slot, its title over its time and place, « Y aller » at its end while it is not over. */
const PhoneRow = memo(
  function PhoneRow({ item, day, color, over, underWay, twelveHours }: PhoneRowProps) {
    const kind = kindOf(item.key);
    const place = kind === 'event' ? item.event.place.trim() : '';
    const time = timeOn(item, day, twelveHours);
    const directions = over ? '' : directionsTo(place);
    return (
      <li className={styles.phoneRowSlot}>
        <button type="button" className={styles.phoneRow} data-line={color ?? undefined} data-over={over || undefined} data-now={underWay || undefined} data-end={directions ? '' : undefined} onClick={event => openRow(item, event.currentTarget)}>
          <span className={styles.phoneMark} aria-hidden="true">
            {kind === 'event' ? <span className={styles.phoneStone} data-pebble={pebbleTurnOf(item.event.feedId ?? 'own')} /> : <Icon name={LAYER_GLYPHS[kind]} size={20} />}
          </span>
          <span className={styles.phoneWords}>
            <span className={`${styles.phoneTitle} ${underWay ? 't-body-strong' : 't-body'}`}>
              {item.event.title.trim() || t('Untitled')} <RootFaces type="calendarEvent" id={item.seriesId} size={16} />
            </span>
            <span className={`${styles.phoneMeta} t-meta tabular`}>{place ? `${time} · ${place}` : time}</span>
          </span>
        </button>
        {directions ? <DirectionsButton place={directions} className={styles.phoneRowEnd} /> : null}
      </li>
    );
  },
  (a, b) => sameItem(a.item, b.item) && a.day === b.day && a.color === b.color && a.over === b.over && a.underWay === b.underWay && a.twelveHours === b.twelveHours,
);

/**
 * The schedule on a phone-sized window, the phone's: the days ahead from the day shown that hold
 * something (and today), each under its heading (« Jeudi 10 décembre », how far it is at its end,
 * today's in the link's ink), which stays at the top while its day scrolls; each day's things on one
 * paper panel, a row each, today's with the now line where now falls; nothing at all on them, the
 * list's empty state. Reaching the end reads two more months.
 */
function PhoneSchedule({ from, today }: { from: string; today: string }) {
  const [span, setSpan] = useState(STEP_DAYS);
  const end = addDays(from, span);
  const items = useItems(from, end);
  const twelveHours = usePrefsStore(s => s.twelveHours);
  const colorOf = useColorOf();
  const { now } = useNow();
  const edges = useScrollEdges({ top: true });
  const groups = useMemo(() => {
    const held = daysHolding(items, from, span);
    if (held.length === 0) return held;
    // Today with nothing says so under its heading.
    if (today >= from && today < end && !held.some(group => group.day === today)) {
      held.push({ day: today, items: [] });
      held.sort((a, b) => (a.day < b.day ? -1 : 1));
    }
    return held;
  }, [items, from, span, end, today]);
  // Near the end, two more months.
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = foot.current;
    if (!target || typeof IntersectionObserver === 'undefined' || span >= MOST_DAYS) return undefined;
    const watch = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setSpan(value => Math.min(value + STEP_DAYS, MOST_DAYS));
    }, { rootMargin: '0px 0px 600px 0px' });
    watch.observe(target);
    return () => watch.disconnect();
  }, [span, groups.length]);
  const clock = clockWords(formatClock(now), twelveHours);
  return (
    <div ref={edges} className={styles.phoneSchedule}>
      {groups.length === 0 ? (
        <div className={styles.scheduleEmpty}>
          <EmptyState scene="reminders" title={t('Nothing planned')} text={t('No events on these days. The + button, at the bottom, adds one.')} />
        </div>
      ) : null}
      {groups.map(group => {
        const nowAt = nowLineAt(group.items, group.day, today, now);
        const line = <li className={styles.phoneNow} data-edge={nowAt === 0 ? 'first' : nowAt === group.items.length ? 'last' : undefined} aria-label={t('Now, {clock}', { clock })} />;
        return (
          <section key={group.day} className={styles.phoneDay} aria-label={longDay(group.day)}>
            <div className={styles.phoneDayHead} data-today={group.day === today || undefined}>
              <span className={styles.phoneDayTitle}>{scheduleDayTitle(group.day, today)}</span>
              <span className="t-meta">{dayDistance(group.day, today)}</span>
            </div>
            {group.items.length === 0 ? (
              <EmptyLine text={t('Nothing planned')} className={styles.phoneNone} />
            ) : (
              <ul className={`${styles.phonePanel} paper`} data-outline="panel">
                {group.items.map((item, index) => (
                  <Fragment key={item.key}>
                    {index === nowAt ? line : null}
                    <PhoneRow item={item} day={group.day} color={colorOf(item)} over={overOn(item, group.day, today, now)} underWay={kindOf(item.key) === 'event' && !item.allDay && item.startAt <= now && now < item.endAt} twelveHours={twelveHours} />
                  </Fragment>
                ))}
                {nowAt === group.items.length ? line : null}
              </ul>
            )}
          </section>
        );
      })}
      <div ref={foot} className={styles.phoneFoot} />
    </div>
  );
}
