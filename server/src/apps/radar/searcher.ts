/**
 * Radar's searches on the server: a tick each minute looks for subjects due (`searchDue`: on their
 * slot, or asked by a device), and searches them two at a time. A subject being searched says so
 * (`status: 'searching'`), and its result is written under the server's clock: a briefing when there
 * is news, the subject's `checkedAt` either way, its `error` when it failed (tried again an hour
 * later, or at once when asked). Billed within the monthly budget, under task `radar`.
 */
import { createId } from '@unlease/core/services/ids';
import type { Briefing } from '@unlease/radar/models/briefing';
import type { RadarSettings } from '@unlease/radar/models/settings';
import type { Subject } from '@unlease/radar/models/subject';
import { searchDue } from '@unlease/radar/services/schedule';
import { briefingFields, briefingFromRecord, radarSettingsFromRecord, subjectFromRecord } from '@unlease/radar/sync/entities';
import { BRIEFING_TYPE, RADAR_SETTINGS_ID, SUBJECT_TYPE } from '@unlease/radar/sync/types';
import { RADAR_SETTINGS_TYPE } from '@unlease/radar/models/settings';
import { BudgetSpentError, ModelError } from '../../claude/client';
import { BUDGET_SPENT, NO_KEY } from '../../claude/outcome';
import type { ClaudeContext } from '../../claude/provider';
import type { CallUsage, UsageStore } from '../../claude/usage';
import { log } from '../../log';
import type { RecordStore } from '../../sync/records';
import type { ServerEdit, SyncService } from '../../sync/service';
import { searchSubject, type Found } from './briefing';

/** Its rows in the suite's spending (`analyses.task`). */
export const RADAR_TASK = 'radar';
/** Searches at once: each runs a few minutes of web searching. */
export const RADAR_CONCURRENCY = 2;
const TICK_MS = 60_000;
/** A search gives up after this: the next try comes an hour later. */
const DEADLINE_MS = 240_000;

export interface RadarSearcherOptions {
  readonly sync: SyncService;
  readonly records: RecordStore;
  readonly usage: UsageStore;
  readonly claude: () => ClaudeContext;
  readonly now: () => number;
  /** Tests run each search by hand. */
  readonly tickMs?: number;
}

export class RadarSearcher {
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly queued: string[] = [];
  private readonly running = new Map<string, Promise<void>>();
  private abort = new AbortController();
  private on = false;

  constructor(private readonly options: RadarSearcherOptions) {}

  settings(): RadarSettings {
    return radarSettingsFromRecord(this.options.records.get(RADAR_SETTINGS_TYPE, RADAR_SETTINGS_ID));
  }

  subjects(): Subject[] {
    return this.options.records.ofType(SUBJECT_TYPE).map(subjectFromRecord);
  }

  briefingsOf(subjectId: string): Briefing[] {
    return this.options.records
      .ofType(BRIEFING_TYPE)
      .map(briefingFromRecord)
      .filter(briefing => briefing.subjectId === subjectId && briefing.deletedAt === null)
      .sort((a, b) => b.at - a.at);
  }

  start(): void {
    if (this.on) return;
    this.on = true;
    this.abort = new AbortController();
    // A search the server stopped in the middle of (a restart) is no longer under way.
    const stale = this.subjects().filter(subject => subject.status === 'searching' && !this.running.has(subject.id));
    if (stale.length > 0) this.options.sync.apply(stale.map(subject => ({ type: SUBJECT_TYPE, id: subject.id, patch: () => ({ status: 'idle' }) })));
    this.timer = setInterval(() => this.tick(), this.options.tickMs ?? TICK_MS);
    this.timer.unref?.();
    this.tick();
  }

  async stop(): Promise<void> {
    this.on = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.queued.length = 0;
    this.abort.abort();
    await Promise.allSettled([...this.running.values()]);
  }

  /** Looks for subjects due, and starts what it can. */
  tick(): void {
    if (!this.on) return;
    const now = this.options.now();
    const settings = this.settings();
    for (const subject of this.subjects()) {
      if (this.running.has(subject.id) || this.queued.includes(subject.id)) continue;
      if (searchDue(subject, settings, now)) this.queued.push(subject.id);
    }
    this.drain();
  }

  /** The searches that ran or are running, for tests. */
  async idle(): Promise<void> {
    while (this.running.size > 0) await Promise.allSettled([...this.running.values()]);
  }

  private drain(): void {
    while (this.on && this.running.size < RADAR_CONCURRENCY && this.queued.length > 0) {
      const id = this.queued.shift()!;
      const job = this.search(id).finally(() => {
        this.running.delete(id);
        this.drain();
      });
      this.running.set(id, job);
    }
  }

  private patchSubject(id: string, fields: Record<string, unknown>): void {
    this.options.sync.apply([{ type: SUBJECT_TYPE, id, patch: current => (typeof current.fields.deletedAt === 'number' ? null : fields) }]);
  }

  private async search(id: string): Promise<void> {
    const record = this.options.records.get(SUBJECT_TYPE, id);
    if (!record) return;
    const subject = subjectFromRecord(record);
    const settings = this.settings();
    const { usage } = this.options;
    const started = this.options.now();
    // The ask it answers counts as tried too, stamped by a device whose clock may run ahead of this one's.
    this.patchSubject(id, { status: 'searching', triedAt: Math.max(started, subject.refreshAsked ?? 0) });
    const fail = (error: string): void => this.patchSubject(id, { status: 'failed', error });
    const { client, budgetUsd } = this.options.claude();
    if (!client) return fail(NO_KEY);
    const hold = usage.hold(budgetUsd);
    if (!hold) return fail(BUDGET_SPENT);
    const previous = this.briefingsOf(id)[0] ?? null;
    const deadline = AbortSignal.any([this.abort.signal, AbortSignal.timeout(DEADLINE_MS)]);
    const recordUsage = (ok: boolean, error: string | null, spent: CallUsage | null): void =>
      usage.record(RADAR_TASK, { usage: spent, ok, error, durationMs: this.options.now() - started, result: null });
    try {
      const { found, usage: spent } = await searchSubject(
        client.holding(hold),
        { title: subject.title, lang: subject.lang, since: subject.checkedAt, previous, now: started, timeZone: settings.timeZone, pickEmoji: subject.emoji === null && !subject.emojiPicked },
        deadline,
      );
      recordUsage(true, null, spent);
      this.write(subject, found, started);
      log.info('radar subject searched', { news: found.news, sources: found.sources.length, costUsd: Math.round(spent.costUsd * 10_000) / 10_000 });
    } catch (error) {
      if (this.abort.signal.aborted && !this.on) {
        // Stopped with the server: tried again once it is back.
        this.patchSubject(id, { status: 'idle', triedAt: subject.triedAt });
        recordUsage(false, 'Stopped', error instanceof ModelError ? error.usage : null);
        return;
      }
      if (!(error instanceof ModelError)) log.error('radar search crashed', { error });
      const message = deadline.aborted ? 'Claude took too long' : error instanceof BudgetSpentError ? BUDGET_SPENT : error instanceof ModelError ? error.message : 'Search error';
      recordUsage(false, message, error instanceof ModelError ? error.usage : null);
      fail(message);
    } finally {
      hold.release();
    }
  }

  /**
   * The briefing when there is news, and the subject's state, in one write. Claude's emoji goes in
   * only while the subject still has none and the person picked none: words changed during the
   * search asked for a new one.
   */
  private write(subject: Subject, found: Found, at: number): void {
    const done = this.options.now();
    const subjectPatch = { status: 'idle', error: null, checkedAt: at, ...(found.news ? { newsAt: done } : {}) };
    const edits: ServerEdit[] = [
      {
        type: SUBJECT_TYPE,
        id: subject.id,
        patch: current => {
          if (typeof current.fields.deletedAt === 'number') return null;
          const emojiFits = found.emoji !== null && (current.fields.emoji ?? null) === null && current.fields.emojiPicked !== true && current.fields.title === subject.title;
          return emojiFits ? { ...subjectPatch, emoji: found.emoji } : subjectPatch;
        },
      },
    ];
    if (found.news) {
      const fields = briefingFields({
        subjectId: subject.id,
        at: done,
        since: subject.checkedAt,
        lang: subject.lang,
        headline: found.headline,
        points: found.points,
        sources: found.sources,
        dates: found.dates,
        important: found.important,
        deletedAt: null,
      });
      edits.push({ type: BRIEFING_TYPE, id: createId(done), patch: () => fields, create: true });
    }
    this.options.sync.apply(edits);
  }
}
