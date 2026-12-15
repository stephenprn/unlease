/** How an item is painted: its pigment from the theme (a label's, a calendar's, a layer's), the accent for none. */
import type { LineColor } from '@unlease/design/colors';
import { mix } from '@unlease/design/palette';
import { t } from '@unlease/core/i18n';
import { birthdayTitle, clockWords, timeRange } from '@unlease/calendar/services/eventText';
import { formatClock } from '@unlease/core/services/format';
import { LAYER_COLORS, type AgendaItem } from '@app/agenda';

import type { Theme } from '@shared/ui/theme/theme';

export interface Paint {
  readonly fill: string;
  readonly on: string;
  readonly tint: string;
  readonly text: string;
}

export function paintOf(theme: Theme, color: LineColor | null): Paint {
  // None: the accent's edge on its own pale wash, as the web's chip (`--action` 18% into the paper).
  if (!color) return { fill: theme.color.action, on: theme.color.onAction, tint: mix(theme.color.paper, theme.color.action, 0.18), text: theme.color.link };
  const swatch = theme.line[color];
  return { fill: swatch.fill, on: swatch.on, tint: swatch.tint, text: swatch.text };
}

export function itemColor(item: AgendaItem): LineColor | null {
  return item.kind === 'event' ? item.color : LAYER_COLORS[item.kind];
}

/** What an item is called in a view. */
export function itemTitle(item: AgendaItem): string {
  switch (item.kind) {
    case 'event':
      return item.occurrence.event.title.trim() || t('Untitled');
    case 'birthday':
      return birthdayTitle(item.birthday.name, item.birthday.age);
    case 'task':
      return item.task.title || t('Untitled');
    case 'page':
      return item.page.title || t('Untitled');
    case 'sport':
      return item.session.title;
  }
}

/** A day off (« Jour de congé », all day): its chips wear the sun, as the web's, and a list says so for its time. */
export function isDayOff(item: AgendaItem): boolean {
  return item.kind === 'event' && item.occurrence.allDay && item.occurrence.event.dayOff;
}

/** Its time in a list: « 14:30 – 15:30 », « Toute la journée », « Jour de congé ». */
export function itemTime(item: AgendaItem, day: string, twelveHours: boolean): string {
  switch (item.kind) {
    case 'event': {
      const occurrence = item.occurrence;
      if (isDayOff(item)) return t('Day off');
      if (occurrence.allDay || (occurrence.firstDay < day && occurrence.lastDay > day)) return t('All day');
      if (occurrence.firstDay < day) return t('Until {clock}', { clock: clockWords(formatClock(occurrence.endAt), twelveHours) });
      if (occurrence.lastDay > day) return t('From {clock}', { clock: clockWords(formatClock(occurrence.startAt), twelveHours) });
      return timeRange(occurrence, twelveHours);
    }
    case 'task':
      return item.task.time ? clockWords(item.task.time, twelveHours) : t('All day');
    case 'page':
      return item.page.time ? clockWords(item.page.time, twelveHours) : t('All day');
    case 'birthday':
      return t('All day');
    case 'sport':
      return `${clockWords(item.session.start.slice(11, 16), twelveHours)} – ${clockWords(item.session.end.slice(11, 16), twelveHours)}`;
  }
}
