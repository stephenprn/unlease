/**
 * Sport's engine (`mobile/shared/specs/NativeSportEngine.ts`, Kotlin in
 * `com.stephenprn.sport.engine`): null where it is not built in (tests stub it).
 */
import NativeSportEngine, { type EngineEvent, type EngineState } from '../../../shared/specs/NativeSportEngine';

export type { EngineEvent, EngineState };

export const sportEngine = NativeSportEngine;
