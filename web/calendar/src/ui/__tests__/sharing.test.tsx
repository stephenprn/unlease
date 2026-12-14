/**
 * A calendar shared between people of the server: the owner invites from « Partager mon agenda »
 * (Réglages, their own), chooses how much is seen and stops; the other person answers the
 * invitation on « Autres agendas », then finds the calendar among theirs, an event shared « only
 * when busy » reading « Occupé ».
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseServerSettings } from '@unlease/core/sync/settings';

import { freshLibrary } from '@test/library';
import { getRecord, mergeRemote } from '@shared/app/store/records';
import { useServerSettingsStore } from '@shared/app/store/serverSettings';
import { setOnboarded, setServer } from '@shared/app/store/settings';
import { stopSync } from '@shared/app/sync/loop';
import { App } from '@shared/ui/App';
import { initHistory } from '@shared/ui/router';
import { useCalendarStore } from '../../app/store/library';

const ME = { id: 'u1', username: 'camille', name: 'Camille', color: 'green', role: 'member' as const, mustChangePassword: false, serverKey: false, founding: false };
const PEOPLE = [
  { id: 'u1', name: 'Camille', color: 'green' },
  { id: 'u2', name: 'Léa', color: 'violet' },
  { id: 'u3', name: 'Hugo', color: 'orange' },
];
const SETTINGS = { ...parseServerSettings({ analysis: { enabled: false } })!, apps: { enabled: ['calendar' as const] } };
const CLOCK = '0mj1u2zk0-0000-server01';

function open(path: string): void {
  history.replaceState(null, '', path);
  initHistory();
}

const stamped = (fields: Record<string, unknown>): { fields: Record<string, unknown>; clocks: Record<string, string> } => ({ fields, clocks: Object.fromEntries(Object.keys(fields).map(key => [key, CLOCK])) });

beforeEach(async () => {
  await freshLibrary();
  setOnboarded();
  setServer({ url: 'https://unlease.test', token: 'session', account: ME });
  useServerSettingsStore.setState({ settings: SETTINGS });
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/settings')) return Response.json(SETTINGS);
      if (url.endsWith('/api/users?directory')) return Response.json(PEOPLE);
      return new Response('{}', { status: 404 });
    }),
  );
});

afterEach(() => {
  stopSync();
  vi.unstubAllGlobals();
});

describe('sharing one’s calendar', () => {
  it('invites a person, changes how much they see, and stops', async () => {
    const user = userEvent.setup();
    open('/agenda/settings/own/calendar-sharing');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Partager mon agenda' })).toBeInTheDocument();
    const invite = await screen.findAllByRole('button', { name: 'Inviter' });
    // Everyone but oneself.
    expect(invite).toHaveLength(2);
    await user.click(invite[0]!);
    const shares = (): ReturnType<typeof Object.values<ReturnType<typeof useCalendarStore.getState>['shares'][string]>> => Object.values(useCalendarStore.getState().shares);
    expect(shares()).toHaveLength(1);
    expect(shares()[0]).toMatchObject({ personId: 'u2', personName: 'Léa', detail: 'details', state: 'pending', deletedAt: null });
    // The state is the server's to write: never sent from here.
    expect(getRecord('calendarShare', shares()[0]!.id)!.fields).not.toHaveProperty('state');
    expect(await screen.findByText('Tous les détails · En attente de réponse')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Disponibilités seulement' }));
    expect(shares()[0]!.detail).toBe('busy');
    // Only Hugo is left to invite.
    expect(screen.getAllByRole('button', { name: 'Inviter' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Arrêter le partage' }));
    expect(shares()[0]!.deletedAt).not.toBeNull();
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Inviter' })).toHaveLength(2));
  });
});

describe('a calendar someone shares', () => {
  const feed = (over: Record<string, unknown> = {}) => ({
    type: 'calendarFeed',
    id: 'lea-calendar',
    ...stamped({ kind: 'person', name: 'Léa', url: 'person:u2', account: '', color: 'violet', hidden: false, position: 'a0', refreshedAt: null, error: '', accepted: false, detail: 'busy', createdAt: 1, deletedAt: null, ...over }),
  });

  it('waits as an invitation, then shows among the calendars once accepted', async () => {
    const user = userEvent.setup();
    mergeRemote([feed()]);
    open('/agenda/feeds');
    render(<App />);
    const invitations = await screen.findByRole('region', { name: 'Invitations' });
    expect(within(invitations).getByText('Léa vous propose de voir ses disponibilités.')).toBeInTheDocument();
    // Not a calendar yet: no switch to show it.
    expect(screen.queryByRole('switch', { name: 'Afficher Léa' })).not.toBeInTheDocument();
    await user.click(within(invitations).getByRole('button', { name: 'Accepter' }));
    expect(getRecord('calendarFeed', 'lea-calendar')!.fields.accepted).toBe(true);
    expect(screen.queryByRole('region', { name: 'Invitations' })).not.toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: 'Afficher Léa' })).toBeInTheDocument();
    expect(screen.getByText('Partagé par Léa · disponibilités seulement')).toBeInTheDocument();
    // Hers to take off, never to read again by hand nor to rename.
    expect(screen.queryByRole('button', { name: 'Relire maintenant' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retirer l’agenda de Léa' }));
    // A no to its owner: asked first.
    expect(getRecord('calendarFeed', 'lea-calendar')!.fields.deletedAt).toBeNull();
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Retirer' }));
    expect(getRecord('calendarFeed', 'lea-calendar')!.fields.deletedAt).not.toBeNull();
  });

  it('declines an invitation by deleting it', async () => {
    const user = userEvent.setup();
    mergeRemote([feed({ detail: 'details' })]);
    open('/agenda/feeds');
    render(<App />);
    expect(await screen.findByText('Léa vous propose de voir son agenda.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Refuser' }));
    expect(getRecord('calendarFeed', 'lea-calendar')!.fields.deletedAt).not.toBeNull();
    expect(screen.queryByRole('region', { name: 'Invitations' })).not.toBeInTheDocument();
  });
});
