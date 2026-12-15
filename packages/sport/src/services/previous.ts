/**
 * Last time: what was done of an exercise in the latest session that holds it, the sets ticked done.
 * A session laid out takes its numbers from it, and each set shows it beside its own (« 40 × 12 »),
 * as Strong's and Hevy's « Précédent » column.
 */
import type { Session, SessionSet, SetValues } from '../models/session';
import { isLive } from '../models/session';

export interface Performance {
  readonly sessionId: string;
  readonly at: number;
  /** Its sets done, in their order. */
  readonly sets: readonly SessionSet[];
}

/**
 * The latest performance of `exercise` before `before` (a moment; the running session's start), in
 * the sessions given: the latest session holding a done set of it, neither binned nor gone.
 */
export function lastPerformance(sessions: readonly Session[], exercise: string, options: { readonly before?: number; readonly except?: string } = {}): Performance | null {
  let best: Performance | null = null;
  for (const session of sessions) {
    if (!isLive(session) || session.id === options.except) continue;
    if (options.before !== undefined && session.startedAt >= options.before) continue;
    if (best && session.startedAt <= best.at) continue;
    const sets = session.exercises.filter(entry => entry.exercise === exercise).flatMap(entry => entry.sets.filter(set => set.done));
    if (sets.length > 0) best = { sessionId: session.id, at: session.startedAt, sets };
  }
  return best;
}

/** Last time's set at the same place among the sets of the same kind (the 2nd working set to the 2nd), or the last one when there were fewer. */
export function previousSet(last: Performance | null, sets: readonly Pick<SessionSet, 'kind'>[], index: number): SetValues | null {
  if (!last) return null;
  const kind = sets[index]?.kind ?? 'work';
  const rank = sets.slice(0, index).filter(set => set.kind === kind).length;
  const same = last.sets.filter(set => set.kind === kind);
  return same[rank] ?? same[same.length - 1] ?? null;
}
