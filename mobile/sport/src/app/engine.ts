/**
 * Sport's engine on this phone (`NativeSportEngine`, Kotlin in `com.stephenprn.sport.engine`): handed
 * the session running and its rest whenever either changes, it keeps the session's notification with
 * its time counting by itself, rings a rest's end with the app closed, in the steps the settings plan,
 * and tells what its notification's buttons did, which the rest follows here. No session, it stops.
 */
import { t, tc } from '@unlease/core/i18n';
import type { Session } from '@unlease/sport/models/session';
import type { SportSettings } from '@unlease/sport/models/settings';
import { routinesById, runningSession, sessionLook } from '@unlease/sport/services/history';
import { REST_NUDGE, type RestRun } from '@unlease/sport/services/rest';
import { sportEngine as NativeSportEngine } from '@platform/engine';

import { useLibraryStore } from './store/libraryStore';
import { adoptRest, useRestStore } from './store/rest';

/** What the engine is handed (its Kotlin twin reads it in `EnginePlan.kt`). */
export interface EnginePlan {
  readonly sessionId: string;
  readonly title: string;
  readonly startedAt: number;
  readonly rest: { readonly startedAt: number; readonly endsAt: number; readonly after: string } | null;
  readonly alert: Pick<SportSettings, 'flashFor' | 'vibrateFor' | 'soundFor' | 'output' | 'sound'>;
  readonly nudge: number;
  /** The notifications' words, in the interface's language. */
  readonly words: {
    readonly channel: string;
    readonly alertChannel: string;
    readonly session: string;
    readonly resting: string;
    readonly restOver: string;
    readonly add: string;
    readonly skip: string;
  };
}

/** The plan for the session running and its rest; null when none runs. */
export function enginePlan(session: Session | null, rest: RestRun | null, settings: SportSettings, title: string): EnginePlan | null {
  if (!session) return null;
  const own = rest && rest.sessionId === session.id ? rest : null;
  return {
    sessionId: session.id,
    title,
    startedAt: session.startedAt,
    rest: own ? { startedAt: own.startedAt, endsAt: own.endsAt, after: `${own.key}:${own.index}` } : null,
    alert: { flashFor: settings.flashFor, vibrateFor: settings.vibrateFor, soundFor: settings.soundFor, output: settings.output, sound: settings.sound },
    nudge: REST_NUDGE,
    words: {
      channel: t('Session running'),
      alertChannel: t('End of the rest'),
      session: t('Session under way'),
      resting: t('Rest'),
      restOver: t('Rest over'),
      add: t('+{seconds} s', { seconds: REST_NUDGE }),
      skip: tc('rest', 'Skip'),
    },
  };
}

let handed = '';

/** Hands the engine the session running now and its rest, when they changed. */
export function syncEngine(): void {
  if (!NativeSportEngine) return;
  const state = useLibraryStore.getState();
  const session = runningSession(Object.values(state.sessions));
  const title = session ? sessionLook(session, routinesById(Object.values(state.routines))).title : '';
  const plan = enginePlan(session, useRestStore.getState().rest, state.settings, title);
  const json = plan ? JSON.stringify(plan) : '';
  if (json === handed) return;
  handed = json;
  NativeSportEngine.setPlan(json);
}

/** Stops a rest's end being said, now. */
export const quietEngine = (): void => NativeSportEngine?.quiet();

/** Plays a rest's end now, as the settings would (Réglages' « Essayer »). */
export function tryAlert(settings: SportSettings): void {
  const plan = enginePlan({ id: 'try', title: '', activity: 'weights', routineId: null, startedAt: Date.now(), endedAt: null, exercises: [], metrics: {}, effort: null, note: '', strava: null, createdAt: 0, trashedAt: null, deletedAt: null, editedAt: 0 }, null, settings, '');
  if (plan) NativeSportEngine?.tryAlert(JSON.stringify(plan));
}

export const headphonesConnected = async (): Promise<boolean> => (NativeSportEngine ? NativeSportEngine.headphones() : false);

/**
 * Follows the library and the rest, handing the engine each change; adopts what the engine's
 * notification did; on start, takes the end the engine holds of this same rest (moved while the app
 * was closed).
 * Returns how to stop following.
 */
export function followEngine(onAlert?: (on: boolean) => void): () => void {
  const engine = NativeSportEngine;
  if (!engine) return () => undefined;
  void engine.state().then(held => {
    // Only this very rest, as the notification left it: an end the engine kept of an earlier rest is not this one's.
    const rest = useRestStore.getState().rest;
    if (rest && held.sessionId === rest.sessionId && held.after === `${rest.key}:${rest.index}`) adoptRest(held.endsAt);
  });
  syncEngine();
  const offLibrary = useLibraryStore.subscribe(syncEngine);
  const offRest = useRestStore.subscribe(syncEngine);
  const subscription = engine.onEvent(event => {
    if (event.kind === 'rest') adoptRest(event.endsAt);
    else if (event.kind === 'alert') onAlert?.(true);
    else if (event.kind === 'quiet') onAlert?.(false);
  });
  return () => {
    offLibrary();
    offRest();
    subscription.remove();
  };
}

/** Test seam. */
export function resetEngine(): void {
  handed = '';
}
