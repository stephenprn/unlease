/**
 * Sport's engine under Jest: it records the plans it was handed and what it was asked.
 */
export const plans: string[] = [];
export const asked: string[] = [];

let held = { sessionId: '', endsAt: 0, after: '' };

/** A test sets what the engine holds (a rest its notification moved). */
export function hold(state: { sessionId: string; endsAt: number; after: string }): void {
  held = state;
}

const listeners = new Set<(event: { kind: string; endsAt: number; at: number }) => void>();

const NativeSportEngine = {
  setPlan(plan: string): void {
    plans.push(plan);
  },
  state(): Promise<{ sessionId: string; endsAt: number; after: string }> {
    return Promise.resolve(held);
  },
  quiet(): void {
    asked.push('quiet');
  },
  tryAlert(plan: string): void {
    asked.push(`try:${plan}`);
  },
  headphones(): Promise<boolean> {
    return Promise.resolve(false);
  },
  onEvent(listener: (event: { kind: string; endsAt: number; at: number }) => void): { remove: () => void } {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  },
};

/** A test plays an event as the engine would send it. */
export function emit(event: { kind: string; endsAt: number; at: number }): void {
  for (const listener of listeners) listener(event);
}

export default NativeSportEngine;
