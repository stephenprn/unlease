/**
 * The calendar on a phone-sized window, as the phone's: its own head over the search strip (the
 * period's title picking a day, « Aujourd'hui », the views' switcher, the search), the schedule
 * first while no view was chosen, the pebble's three ways to make an event and « Ajouter en
 * quelques mots » as a sheet that keeps what it read.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { blankDraft } from '@unlease/calendar/services/editing';
import { deviceZone, instantToDay } from '@unlease/calendar/services/time';

import { freshLibrary } from '@test/library';
import { setOnboarded } from '@shared/app/store/settings';
import { App } from '@shared/ui/App';
import { initHistory } from '@shared/ui/router';
import { NARROW } from '@shared/ui/useMedia';
import { addEvent } from '../../app/store/actions';
import { resetCalendarUi } from '../../app/store/calendarUi';
import { useCalendarStore } from '../../app/store/library';
import { openingView, resetPrefs, savePrefs } from '../../app/store/prefs';

function open(path: string): void {
  history.replaceState(null, '', path);
  initHistory();
}

/** A phone-sized window: jsdom has no `matchMedia`, so the app reads as wide unless one is given. */
function phoneSized(): void {
  window.matchMedia = ((query: string) => ({
    matches: query === NARROW,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(async () => {
  await freshLibrary();
  setOnboarded();
  resetPrefs();
  resetCalendarUi();
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true });
});

afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
  vi.restoreAllMocks();
});

describe('the calendar on a phone-sized window', () => {
  it('opens on the schedule until a view is chosen, under the phone’s head instead of the bar', async () => {
    expect(openingView(undefined, false)).toBe('week');
    expect(openingView(undefined, true)).toBe('schedule');
    phoneSized();
    const day = instantToDay(Date.now());
    addEvent({ ...blankDraft(`${day}T23:00`, `${day}T23:30`, deviceZone()), title: 'Tisane', place: 'Cuisine' });
    open('/agenda');
    render(<App />);
    // The phone's row: its title over its time and place, in today's panel.
    const row = (await screen.findByText('Tisane')).closest('button')!;
    expect(within(row).getByText('23:00 – 23:30 · Cuisine')).toBeInTheDocument();
    // The head: the period picks a day, the views' switcher names the view, the search; no bar of arrows.
    expect(screen.getByRole('button', { name: /^Choisir un jour : / })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Changer de vue, Planning$/ })).toBeInTheDocument();
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Période suivante' })).toBeNull();
    // A view chosen is kept, here and wider.
    act(() => savePrefs({ view: 'month' }));
    expect(openingView(undefined, true)).toBe('month');
  });

  it('steps its head aside for the search, which comes back once the search is left empty', async () => {
    phoneSized();
    open('/agenda');
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Rechercher' }));
    const field = screen.getByRole('searchbox');
    expect(field).toHaveFocus();
    expect(screen.queryByRole('button', { name: /^Choisir un jour : / })).toBeNull();
    act(() => field.blur());
    await waitFor(() => expect(screen.getByRole('button', { name: /^Choisir un jour : / })).toBeInTheDocument());
  });

  it('makes an event in a few words from the pebble’s menu', async () => {
    phoneSized();
    open('/agenda');
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Créer' }));
    expect(screen.getByRole('menuitem', { name: 'Événement' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Ajouter en quelques mots' }));
    const sheet = await screen.findByRole('dialog', { name: 'Ajouter en quelques mots' });
    await user.type(within(sheet).getByRole('textbox', { name: 'L’événement en quelques mots' }), 'Dîner chez Paul jeudi 20h');
    expect(within(sheet).getByText('Dîner chez Paul')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Créer' }));
    const made = Object.values(useCalendarStore.getState().events).find(event => event.title === 'Dîner chez Paul');
    expect(made?.start.slice(11)).toBe('20:00');
    expect(await screen.findByText('Événement enregistré')).toBeInTheDocument();
  });
});
