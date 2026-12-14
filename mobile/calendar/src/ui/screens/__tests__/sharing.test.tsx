/**
 * A calendar shared between people of the server, on the phone (the web's `sharing.test.tsx`): the
 * owner invites from « Partager mon agenda » (Réglages, one of their own settings), chooses how much
 * is seen and stops; the other person is told once of the invitation, answers it on « Autres
 * agendas », then finds the calendar among theirs, an event shared « only when busy » reading
 * « Occupé » wherever its title shows. The person's own settings kept on the server: listed in
 * Réglages for a member, who saves them, and gone from the Administration. And an event someone
 * shares: read-only to a viewer, left rather than deleted by a member, its series never cut in two.
 */
import { Linking } from 'react-native';
import { act, type ReactTestInstance } from 'react-test-renderer';

import type { AccountView } from '@unlease/core/sync/accounts';
import { findSettings, placesFor } from '@unlease/core/services/settingsSearch';
import { addDays, today } from '@unlease/calendar/services/time';
import { CALENDAR_SETTINGS_PLACES } from '@unlease/calendar/services/settingsPlaces';
import { setShares } from '@shared/app/store/sharesStore';
import { useUiStore } from '@shared/app/store/uiStore';
import { settingsScreenOf } from '@shared/ui/features/settings/SettingsMatches';
import { agendaIn } from '@app/agenda';
import { acceptCalendar, declineCalendar, inviteToCalendar, setShareDetail, stopSharingCalendar } from '@app/store/actions';
import { useCalendarUiStore } from '@app/store/calendarUi';
import { getRecord, mergeRemote, useLibraryStore } from '@app/store/libraryStore';
import { todayPayload } from '@app/todayWidget';
import { countdownChoices, countdownPayload } from '@app/widgetPayloads';
import { navigationRef } from '@ui/navigation/navigationRef';

import { __reset as resetIntake } from '../../../../../shared/__mocks__/NativeIntake';
import { __reset as resetSuite } from '../../../../../shared/__mocks__/NativeSuiteLink';
import { answer, boot, current, fakeFetch, pressables, settle, SETTINGS, textOf, unmountAll } from './harness';

jest.useFakeTimers();

const account = (role: AccountView['role']): AccountView => ({ id: 'u1', username: 'camille', name: 'Camille', color: 'green', role, mustChangePassword: false, serverKey: false, founding: false });
const PEOPLE = [
  { id: 'u1', name: 'Camille', color: 'green' },
  { id: 'u2', name: 'Léa', color: 'violet' },
  { id: 'u3', name: 'Hugo', color: 'orange' },
];
const CLOCK = '0mj1u2zk0-0000-server01';
const SERVER = 'https://unlease.test';
const day = today(Date.now());

const stamped = (fields: Record<string, unknown>): { fields: Record<string, unknown>; clocks: Record<string, string> } => ({ fields, clocks: Object.fromEntries(Object.keys(fields).map(key => [key, CLOCK])) });

/** Léa's calendar as the server lays it in this person's Agenda: an invitation until accepted. */
const feed = (over: Record<string, unknown> = {}) => ({
  type: 'calendarFeed',
  id: 'lea-calendar',
  ...stamped({ kind: 'person', name: 'Léa', url: 'person:u2', account: '', color: 'violet', hidden: false, position: 'a0', refreshedAt: null, error: '', accepted: false, detail: 'busy', createdAt: 1, deletedAt: null, ...over }),
});

/** One of her events as the server copies it for someone who only sees when she is busy: no title, no place. */
const busyEvent = () => ({
  type: 'calendarEvent',
  id: 'lea-event',
  ...stamped({ title: '', description: '', place: '', url: '', start: `${addDays(day, 1)}T10:00`, end: `${addDays(day, 1)}T11:00`, timeZone: '', rrule: '', exdates: [], recurringId: '', originalStart: '', reminders: [], labelIds: [], contactIds: [], files: [], color: null, feedId: 'lea-calendar', uid: '', dayOff: false, createdAt: 1, editedAt: 1, trashedAt: null, deletedAt: null }),
});

const shares = () => Object.values(useLibraryStore.getState().shares);
const go = async (...args: unknown[]): Promise<void> => {
  await act(async () => {
    (navigationRef.navigate as (...all: unknown[]) => void)(...args);
  });
  await settle();
};
/** Words typed in Réglages' own search (its sections give way to the places they name). */
const searchSettings = async (tree: ReturnType<typeof current>, query: string): Promise<void> => {
  const field = tree.root.find(node => node.props.accessibilityLabel === 'Rechercher dans les réglages' && typeof node.props.onChangeText === 'function');
  await act(async () => {
    field.props.onChangeText(query);
  });
  await settle();
};

const press = async (node: ReactTestInstance | undefined): Promise<void> => {
  expect(node).toBeDefined();
  await act(async () => {
    node!.props.onPress();
  });
  await settle();
};

/** What was sent to `PUT /api/settings`, answered as the server would. */
let saved: unknown[] = [];

beforeEach(() => {
  resetIntake();
  resetSuite();
  saved = [];
  global.fetch = jest.fn((input: string, init?: { method?: string; body?: unknown }) => {
    const url = new URL(input);
    if (url.pathname === '/api/users' && url.search === '?directory') return Promise.resolve(answer(PEOPLE));
    if (url.pathname === '/api/auth/me') return Promise.resolve(answer({ error: 'not found' }, 404));
    // The Administration's live status is its admins'.
    if (url.pathname === '/api/admin') return Promise.resolve(answer({ error: 'forbidden' }, 403));
    if (url.pathname === '/api/settings' && init?.method === 'PUT') {
      const patch = JSON.parse(String(init.body)) as { calendar?: Record<string, unknown> };
      saved.push(patch);
      return Promise.resolve(answer({ ...SETTINGS, calendar: { ...SETTINGS.calendar, ...patch.calendar } }));
    }
    return fakeFetch(input, init);
  }) as unknown as typeof fetch;
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(false);
});

afterAll(unmountAll);

describe('sharing one’s calendar', () => {
  it('invites a person, changes how much they see, and stops, each one batch', async () => {
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('member') } });
    await go('OwnSetting', { section: 'calendar-sharing' });
    expect(textOf(tree)).toContain('Partager mon agenda');
    // Everyone of the server but oneself.
    expect(textOf(tree)).toContain('Inviter quelqu’un');
    expect(pressables(tree, 'Inviter')).toHaveLength(2);
    expect(textOf(tree)).not.toContain('Camille');
    await press(pressables(tree, 'Inviter')[0]);
    expect(shares()).toHaveLength(1);
    expect(shares()[0]).toMatchObject({ personId: 'u2', personName: 'Léa', detail: 'details', state: 'pending', deletedAt: null });
    // The state is the server's to write: never sent from here.
    expect(getRecord('calendarShare', shares()[0]!.id)!.fields).not.toHaveProperty('state');
    expect(useUiStore.getState().snack).toMatchObject({ tone: 'success', message: 'Léa est invité·e : votre agenda apparaîtra dans le sien dès son accord.' });
    expect(textOf(tree)).toContain('Tous les détails · En attente de réponse');
    // What each choice means is said once, under them.
    expect(textOf(tree)).toContain('Disponibilités seulement');
    await press(pressables(tree, 'Disponibilités seulement')[0]);
    expect(shares()[0]!.detail).toBe('busy');
    // Only Hugo is left to invite.
    expect(pressables(tree, 'Inviter')).toHaveLength(1);
    await press(pressables(tree, 'Arrêter le partage')[0]);
    expect(shares()[0]!.deletedAt).not.toBeNull();
    expect(pressables(tree, 'Inviter')).toHaveLength(2);
    // The slip takes it back.
    expect(useUiStore.getState().snack).toMatchObject({ message: 'Plus partagé avec Léa', action: { label: 'Annuler' } });
    await act(async () => useUiStore.getState().snack!.action!.run());
    await settle();
    expect(shares()[0]!.deletedAt).toBeNull();
    expect(pressables(tree, 'Inviter')).toHaveLength(1);
  });

  it('asks again after a no with a fresh invitation, the old one gone in the same batch', async () => {
    await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('member') } });
    await act(async () => inviteToCalendar(PEOPLE[1]!, 'busy', 1_000));
    const first = shares()[0]!;
    // The server writes her answer.
    await act(async () => {
      mergeRemote([{ type: 'calendarShare', id: first.id, fields: { state: 'declined' }, clocks: { state: '0zz1u2zk0-0000-server01' } }]);
    });
    expect(shares()[0]!.state).toBe('declined');
    await go('OwnSetting', { section: 'calendar-sharing' });
    const tree = current();
    expect(textOf(tree)).toContain('Disponibilités seulement · Refusé');
    await press(pressables(tree, 'Inviter à nouveau')[0]);
    const live = shares().filter(share => share.deletedAt === null);
    expect(live).toHaveLength(1);
    expect(live[0]).toMatchObject({ personId: 'u2', detail: 'busy', state: 'pending' });
    expect(live[0]!.id).not.toBe(first.id);
    expect(shares().find(share => share.id === first.id)!.deletedAt).not.toBeNull();
    // The same detail written again changes nothing; another does.
    const before = useLibraryStore.getState().revision;
    await act(async () => setShareDetail(live[0]!, 'busy'));
    expect(useLibraryStore.getState().revision).toBe(before);
    let undo = (): void => undefined;
    await act(async () => {
      undo = stopSharingCalendar(live[0]!);
    });
    expect(shares().filter(share => share.deletedAt === null)).toHaveLength(0);
    await act(async () => undo());
    expect(shares().filter(share => share.deletedAt === null)).toHaveLength(1);
  });
});

describe('a calendar someone shares', () => {
  it('is said once when it is offered, waits as an invitation, then shows among the calendars once accepted', async () => {
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('member') }, prepare: () => mergeRemote([feed()]) });
    // Said on a slip, with the way to answer it.
    expect(useUiStore.getState().snack).toMatchObject({ message: 'Léa vous propose de voir ses disponibilités.', action: { label: 'Voir' } });
    await act(async () => useUiStore.getState().snack!.action!.run());
    await settle();
    expect(navigationRef.getCurrentRoute()?.name).toBe('Feeds');
    expect(textOf(tree)).toContain('Invitations');
    expect(textOf(tree)).toContain('Léa vous propose de voir ses disponibilités.');
    // Not a calendar yet: no switch to show it, nothing of it among the calendars.
    expect(pressables(tree, 'Léa')).toHaveLength(0);
    expect(textOf(tree)).not.toContain('Vos agendas');
    // Once per invitation: a change of it says nothing more.
    await act(async () => useUiStore.setState({ snack: null }));
    await act(async () => {
      mergeRemote([{ type: 'calendarFeed', id: 'lea-calendar', fields: { color: 'sage' }, clocks: { color: '0zz1u2zk0-0000-server01' } }]);
    });
    await settle();
    expect(useUiStore.getState().snack).toBeNull();

    await press(pressables(tree, 'Accepter')[0]);
    expect(getRecord('calendarFeed', 'lea-calendar')!.fields).toMatchObject({ accepted: true, hidden: false });
    expect(textOf(tree)).not.toContain('Invitations');
    expect(textOf(tree)).toContain('Vos agendas');
    expect(textOf(tree)).toContain('Partagé par Léa · disponibilités seulement');
    // Its switch shows or hides it, its colour is this person's; never read again by hand, nor renamed.
    expect(pressables(tree, 'Léa')[0]!.props.accessibilityRole).toBe('switch');
    expect(pressables(tree, 'Couleur')).toHaveLength(1);
    expect(pressables(tree, 'Relire maintenant')).toHaveLength(0);
    expect(pressables(tree, 'Renommer Léa')).toHaveLength(0);
    expect(textOf(tree)).not.toContain('Tout relire');
    await press(pressables(tree, 'Retirer l’agenda de Léa')[0]);
    // A no to its owner, who would have to invite again: asked first.
    expect(getRecord('calendarFeed', 'lea-calendar')!.fields.deletedAt).toBeNull();
    expect(textOf(tree)).toContain('Retirer l’agenda de Léa ?');
    await press(pressables(tree, 'Retirer')[0]);
    expect(getRecord('calendarFeed', 'lea-calendar')!.fields.deletedAt).not.toBeNull();
    expect(useUiStore.getState().snack).toMatchObject({ message: 'Agenda retiré' });
    expect(useUiStore.getState().snack?.action).toBeUndefined();
  });

  it('counts the invitations in the drawer, where no calendar of them shows', async () => {
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('member') }, prepare: () => mergeRemote([feed()]) });
    // The drawer's « Autres agendas »: a row for the invitation, leading to where it is answered, and no chip for a calendar not accepted.
    expect(textOf(tree)).toMatch(/1\sinvitation/);
    expect(pressables(tree, 'Léa')).toHaveLength(0);
    expect(textOf(tree)).toContain('S’abonner à un agenda');
    // Its events, should any come early, are in no view.
    await act(async () => {
      mergeRemote([busyEvent()]);
    });
    const state = useLibraryStore.getState();
    expect(agendaIn(state, useCalendarUiStore.getState().prefs, day, addDays(day, 3)).occurrences).toHaveLength(0);
  });

  it('declines an invitation by deleting it, for good', async () => {
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('member') }, prepare: () => mergeRemote([feed({ detail: 'details' })]) });
    await go('Feeds');
    expect(textOf(tree)).toContain('Léa vous propose de voir son agenda.');
    await press(pressables(tree, 'Refuser')[0]);
    expect(getRecord('calendarFeed', 'lea-calendar')!.fields.deletedAt).not.toBeNull();
    expect(textOf(tree)).not.toContain('Invitations');
    // A no is final for this invitation: no way back is offered (its owner invites again).
    expect(useUiStore.getState().snack).toMatchObject({ message: 'Invitation refusée' });
    expect(useUiStore.getState().snack?.action).toBeUndefined();
    await act(async () => {
      mergeRemote([feed({ detail: 'details' })].map(record => ({ ...record, id: 'lea-again' })));
    });
    // The actions themselves, one batch each, on a fresh invitation: a yes, then the calendar taken off.
    await act(async () => acceptCalendar(useLibraryStore.getState().feeds['lea-again']!));
    expect(useLibraryStore.getState().feeds['lea-again']).toMatchObject({ accepted: true, deletedAt: null });
    await act(async () => void declineCalendar(useLibraryStore.getState().feeds['lea-again']!));
    expect(useLibraryStore.getState().feeds['lea-again']!.deletedAt).not.toBeNull();
  });

  it('names an event shared « only when busy » « Occupé » in the views, on its page, in a search and in the widgets', async () => {
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('member') }, prepare: () => mergeRemote([feed({ accepted: true }), busyEvent()]) });
    const state = useLibraryStore.getState();
    const prefs = useCalendarUiStore.getState().prefs;
    // The record itself keeps no title: the word is laid over it where it shows.
    expect(state.events['lea-event']!.title).toBe('');
    const seen = agendaIn(state, prefs, day, addDays(day, 3)).occurrences;
    expect(seen.map(item => item.event.title)).toEqual(['Occupé']);
    // The schedule, the phone's first view.
    expect(textOf(tree)).toContain('Occupé');
    expect(textOf(tree)).not.toContain('Sans titre');
    // The widgets' payloads.
    const payload = todayPayload(state, prefs, Date.now());
    expect(JSON.stringify(payload)).toContain('Occupé');
    expect(JSON.stringify(payload)).not.toContain('Sans titre');
    expect(countdownChoices(state, prefs, '', Date.now()).map(choice => choice.title)).toEqual(['Occupé']);
    expect(countdownPayload('event:lea-event', state, prefs, Date.now())).toMatchObject({ gone: false, title: 'Occupé' });
    // Its page: read-only, whose it is and how much of it shows.
    await go('Event', { id: 'lea-event' });
    expect(textOf(tree)).toContain('Occupé');
    expect(textOf(tree)).toContain('Partagé par Léa · disponibilités seulement');
    expect(pressables(tree, 'Modifier')).toHaveLength(0);
    // A search finds it by the word it shows.
    await go('Search');
    const field = tree.root.findAll(node => typeof node.props.onChangeText === 'function')[0]!;
    await act(async () => field.props.onChangeText('occupé'));
    await settle();
    expect(pressables(tree, 'Occupé')).toHaveLength(1);
    // A calendar shared with every detail keeps « Sans titre » for an event without one.
    await act(async () => {
      mergeRemote([{ type: 'calendarFeed', id: 'lea-calendar', fields: { detail: 'details' }, clocks: { detail: '0zz1u2zk0-0000-server01' } }]);
    });
    expect(agendaIn(useLibraryStore.getState(), prefs, day, addDays(day, 3)).occurrences.map(item => item.event.title)).toEqual(['']);
  });
});

describe('the person’s own settings kept on the server', () => {
  it('are listed in Réglages for a member, who has no Administration, and saved from there', async () => {
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('member') } });
    await go('Settings');
    expect(textOf(tree)).toContain('Sur tous vos appareils');
    // Each a row with its state in one line.
    expect(pressables(tree, 'Votre semaine')).toHaveLength(1);
    expect(pressables(tree, 'Votre semaine')[0]!.props.accessibilityValue).toEqual({ text: 'Du lundi au vendredi' });
    expect(pressables(tree, 'Publication')).toHaveLength(1);
    expect(pressables(tree, 'Partager mon agenda')[0]!.props.accessibilityValue).toEqual({ text: 'Partagé avec personne' });
    // A member is offered no Administration, here or in a search.
    expect(pressables(tree, 'Administration')).toHaveLength(0);
    await searchSettings(tree, 'sauvegarde');
    expect(textOf(tree)).toContain('Aucun réglage pour « sauvegarde »');
    await searchSettings(tree, 'semaine');
    expect(textOf(tree)).not.toContain('Aucun réglage');
    expect(textOf(tree)).not.toContain('Sur tous vos appareils');
    await searchSettings(tree, '');

    await press(pressables(tree, 'Votre semaine')[0]);
    expect(navigationRef.getCurrentRoute()).toMatchObject({ name: 'OwnSetting', params: { section: 'calendar-holidays' } });
    expect(textOf(tree)).toContain('Jours travaillés');
    await press(pressables(tree, 'samedi')[0]);
    // A member's own: sent as it is, and kept.
    expect(saved).toEqual([{ calendar: { workDays: [1, 2, 3, 4, 5, 6] } }]);
    expect(useUiStore.getState().snack).toMatchObject({ message: 'Jours travaillés : Du lundi au samedi', tone: 'success' });
    // The Administration's status is never asked for from there.
    expect((global.fetch as jest.Mock).mock.calls.some(call => new URL(String(call[0])).pathname === '/api/admin')).toBe(false);

    // An old address of the Administration's: its page in Réglages; any other sends a member back.
    await go('Admin', { section: 'calendar-publish' });
    expect(navigationRef.getCurrentRoute()).toMatchObject({ name: 'OwnSetting', params: { section: 'calendar-publish' } });
    expect(textOf(tree)).toContain('Publier mon agenda');
    await go('Admin', { section: 'backup' });
    expect(navigationRef.getCurrentRoute()?.name).not.toBe('Admin');
    // An address no setting answers to: Réglages.
    await go('OwnSetting', { section: 'nothing' });
    expect(navigationRef.getCurrentRoute()?.name).toBe('Settings');
  });

  it('are gone from the Administration, which keeps the server’s own', async () => {
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('admin') } });
    await go('Admin');
    const drawn = textOf(tree);
    expect(drawn).toContain('Sauvegarde sur S3');
    expect(drawn).toContain('Questions sur l’agenda');
    expect(drawn).not.toContain('Votre semaine');
    expect(drawn).not.toContain('Publication');
    expect(drawn).not.toContain('Partager mon agenda');
    expect(drawn).not.toContain('Photos sur Immich');
    // An admin too finds them in Réglages, and the Administration beside them.
    await go('Settings');
    expect(pressables(tree, 'Votre semaine')).toHaveLength(1);
    expect(pressables(tree, 'Administration')).toHaveLength(1);
    await searchSettings(tree, 'sauvegarde');
    expect(textOf(tree)).toContain('Administration › Sauvegarde sur S3');
    await searchSettings(tree, '');
    // An old address of one of them opens its page in Réglages for an admin too.
    await go('Admin', { section: 'immich' });
    expect(navigationRef.getCurrentRoute()).toMatchObject({ name: 'OwnSetting', params: { section: 'immich' } });
    expect(textOf(tree)).toContain('Photos sur Immich');
  });

  it('open from a search on their own screen, « Compte » on its own', () => {
    const places = placesFor('calendar', 'phone', CALENDAR_SETTINGS_PLACES);
    const screenOf = (query: string): string => settingsScreenOf(findSettings(places, query)[0]!);
    expect(screenOf('votre semaine')).toBe('OwnSetting');
    expect(screenOf('publication')).toBe('OwnSetting');
    expect(screenOf('partager mon agenda')).toBe('OwnSetting');
    expect(screenOf('compte')).toBe('Account');
    expect(screenOf('sauvegarde')).toBe('Admin');
    expect(screenOf('langue')).toBe('Settings');
  });
});

describe('an event someone shares', () => {
  const LEA = { id: 'u2', name: 'Léa', color: 'violet' };
  const me = { id: 'u1', name: 'Camille', color: 'green' };
  const on = addDays(day, 2);
  /** Léa's event as it lies on this phone, among this person's own records; `rrule` makes it a series. */
  const shared = (rrule = '') => ({
    type: 'calendarEvent',
    id: 'dinner',
    ...stamped({ title: 'Dîner', description: '', place: '', url: '', start: `${on}T19:00`, end: `${on}T21:00`, timeZone: '', rrule, exdates: [], recurringId: '', originalStart: '', reminders: [], labelIds: [], contactIds: [], files: [], color: null, feedId: null, uid: '', dayOff: false, createdAt: 1, editedAt: 1, trashedAt: null, deletedAt: null }),
  });
  const share = (role: 'owner' | 'editor' | 'viewer') => ({ id: 'share-1', root: { type: 'calendarEvent', id: 'dinner' }, owner: role === 'owner' ? me : LEA, members: [{ person: role === 'owner' ? LEA : me, role: role === 'owner' ? ('editor' as const) : role }], role });
  /** A menu's items, by their words. */
  const menuWords = (tree: ReturnType<typeof current>): string[] =>
    tree.root
      .findAll(node => node.props.accessibilityRole === 'menu')
      .flatMap(menu => menu.findAll(node => node.props.accessibilityRole === 'menuitem' && typeof node.props.onPress === 'function', { deep: false }))
      .flatMap(item => item.findAll(inner => typeof inner.props.children === 'string').map(inner => inner.props.children as string));
  const open = async (role: 'owner' | 'editor' | 'viewer', rrule = '') => {
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('member') }, prepare: () => mergeRemote([shared(rrule)]) });
    await act(async () => setShares([share(role)]));
    await go('Event', { id: 'dinner' });
    return tree;
  };

  it('has no « Modifier » nor « Supprimer » for a viewer, who leaves it instead', async () => {
    const tree = await open('viewer');
    expect(textOf(tree)).toContain('Dîner');
    expect(pressables(tree, 'Modifier')).toHaveLength(0);
    // Who shares it, in the bar.
    expect(pressables(tree, 'Partagé par Léa').length).toBeGreaterThan(0);
    await press(pressables(tree, 'Plus d’actions')[0]);
    expect(menuWords(tree)).toContain('Quitter cet événement');
    expect(menuWords(tree)).not.toContain('Supprimer');
  });

  it('is edited by an editor, who still leaves it rather than deletes it', async () => {
    const tree = await open('editor');
    expect(pressables(tree, 'Modifier')).toHaveLength(1);
    await press(pressables(tree, 'Plus d’actions')[0]);
    expect(menuWords(tree)).toContain('Quitter cet événement');
    expect(menuWords(tree)).not.toContain('Supprimer');
  });

  it('never offers « this and following » for a change to a shared series, but does to delete it', async () => {
    const tree = await open('owner', 'FREQ=WEEKLY');
    // Deleting: Google's three, as ever.
    await press(pressables(tree, 'Plus d’actions')[0]);
    expect(menuWords(tree)).toContain('Supprimer');
    await press(tree.root.findAll(node => node.props.accessibilityRole === 'menuitem' && typeof node.props.onPress === 'function' && node.findAll(inner => inner.props.children === 'Supprimer').length > 0, { deep: false })[0]);
    expect(pressables(tree, 'Cet événement et les suivants')).toHaveLength(1);
    await act(async () => navigationRef.goBack());
    await settle();
    // Changing: the series stays whole.
    await go('Edit', { id: 'dinner', at: `${on}T19:00` });
    const title = tree.root.findAll(node => typeof node.props.onChangeText === 'function' && node.props.value === 'Dîner')[0]!;
    await act(async () => title.props.onChangeText('Dîner chez Léa'));
    await press(pressables(tree, 'Enregistrer').at(-1));
    expect(pressables(tree, 'Cet événement')).toHaveLength(1);
    expect(pressables(tree, 'Tous les événements')).toHaveLength(1);
    expect(pressables(tree, 'Cet événement et les suivants')).toHaveLength(0);
    // One's own series, not shared, is cut as ever.
    await act(async () => setShares([]));
    await settle();
    expect(pressables(tree, 'Cet événement et les suivants')).toHaveLength(1);
  });
});

describe('what Claude cost this month', () => {
  const usage = { monthToDate: { analyses: 4, costUsd: 3 }, total: { analyses: 9, costUsd: 7 }, model: 'claude-opus-5-5', budgetUsd: 15, mine: { userId: 'u1', calls: 3, costUsd: 1.25 }, people: [{ userId: 'u2', calls: 5, costUsd: 1.5 }, { userId: 'u1', calls: 3, costUsd: 1.25 }, { userId: 'gone', calls: 1, costUsd: 0.25 }] };
  const withUsage = (role: AccountView['role']): void => {
    const base = global.fetch as unknown as (input: string, init?: { method?: string; body?: unknown }) => Promise<unknown>;
    global.fetch = jest.fn((input: string, init?: { method?: string; body?: unknown }) => {
      const url = new URL(input);
      if (url.pathname === '/api/usage') return Promise.resolve(answer(role === 'admin' ? usage : { ...usage, people: undefined }));
      if (url.pathname === '/api/settings' && init?.method !== 'PUT') return Promise.resolve(answer({ ...SETTINGS, analysis: { ...SETTINGS.analysis, enabled: true, keySource: 'settings', keyHint: 'abcd' } }));
      return base(input, init);
    }) as unknown as typeof fetch;
  };

  it('is said to each person on their account, and person by person to an admin in Claude’s section', async () => {
    withUsage('admin');
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('admin') } });
    // The server says Claude has a key (read as the Administration opens).
    await go('Admin', { section: 'reading' });
    const drawn = textOf(tree).replace(/[\u00a0\u202f]/g, ' ');
    expect(drawn).toContain('Ce mois-ci, par personne');
    // The highest first, each by the name the server gives them now; one whose account is gone is still counted.
    expect(drawn.indexOf('Léa')).toBeLessThan(drawn.indexOf('Quelqu’un qui n’est plus là'));
    expect(drawn).toMatch(/Léa\s+1,50 \$/);
    expect(drawn).toMatch(/Quelqu’un qui n’est plus là\s+0,25 \$/);
    await go('Account');
    expect(textOf(tree).replace(/[\u00a0\u202f]/g, ' ')).toContain('Claude ce mois-ci : 1,25 $');
  });

  it('is never listed by person for a member, who still reads their own', async () => {
    withUsage('member');
    const tree = await boot({ onboarded: true, server: { url: SERVER, token: 'session', account: account('member') } });
    await go('Settings');
    await go('Account');
    expect(textOf(tree).replace(/[\u00a0\u202f]/g, ' ')).toContain('Claude ce mois-ci : 1,25 $');
    expect(textOf(tree)).not.toContain('Ce mois-ci, par personne');
  });
});
