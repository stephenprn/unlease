/**
 * The home-screen widgets via the Widgets TurboModule (the suite's spec, each app's own Kotlin). A
 * missing module (tests, or JavaScript reloaded against an older native build) does nothing.
 */
import NativeWidgets from '../../../shared/specs/NativeWidgets';

/** « Ma journée », and one list (or « Suivies »). */
export type WidgetKind = 'today' | 'list';

export interface PlacedWidget {
  readonly id: number;
  readonly kind: WidgetKind;
  /** A list widget's list (`starred` for « Suivies »); '' until chosen, and always '' for « Ma journée ». */
  readonly target: string;
}

/** A task ticked on the home screen: `checked`, what its box became. */
export interface WidgetTick {
  readonly id: string;
  readonly checked: boolean;
}

const KINDS: readonly string[] = ['today', 'list'];

export function widgetsAvailable(): boolean {
  return NativeWidgets !== null;
}

export async function placedWidgets(): Promise<PlacedWidget[]> {
  if (!NativeWidgets) return [];
  try {
    const parsed: unknown = JSON.parse(await NativeWidgets.placed());
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is PlacedWidget => typeof entry === 'object' && entry !== null && typeof entry.id === 'number' && KINDS.includes(entry.kind) && typeof entry.target === 'string');
  } catch {
    return [];
  }
}

export function publishWidget(id: number, payload: string): void {
  NativeWidgets?.publish(id, payload);
}

export function shareWithWidgets(shared: string): void {
  NativeWidgets?.share(shared);
}

export function setWidgetTarget(id: number, target: string): void {
  NativeWidgets?.setTarget(id, target);
}

export async function takeWidgetTicks(): Promise<WidgetTick[]> {
  if (!NativeWidgets) return [];
  try {
    const parsed: unknown = JSON.parse(await NativeWidgets.takeTicks());
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is WidgetTick => typeof entry === 'object' && entry !== null && typeof entry.id === 'string' && typeof entry.checked === 'boolean');
  } catch {
    return [];
  }
}

export function clearQuickScrim(): void {
  NativeWidgets?.clearQuickScrim();
}

export function closeQuick(done: boolean): void {
  NativeWidgets?.closeQuick(done);
}
