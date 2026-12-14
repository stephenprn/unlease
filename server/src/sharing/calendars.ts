/**
 * A person's calendar shared with another person of the server (`calendarShare`, Agenda's): the
 * owner invites (a record of theirs, made on any of their devices, offline too); the server lays the
 * invitation in the other person's Agenda as a calendar of kind `person` not accepted yet; that
 * person accepts (they set `accepted`) or declines (they delete it), on any of their devices; the
 * server writes where it stands back on the owner's record (`state`).
 *
 * Once accepted, the other person's calendar holds a copy of the owner's own events (never their
 * subscriptions, their holidays, the bin, nor an event already shared with that person on its own),
 * written like a subscribed calendar's (`applyFeedPlan`): each change of the owner's rewrites only
 * what moved, so the other person has them offline, in their views, widgets and search, and can
 * never change them. Sharing only when one is busy leaves the titles, places and words out.
 *
 * It works across two worlds, so it lives with the platform: it hears each world's pushes, and
 * brings an owner's shares in line (`reconcile`), which is safe to run any number of times.
 */
import { addDays, instantToDay } from '@unlease/calendar/services/time';
import { FEED_MAX_EVENTS, FEED_PAST_DAYS, feedKey, type FeedDraft } from '@unlease/calendar/services/feeds';
import { PERSON_FEED_PREFIX, type ShareDetail } from '@unlease/calendar/models/events';
import { isLineColor } from '@unlease/design/colors';
import { hlcNode } from '@unlease/core/sync/hlc';
import type { Fields, SyncRecord } from '@unlease/core/sync/record';
import type { AccountStore, UserRow } from '../accounts/store';
import { applyFeedPlan, dropFeedEvents } from '../apps/calendar/feeds';
import { log } from '../log';
import type { StoredRecord } from '../sync/records';
import type { World } from '../worlds/world';
import type { Worlds } from '../worlds/worlds';
import type { ShareStore } from './store';

/** An id minted on a device (UUID). */
const MINTED = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SHARE = 'calendarShare';
const FEED = 'calendarFeed';
const EVENT = 'calendarEvent';

/** A change of the owner's events is copied after this pause, so a burst of edits is one copy. */
const COPY_DELAY_MS = 1_500;

const live = (record: StoredRecord | undefined): record is StoredRecord => record !== undefined && typeof record.fields.deletedAt !== 'number';
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export interface CalendarSharingOptions {
  readonly accounts: AccountStore;
  readonly worlds: Worlds;
  /** Events shared on their own (`Sharing`): one already shared with a person is not copied to them twice. */
  readonly shares: ShareStore;
  readonly now?: () => number;
  /** The pause before an owner's edits are copied; tests set 0. */
  readonly copyDelayMs?: number;
}

export class CalendarSharing {
  private readonly now: () => number;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly heard = new WeakSet<World>();

  constructor(private readonly options: CalendarSharingOptions) {
    this.now = options.now ?? Date.now;
  }

  /** Hears every world, those open and those opened later, and brings every owner's shares in line once. */
  start(): void {
    const { worlds } = this.options;
    worlds.onOpen(world => this.hear(world));
    for (const world of worlds.all()) this.hear(world);
    this.reconcileAll();
  }

  stop(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private hear(world: World): void {
    if (this.heard.has(world)) return;
    this.heard.add(world);
    world.sync.onStored(stored => this.stored(world, stored));
  }

  /** What a push brought into a world: an invitation made or changed, an answer to one, or the owner's events moving. */
  private stored(world: World, stored: readonly SyncRecord[]): void {
    let invitations = false;
    let events = false;
    const owners = new Set<string>();
    for (const record of stored) {
      if (record.type === SHARE) invitations = true;
      else if (record.type === EVENT) events ||= !record.fields.feedId;
      else if (record.type === FEED) {
        // An answer (accepted, deleted) on a person's calendar: its owner's shares follow.
        const feed = world.records.get(FEED, record.id);
        const owner = feed && feed.fields.kind === 'person' && text(feed.fields.url).startsWith(PERSON_FEED_PREFIX) ? text(feed.fields.url).slice(PERSON_FEED_PREFIX.length) : '';
        if (owner) owners.add(owner);
      }
    }
    if (invitations) this.reconcile(world.userId);
    else if (events && this.sharesOf(world).length > 0) this.later(world.userId);
    for (const owner of owners) this.reconcile(owner);
  }

  private later(ownerId: string): void {
    const delay = this.options.copyDelayMs ?? COPY_DELAY_MS;
    if (delay <= 0) {
      this.reconcile(ownerId);
      return;
    }
    clearTimeout(this.timers.get(ownerId));
    const timer = setTimeout(() => {
      this.timers.delete(ownerId);
      this.reconcile(ownerId);
    }, delay);
    timer.unref();
    this.timers.set(ownerId, timer);
  }

  private sharesOf(world: World): StoredRecord[] {
    return world.records.ofType(SHARE);
  }

  /** Every owner's shares brought in line: at start, and hourly (an edit the server made itself, a person renamed or removed). */
  reconcileAll(): void {
    for (const user of this.options.accounts.all()) this.reconcile(user.id);
    this.sweep();
  }

  /** A calendar left by an owner whose account is gone: no one reconciles it any more, so it goes, with what it held. */
  private sweep(): void {
    const { accounts, worlds } = this.options;
    const now = this.now();
    for (const user of accounts.all()) {
      try {
        const world = worlds.of(user);
        for (const feed of world.records.ofType(FEED)) {
          if (!live(feed) || feed.fields.kind !== 'person') continue;
          const owner = text(feed.fields.url).startsWith(PERSON_FEED_PREFIX) ? text(feed.fields.url).slice(PERSON_FEED_PREFIX.length) : '';
          if (!owner || !accounts.get(owner)) this.remove(world, feed.id, now);
        }
      } catch (error) {
        log.error('sweeping shared calendars failed', { user: user.username, error });
      }
    }
  }

  /**
   * An owner's shares as they should stand in the other people's Agendas: the invitation laid, the
   * accepted calendars holding the owner's events as they are now, the revoked and the declined gone.
   */
  reconcile(ownerId: string): void {
    const { accounts, worlds } = this.options;
    const owner = accounts.get(ownerId);
    if (!owner) return;
    try {
      const world = worlds.of(owner);
      const now = this.now();
      let drafts: Map<ShareDetail, FeedDraft[]> | null = null;
      for (const share of this.sharesOf(world)) {
        const person = accounts.get(text(share.fields.personId));
        // An invitation's id is minted on a device: never one that could name a calendar the server seeds (the holidays').
        if (!person || person.id === owner.id || !MINTED.test(share.id)) {
          // Their account is gone: nothing left to share with.
          if (live(share)) this.say(world, share, 'declined');
          continue;
        }
        const theirs = worlds.of(person);
        const feed = theirs.records.get(FEED, share.id);
        // A calendar of theirs that happens to bear this id (their holidays') is never this share's to write.
        if (feed && (feed.fields.kind !== 'person' || feed.fields.url !== `${PERSON_FEED_PREFIX}${owner.id}`)) {
          if (live(share)) this.say(world, share, 'declined');
          continue;
        }
        if (!live(share) || person.disabled) {
          // Revoked: the other person's calendar goes, with what it held.
          if (live(feed)) this.remove(theirs, share.id, now);
          continue;
        }
        if (share.fields.state === 'declined') {
          // A no is final for this invitation: bringing the calendar back by hand brings nothing; the owner invites again.
          if (live(feed)) this.remove(theirs, share.id, now);
          continue;
        }
        // Anything but every detail, said or not: only when busy.
        const detail: ShareDetail = share.fields.detail === 'details' ? 'details' : 'busy';
        if (feed && !live(feed)) {
          const stamp = (feed as StoredRecord).clocks.deletedAt;
          const by = typeof stamp === 'string' ? hlcNode(stamp) : null;
          if (by !== theirs.clock.node) {
            // Deleted by the other person: declined (or no longer wanted).
            dropFeedEvents(theirs.sync, theirs.records, share.id, now);
            this.say(world, share, 'declined');
            continue;
          }
          // Taken away by the server itself (a share stopped then taken back, an account disabled then enabled): laid again as it was.
          theirs.sync.apply([{ type: FEED, id: share.id, patch: () => ({ deletedAt: null }) }]);
        }
        this.lay(theirs, share.id, owner, detail, now);
        const accepted = theirs.records.get(FEED, share.id)?.fields.accepted === true;
        this.say(world, share, accepted ? 'accepted' : 'pending');
        if (!accepted) continue;
        drafts ??= new Map();
        if (!drafts.has(detail)) drafts.set(detail, this.drafts(world, detail, now));
        const kept = drafts.get(detail)!.filter(draft => !this.sharedAlone(owner, draft.uid, person.id));
        const changed = applyFeedPlan(theirs.sync, theirs.records, share.id, kept.map(draft => ({ ...draft, fields: { ...draft.fields, feedId: share.id } })), now);
        // When it was last brought in line, said once it moved (or the first time): never a write for nothing.
        if (changed > 0 || typeof feed?.fields.refreshedAt !== 'number') theirs.sync.apply([{ type: FEED, id: share.id, patch: () => ({ refreshedAt: now, error: '' }) }]);
        if (changed > 0) log.debug('a shared calendar copied', { owner: owner.username, to: person.username, changed });
      }
    } catch (error) {
      log.error('sharing a calendar failed', { owner: owner.username, error });
    }
  }

  /** The other person's calendar: made as an invitation the first time, its name, colour and detail kept as the owner's. */
  private lay(theirs: World, id: string, owner: UserRow, detail: ShareDetail, now: number): void {
    const color = isLineColor(owner.color) ? owner.color : 'blue';
    theirs.sync.apply([
      {
        type: FEED,
        id,
        create: true,
        patch: (current): Fields =>
          current.seq > 0
            ? { name: owner.name, detail }
            : { kind: 'person', name: owner.name, url: `${PERSON_FEED_PREFIX}${owner.id}`, account: '', color, hidden: false, position: 'a0', refreshedAt: null, error: '', accepted: false, detail, createdAt: now, deletedAt: null },
      },
    ]);
  }

  private remove(theirs: World, id: string, now: number): void {
    dropFeedEvents(theirs.sync, theirs.records, id, now);
    theirs.sync.apply([{ type: FEED, id, patch: current => (typeof current.fields.deletedAt === 'number' ? null : { deletedAt: now }) }]);
  }

  /** Where an invitation stands, written on the owner's record when it changed. */
  private say(world: World, share: StoredRecord, state: 'pending' | 'accepted' | 'declined'): void {
    if (share.fields.state === state) return;
    world.sync.apply([{ type: SHARE, id: share.id, patch: () => ({ state }) }]);
  }

  /** Whether one of the owner's events is already shared with that person on its own (they have it, and may edit it). */
  private sharedAlone(owner: UserRow, eventId: string, personId: string): boolean {
    const share = this.options.shares.byRoot(owner.id, { type: EVENT, id: eventId });
    return share !== undefined && this.options.shares.member(share.id, personId) !== undefined;
  }

  /**
   * The owner's own events as a calendar serves them: each by its id, a changed occurrence by its
   * series' id and the occurrence it replaces. Busy alone: when, never what, where or with whom.
   */
  private drafts(world: World, detail: ShareDetail, now: number): FeedDraft[] {
    const since = addDays(instantToDay(now, 'UTC'), -FEED_PAST_DAYS);
    const events = world.records
      .ofType(EVENT)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .filter(record => live(record) && !record.fields.feedId && (record.fields.trashedAt === null || record.fields.trashedAt === undefined));
    const byId = new Map(events.map(record => [record.id, record]));
    const drafts: FeedDraft[] = [];
    const seen = new Set<string>();
    for (const record of events) {
      const f = record.fields;
      const seriesId = text(f.recurringId);
      // A changed occurrence without its series (trashed, or not the owner's): left out.
      if (seriesId && !byId.has(seriesId)) continue;
      if (!seriesId && !text(f.rrule) && text(f.end).slice(0, 10) < since) continue;
      const uid = seriesId || record.id;
      const recurrenceId = seriesId ? text(f.originalStart) : '';
      const busy = detail === 'busy';
      // Two changed copies of one occurrence (made on two devices): one is served, always the same.
      const key = feedKey(uid, recurrenceId);
      if (seen.has(key)) continue;
      seen.add(key);
      drafts.push({
        key,
        uid,
        recurrenceId,
        fields: {
          title: busy ? '' : text(f.title),
          description: busy ? '' : text(f.description),
          place: busy ? '' : text(f.place),
          start: f.start,
          end: f.end,
          timeZone: f.timeZone,
          rrule: seriesId ? '' : text(f.rrule),
          exdates: Array.isArray(f.exdates) ? f.exdates : [],
          originalStart: f.originalStart ?? '',
          // The other person's own to set, never the owner's: reminders, labels, people, files.
          reminders: [],
          labelIds: [],
          contactIds: [],
          files: [],
          uid,
          url: '',
          color: null,
          // The owner's day off is theirs: it never silences the other person's alarms.
          dayOff: false,
          trashedAt: null,
        },
      });
      if (drafts.length >= FEED_MAX_EVENTS) break;
    }
    return drafts;
  }
}
