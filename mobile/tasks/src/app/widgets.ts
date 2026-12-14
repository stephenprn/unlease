/**
 * The home-screen widgets' side of the app (android/.../widget). Every placed widget is handed the
 * picture of what it shows (`widgetPayloads`), again a moment after the library changes and when the
 * day turns; what was ticked on the home screen is written as one change. Runs wherever JavaScript
 * does: the app, the quick window over the home screen, and the headless task a tick starts. A tick
 * that is not this person's to make (a task of a list shared to view) is not written, and the widgets
 * are drawn again as things are: the box the home screen ticked by itself goes back.
 */
import { flushNow } from '@shared/app/sync/syncManager';
import { selectLocale, useSettingsStore } from '@shared/app/store/settingsStore';
import { dismissSnack, useUiStore } from '@shared/app/store/uiStore';
import { closeQuick, placedWidgets, publishWidget, setWidgetTarget, shareWithWidgets, takeWidgetTicks, widgetsAvailable, type WidgetKind } from '@platform/widgets';

import { bootstrap } from './bootstrap';
import { toggleDone } from './store/actions';
import { useLibraryStore } from './store/libraryStore';
import { viewedLists } from './viewing';
import { widgetPayload } from './widgetPayloads';
import { doneOn } from '@unlease/tasks/services/repeat';
import { todayOf } from '@unlease/tasks/services/days';

/** Registered in index.js; the native side asks for the same names. */
export const QUICK_WINDOW = 'quickWindow';
export const WIDGET_TASK = 'widgetTask';

/** A burst of writes (typing, a sync page) is drawn once. */
const PUBLISH_DELAY_MS = 400;
/** The task has 8 s: sending gets what is left, and anything not sent goes the next time the app runs. */
const SEND_MS = 5_000;

let started = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
const sent = new Map<number, string>();
let sharedSent = '';

/** Once, after the library loads: writes what was ticked while JavaScript slept, then keeps the widgets in step. */
export function startWidgets(): void {
  if (started || !widgetsAvailable()) return;
  started = true;
  useLibraryStore.subscribe((state, previous) => {
    if (state.revision !== previous.revision) schedulePublish();
  });
  useSettingsStore.subscribe((state, previous) => {
    if (selectLocale(state) !== selectLocale(previous)) schedulePublish();
  });
  applyWidgetTicks()
    .then(() => publishWidgets())
    .catch(() => undefined);
}

function schedulePublish(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    publishWidgets().catch(() => undefined);
  }, PUBLISH_DELAY_MS);
}

/** Every widget drawn again now (the sync with the app closed, the day turning). */
export function refreshWidgets(): void {
  publishWidgets().catch(() => undefined);
}

/** Hands every placed widget its picture now, after any pass already under way. */
export function publishWidgets(): Promise<void> {
  chain = chain.then(publishOnce).catch(() => undefined);
  return chain;
}

async function publishOnce(): Promise<void> {
  const placed = await placedWidgets();
  const state = useLibraryStore.getState();
  const now = Date.now();
  for (const widget of placed) {
    if (widget.kind === 'list' && !widget.target) continue;
    send(widget.id, JSON.stringify(widgetPayload(widget.kind, widget.target, state, now)));
  }
  const shared = JSON.stringify({ locale: selectLocale(useSettingsStore.getState()) });
  if (shared !== sharedSent) {
    sharedSent = shared;
    shareWithWidgets(shared);
  }
}

function send(id: number, json: string): void {
  if (sent.get(id) === json) return;
  sent.set(id, json);
  publishWidget(id, json);
}

/**
 * What was ticked on the home screen, each written as the app would; how many ticks there were. The
 * widget drew each tick at once, by itself: one that was not written (a task of a list shared to
 * view, a task gone) leaves it showing what is not true, so every widget is handed its picture again
 * (`sent` forgotten: the picture is the one it was last sent, and would not go out otherwise).
 */
export async function applyWidgetTicks(now: number = Date.now()): Promise<number> {
  const ticks = await takeWidgetTicks();
  const today = todayOf(now);
  const viewed = viewedLists();
  let untrue = false;
  for (const tick of ticks) {
    const task = useLibraryStore.getState().tasks[tick.id];
    // Read, never ticked: nothing is written, with no slip to say why where there is no screen.
    const mine = task && task.deletedAt === null && !viewed.has(task.listId);
    if (mine && doneOn(task, today, todayOf) !== tick.checked) toggleDone(tick.id, now);
    const after = useLibraryStore.getState().tasks[tick.id];
    if (!after || after.deletedAt !== null || doneOn(after, today, todayOf) !== tick.checked) untrue = true;
  }
  if (untrue) sent.clear();
  return ticks.length;
}

/** A list widget pointed at a list (or « Suivies »): drawn at once. */
export function pointWidget(id: number, kind: WidgetKind, target: string): void {
  setWidgetTarget(id, target);
  sent.delete(id);
  send(id, JSON.stringify(widgetPayload(kind, target, useLibraryStore.getState(), Date.now())));
}

/** Closes the quick window; `done` completes a widget being placed. Its slip goes with it. */
export function leaveQuick(done: boolean): void {
  const snack = useUiStore.getState().snack;
  if (snack) dismissSnack(snack.id);
  closeQuick(done);
}

/** A tick on a widget, in the headless task the native side starts, the app open or not: written, drawn again, sent. */
export async function runWidgetTask(): Promise<void> {
  if (!bootstrap().ok) return;
  await applyWidgetTicks();
  await publishWidgets();
  await Promise.race([flushNow().catch(() => undefined), new Promise<void>(resolve => setTimeout(resolve, SEND_MS))]);
}
