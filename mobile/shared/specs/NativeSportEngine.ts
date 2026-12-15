/**
 * Sport's engine (Sport's Android app, `com.stephenprn.sport.engine`): while a session runs, a
 * foreground service keeps its notification (the session's time counting by itself, and during a
 * rest the rest's countdown, with « +15 s » and « Passer »), holds the phone awake through a rest,
 * and at the rest's end says it in rising steps as Sport's settings plan them
 * (`@unlease/sport/services/rest`'s `alertAt`, mirrored number for number): a heads-up that lights the
 * screen, then a vibration growing harder, then a sound made on the phone swelling, in the headphones,
 * on the speaker or both. All without JavaScript, which only hands it the session and its rest
 * whenever they change, and hears what the notification's buttons did (`onEvent`).
 */
import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/** What the engine did that JavaScript follows. */
export interface EngineEvent {
  /** `alert` (a rest's end begins to be said), `quiet` (it stopped), `rest` (the notification moved the rest: « +15 s », « Passer »). */
  kind: string;
  /** The rest's end now, 0 for none (`rest`). */
  endsAt: number;
  at: number;
}

/** The rest as the engine holds it. */
export interface EngineState {
  sessionId: string;
  /** The rest's end, 0 for none. */
  endsAt: number;
  /** The set the rest follows (`key:index`), '' for none. */
  after: string;
}

export interface Spec extends TurboModule {
  /**
   * The session running and its rest (`EnginePlan` as JSON: the session's id, title and start, the
   * rest's start and end or 0, the alert's steps and sound, where it plays, the notification's
   * words); a plan with no session stops the service.
   */
  setPlan(plan: string): void;
  /** The rest as the engine holds it now (a notification's button may have moved it). */
  state(): Promise<EngineState>;
  /** Stops a rest's end being said (the person moved on). */
  quiet(): void;
  /** Says a rest's end now, as `plan` would (Réglages' « Essayer »). */
  tryAlert(plan: string): void;
  /** Headphones connected now (wired, USB or Bluetooth): with « Écouteurs seulement », nothing plays aloud without them. */
  headphones(): Promise<boolean>;
  readonly onEvent: CodegenTypes.EventEmitter<EngineEvent>;
}

export default TurboModuleRegistry.get<Spec>('SportEngine');
