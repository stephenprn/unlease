/**
 * What a person does in Radar on the phone, each one batch (`writeLocal`), as the web's: a subject
 * followed, changed, refreshed (`refreshAsked`: written offline, searched once the server hears of
 * it), read, paused, binned and taken back; the default hour. Briefings are the server's.
 */
import { getLocale } from '@unlease/core/i18n';
import { erasedCount } from '@unlease/core/services/erase';
import { createId } from '@unlease/core/services/ids';
import type { Fields } from '@unlease/core/sync/record';
import { deviceZone } from '@unlease/calendar/services/time';
import { RADAR_SETTINGS_ID, RADAR_SETTINGS_TYPE } from '@unlease/radar/models/settings';
import { cleanSubjectTitle, type RefreshRate, type Subject } from '@unlease/radar/models/subject';
import { eraseChanges } from '@unlease/radar/services/erase';
import { askStamp } from '@unlease/radar/services/schedule';
import { subjectFields } from '@unlease/radar/sync/entities';
import { BRIEFING_TYPE, SUBJECT_TYPE } from '@unlease/radar/sync/types';

import { purging } from '@shared/app/store/library';
import { getRecord, useLibraryStore, writeLocal, type LocalChange } from './libraryStore';

export type Undo = () => void;

export interface SubjectDraft {
  readonly title: string;
  readonly every: RefreshRate;
  readonly notifyAt: string | null;
  readonly notify: boolean;
  readonly endsOn: string | null;
}

const liveSubject = (id: string): Subject | undefined => {
  const subject = useLibraryStore.getState().subjects[id];
  return subject && subject.deletedAt === null ? subject : undefined;
};

function withUndo(changes: readonly LocalChange[], now: number): Undo {
  const previous: LocalChange[] = changes.map(change => {
    const record = getRecord(change.type, change.id);
    const patch: Fields = {};
    for (const field of Object.keys(change.patch)) patch[field] = record?.fields[field] ?? null;
    return { type: change.type, id: change.id, patch };
  });
  writeLocal(changes, now);
  return () => writeLocal(previous);
}

/** The zone the hours are in, with the first change that needs it. */
function zoneChange(): LocalChange[] {
  const zone = deviceZone();
  return zone && useLibraryStore.getState().settings.timeZone !== zone ? [{ type: RADAR_SETTINGS_TYPE, id: RADAR_SETTINGS_ID, patch: { timeZone: zone } }] : [];
}

export function createSubject(draft: SubjectDraft, now: number = Date.now()): string {
  const id = createId(now);
  const fields = subjectFields({ title: cleanSubjectTitle(draft.title), every: draft.every, notifyAt: draft.notifyAt, notify: draft.notify, paused: false, endsOn: draft.endsOn, lang: getLocale(), createdAt: now });
  writeLocal([{ type: SUBJECT_TYPE, id, patch: { ...fields, refreshAsked: now } }, ...zoneChange()], now);
  return id;
}

export function saveSubject(id: string, draft: SubjectDraft, now: number = Date.now()): void {
  const subject = liveSubject(id);
  if (!subject) return;
  const patch: Fields = {};
  const title = cleanSubjectTitle(draft.title);
  if (title !== subject.title) patch.title = title;
  if (draft.every !== subject.every) patch.every = draft.every;
  if (draft.notifyAt !== subject.notifyAt) patch.notifyAt = draft.notifyAt;
  if (draft.notify !== subject.notify) patch.notify = draft.notify;
  if (draft.endsOn !== subject.endsOn) patch.endsOn = draft.endsOn;
  // New words are searched again at once, and Claude gives them an emoji again (never over one the person picked): the last briefing and its emoji were about the old ones.
  if (patch.title !== undefined) {
    patch.refreshAsked = askStamp(subject, now);
    if (!subject.emojiPicked) patch.emoji = null;
  }
  if (Object.keys(patch).length > 0) writeLocal([{ type: SUBJECT_TYPE, id, patch }, ...zoneChange()], now);
}

export function refreshSubject(id: string, now: number = Date.now()): void {
  const subject = liveSubject(id);
  if (subject) writeLocal([{ type: SUBJECT_TYPE, id, patch: { refreshAsked: askStamp(subject, now) } }], now);
}

export function markRead(id: string, now: number = Date.now()): void {
  const subject = liveSubject(id);
  if (!subject) return;
  let latest = 0;
  for (const briefing of Object.values(useLibraryStore.getState().briefings)) if (briefing.subjectId === id && briefing.deletedAt === null) latest = Math.max(latest, briefing.at);
  if (latest === 0 || (subject.readAt !== null && subject.readAt >= latest)) return;
  writeLocal([{ type: SUBJECT_TYPE, id, patch: { readAt: now } }], now);
}

export const setPaused = (id: string, paused: boolean, now: number = Date.now()): Undo => withUndo([{ type: SUBJECT_TYPE, id, patch: { paused } }], now);
/** The person's own emoji for it, kept from then on; null hands the choice back to Claude, made on its next search. */
export const setSubjectEmoji = (id: string, emoji: string | null, now: number = Date.now()): Undo => withUndo([{ type: SUBJECT_TYPE, id, patch: { emoji, emojiPicked: emoji !== null } }], now);
export const setNotify = (id: string, notify: boolean, now: number = Date.now()): Undo => withUndo([{ type: SUBJECT_TYPE, id, patch: { notify } }], now);
export const trashSubject = (id: string, now: number = Date.now()): Undo => withUndo([{ type: SUBJECT_TYPE, id, patch: { trashedAt: now } }], now);
export const restoreSubject = (id: string, now: number = Date.now()): Undo => withUndo([{ type: SUBJECT_TYPE, id, patch: { trashedAt: null } }], now);

export function deleteForGood(id: string, now: number = Date.now()): void {
  const briefings = Object.values(useLibraryStore.getState().briefings).filter(briefing => briefing.subjectId === id && briefing.deletedAt === null);
  writeLocal([{ type: SUBJECT_TYPE, id, patch: { deletedAt: now } }, ...briefings.map(briefing => ({ type: BRIEFING_TYPE, id: briefing.id, patch: { deletedAt: now } }))], now);
}

export function emptyBin(now: number = Date.now()): number {
  const binned = Object.values(useLibraryStore.getState().subjects).filter(subject => subject.deletedAt === null && subject.trashedAt !== null);
  // A bin emptied never reaches what someone else shares (`purging`), should a subject ever be shared.
  purging(() => {
    for (const subject of binned) deleteForGood(subject.id, now);
  });
  return binned.length;
}

export function setDefaultHour(notifyAt: string, now: number = Date.now()): void {
  writeLocal([{ type: RADAR_SETTINGS_TYPE, id: RADAR_SETTINGS_ID, patch: { notifyAt, timeZone: deviceZone() || useLibraryStore.getState().settings.timeZone } }], now);
}

export function eraseRadar(chosen: ReadonlySet<string>, now: number = Date.now()): number {
  const state = useLibraryStore.getState();
  const changes = eraseChanges(Object.values(state.subjects), Object.values(state.briefings), chosen, now);
  writeLocal(
    changes.map(change => ({ type: change.type, id: change.id, patch: change.patch })),
    now,
  );
  return erasedCount(changes);
}
