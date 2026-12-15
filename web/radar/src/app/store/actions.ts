/**
 * Every change the person makes in Radar: each one `writeLocal` batch (one clock tick, pending,
 * synced), those that can be taken back returning their undo. A refresh is a write too
 * (`refreshAsked`): made offline, it reaches the server with the next sync, which searches then.
 * Never mutate subjects another way; briefings are the server's.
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

import { getRecord, writeLocal, type LocalChange } from '@shared/app/store/records';
import { briefingList, subjectList, useRadarStore } from './library';

export type Undo = () => void;

/** What the subject's form sets. */
export interface SubjectDraft {
  readonly title: string;
  readonly every: RefreshRate;
  /** null: the default hour. */
  readonly notifyAt: string | null;
  readonly notify: boolean;
  readonly endsOn: string | null;
}

const liveSubject = (id: string): Subject | undefined => {
  const subject = useRadarStore.getState().subjects[id];
  return subject && subject.deletedAt === null ? subject : undefined;
};

/** Exactly these fields of these records back to what they were. */
function undoFor(changes: readonly LocalChange[]): Undo {
  const previous: LocalChange[] = changes.map(change => {
    const record = getRecord(change.type, change.id);
    const patch: Fields = {};
    for (const field of Object.keys(change.patch)) patch[field] = record?.fields[field] ?? null;
    return { type: change.type, id: change.id, patch };
  });
  return () => writeLocal(previous);
}

function writeWithUndo(changes: readonly LocalChange[], now: number): Undo {
  const undo = undoFor(changes);
  writeLocal(changes, now);
  return undo;
}

/**
 * The zone the hours are in, written with the first change that needs it (and when this device's
 * changed), so the server counts the hours where the person is.
 */
function zoneChange(): LocalChange[] {
  const zone = deviceZone();
  const settings = useRadarStore.getState().settings;
  return zone && settings.timeZone !== zone ? [{ type: RADAR_SETTINGS_TYPE, id: RADAR_SETTINGS_ID, patch: { timeZone: zone } }] : [];
}

/** A new subject, followed from now on: the server searches it at once. Returns its id. */
export function createSubject(draft: SubjectDraft, now: number = Date.now()): string {
  const id = createId(now);
  const fields = subjectFields({ title: cleanSubjectTitle(draft.title), every: draft.every, notifyAt: draft.notifyAt, notify: draft.notify, paused: false, endsOn: draft.endsOn, lang: getLocale(), createdAt: now });
  writeLocal([{ type: SUBJECT_TYPE, id, patch: { ...fields, refreshAsked: now } }, ...zoneChange()], now);
  return id;
}

/** The form's « Enregistrer »: only what changed. */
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

/** « Actualiser »: the server searches it as soon as it hears of it. */
export function refreshSubject(id: string, now: number = Date.now()): void {
  const subject = liveSubject(id);
  if (!subject) return;
  writeLocal([{ type: SUBJECT_TYPE, id, patch: { refreshAsked: askStamp(subject, now) } }], now);
}

/** Its briefings read up to now, on every device: what rings and what is marked new follows. */
export function markRead(id: string, now: number = Date.now()): void {
  const subject = liveSubject(id);
  if (!subject) return;
  const latest = briefingList(useRadarStore.getState()).reduce((at, briefing) => (briefing.subjectId === id && briefing.deletedAt === null ? Math.max(at, briefing.at) : at), 0);
  if (latest === 0 || (subject.readAt !== null && subject.readAt >= latest)) return;
  writeLocal([{ type: SUBJECT_TYPE, id, patch: { readAt: now } }], now);
}

export function setPaused(id: string, paused: boolean, now: number = Date.now()): Undo {
  return writeWithUndo([{ type: SUBJECT_TYPE, id, patch: { paused } }], now);
}

/** The person's own emoji for it, kept from then on; null hands the choice back to Claude, made on its next search. */
export function setSubjectEmoji(id: string, emoji: string | null, now: number = Date.now()): Undo {
  return writeWithUndo([{ type: SUBJECT_TYPE, id, patch: { emoji, emojiPicked: emoji !== null } }], now);
}

export function setNotify(id: string, notify: boolean, now: number = Date.now()): Undo {
  return writeWithUndo([{ type: SUBJECT_TYPE, id, patch: { notify } }], now);
}

export function trashSubject(id: string, now: number = Date.now()): Undo {
  return writeWithUndo([{ type: SUBJECT_TYPE, id, patch: { trashedAt: now } }], now);
}

export function restoreSubject(id: string, now: number = Date.now()): Undo {
  return writeWithUndo([{ type: SUBJECT_TYPE, id, patch: { trashedAt: null } }], now);
}

/** Out of the bin for good, its briefings with it. */
export function deleteForGood(id: string, now: number = Date.now()): void {
  const briefings = briefingList(useRadarStore.getState()).filter(briefing => briefing.subjectId === id && briefing.deletedAt === null);
  writeLocal([{ type: SUBJECT_TYPE, id, patch: { deletedAt: now } }, ...briefings.map(briefing => ({ type: BRIEFING_TYPE, id: briefing.id, patch: { deletedAt: now } }))], now);
}

/** « Vider la corbeille »: how many subjects went. */
export function emptyBin(now: number = Date.now()): number {
  const binned = subjectList(useRadarStore.getState()).filter(subject => subject.deletedAt === null && subject.trashedAt !== null);
  for (const subject of binned) deleteForGood(subject.id, now);
  return binned.length;
}

/** The hour its news rings by default, and this device's zone with it. */
export function setDefaultHour(notifyAt: string, now: number = Date.now()): void {
  writeLocal([{ type: RADAR_SETTINGS_TYPE, id: RADAR_SETTINGS_ID, patch: { notifyAt, timeZone: deviceZone() || useRadarStore.getState().settings.timeZone } }], now);
}

/** « Effacer des données »: the parts chosen, in one batch; how many records went. */
export function eraseRadar(chosen: ReadonlySet<string>, now: number = Date.now()): number {
  const state = useRadarStore.getState();
  const changes = eraseChanges(subjectList(state), briefingList(state), chosen, now);
  writeLocal(
    changes.map(change => ({ type: change.type, id: change.id, patch: change.patch })),
    now,
  );
  return erasedCount(changes);
}
