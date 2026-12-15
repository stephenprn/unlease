/**
 * Sharing a note from the phone (the web's `ShareDialog`): its owner picks people of the server in
 * « Partager avec des personnes », the server is asked, and the note's bar shows their faces; a note
 * someone shares with this person to view reads as it is, with « Quitter » in place of « Supprimer »,
 * and a write that reaches it all the same is kept off it and said on a slip. Putting away a note
 * someone else shares (the board's « Corbeille ») writes nothing: the shell asks « Quitter ? ».
 */
import React from 'react';
import { TextInput } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { AccountView } from '@unlease/core/sync/accounts';
import type { ShareInfo } from '@unlease/core/sync/sharing';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { writePreference } from '@shared/data/repositories/stateRepository';
import { setShares, useSharesStore } from '@shared/app/store/sharesStore';
import { resetBootstrap } from '@app/bootstrap';
import { showSnack } from '@shared/app/store/uiStore';
import { createNote, trashNotes, updateNote } from '@app/store/actions';
import { resetLibrary, useLibraryStore } from '@app/store/libraryStore';
import { AppProviders } from '@app/providers/AppProviders';
import { navigationRef } from '@ui/navigation/navigationRef';

jest.useFakeTimers();

Object.assign((TextInput as unknown as { prototype: object }).prototype, { setSelection: jest.fn(), focus: jest.fn() });

const ME: AccountView = { id: 'u-sam', name: 'Sam', username: 'sam', color: 'sky', role: 'admin', mustChangePassword: false, serverKey: false, founding: false };
const LEA = { id: 'u-lea', name: 'Léa', color: 'peach' };
const TOM = { id: 'u-tom', name: 'Tom', color: 'leaf' };

interface Call {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}
let calls: Call[] = [];

const answer = (body: unknown, code = 200) => ({ ok: code < 400, status: code, headers: { get: () => null }, json: async () => body, clone: () => answer(body, code) });

/** The server's routes as sharing uses them; a sync takes what is pushed at once, and a long-poll waits forever (nothing comes). */
function fakeFetch(input: string, init?: { method?: string; body?: unknown }) {
  const url = new URL(input);
  const method = init?.method ?? 'GET';
  const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
  calls.push({ method, path: `${url.pathname}${url.search}`, body });
  if (url.pathname === '/api/sync') return (body as { wait?: number }).wait ? new Promise(() => {}) : Promise.resolve(answer({ records: [], cursor: 0, more: false, serverTime: Date.now() }));
  if (url.pathname === '/api/auth/me') return Promise.resolve(answer(ME));
  if (url.pathname === '/api/users' && url.search === '?directory') return Promise.resolve(answer([{ id: ME.id, name: ME.name, color: ME.color }, LEA, TOM]));
  if (url.pathname === '/api/shares' && method === 'POST') {
    const asked = body as { rootType: string; rootId: string; members: { userId: string; role: string }[] };
    return Promise.resolve(
      answer({ id: 'share-1', root: { type: asked.rootType, id: asked.rootId }, owner: { id: ME.id, name: ME.name, color: ME.color }, members: asked.members.map(member => ({ person: member.userId === LEA.id ? LEA : TOM, role: member.role })), role: 'owner' }, 201),
    );
  }
  if (/^\/api\/shares\/[^/]+\/leave$/.test(url.pathname)) return Promise.resolve(answer(null, 204));
  return Promise.resolve(answer({ error: 'not found' }, 404));
}

const pressable = (tree: ReactTestRenderer, label: string): ReactTestInstance[] => tree.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function', { deep: false });

/** A menu's item by its words. */
const menuItem = (tree: ReactTestRenderer, label: string): ReactTestInstance | undefined =>
  tree.root.find(node => node.props.accessibilityRole === 'menu').findAll(node => node.props.accessibilityRole === 'menuitem' && typeof node.props.onPress === 'function' && node.findAll(inner => inner.props.children === label).length > 0, { deep: false })[0];

const texts = (tree: ReactTestRenderer): string[] => tree.root.findAll(node => typeof node.props.children === 'string').map(node => node.props.children as string);

async function press(node: ReactTestInstance | undefined): Promise<void> {
  expect(node).toBeDefined();
  await act(async () => {
    node!.props.onPress();
    jest.advanceTimersByTime(400);
  });
}

async function openNote(): Promise<{ tree: ReactTestRenderer; id: string }> {
  closeDatabase();
  resetLibrary();
  resetBootstrap();
  openDatabase({ name: 'sharing.sqlite' });
  writePreference('onboarded', true);
  writePreference('server', { url: 'https://unlease.test', token: 'jeton', account: ME });
  calls = [];
  jest.spyOn(global, 'fetch').mockImplementation(((input: string, init?: { method?: string; body?: unknown }) => fakeFetch(input, init)) as unknown as typeof fetch);
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppProviders />);
  });
  let id = '';
  await act(async () => {
    id = createNote({ kind: 'text', title: 'Courses', body: 'Pain' });
  });
  await act(async () => {
    (navigationRef.navigate as (...args: unknown[]) => void)('Note', { id });
    jest.advanceTimersByTime(400);
  });
  return { tree, id };
}

afterEach(() => jest.restoreAllMocks());

it('shares a note with people of the server, and shows their faces in its bar', async () => {
  const { tree, id } = await openNote();
  await press(pressable(tree, 'Plus d’actions')[0]);
  await press(menuItem(tree, 'Partager avec des personnes'));
  // The people of the server, this person left out; none chosen yet, so nothing to send.
  expect(texts(tree)).toEqual(expect.arrayContaining(['Partager « Courses »', 'Chacun garde son épingle, ses labels, sa couleur et ses archives.', 'Personnes du serveur', 'Léa', 'Tom']));
  expect(pressable(tree, 'Sam')).toHaveLength(0);
  await press(pressable(tree, 'Léa')[0]);
  // Chosen, she can edit until told otherwise; « Peut voir » is a tap away.
  expect(texts(tree)).toEqual(expect.arrayContaining(['Partagé avec', 'Peut modifier', 'Peut voir', 'Ajouter une personne']));
  await press(pressable(tree, 'Partager').at(-1));
  expect(calls.find(call => call.method === 'POST' && call.path === '/api/shares')?.body).toEqual({ rootType: 'note', rootId: id, members: [{ userId: LEA.id, role: 'editor' }] });
  // The note itself reached the server before it was shared: the server shares what it holds.
  const pushed = calls.findIndex(call => call.path === '/api/sync' && (call.body as { records: { id: string }[] }).records.some(record => record.id === id));
  expect(pushed).toBeGreaterThanOrEqual(0);
  expect(pushed).toBeLessThan(calls.findIndex(call => call.method === 'POST' && call.path === '/api/shares'));
  expect(useSharesStore.getState().shares.map(share => share.root)).toEqual([{ type: 'note', id }]);
  // Her face in the note's bar, which opens the sheet again.
  expect(pressable(tree, 'Partagé avec…').length).toBeGreaterThan(0);
  await act(async () => tree.unmount());
});

it('reads a note shared to view, and leaves it instead of deleting it', async () => {
  const { tree, id } = await openNote();
  const share: ShareInfo = { id: 'share-2', root: { type: 'note', id }, owner: LEA, members: [{ person: { id: ME.id, name: ME.name, color: ME.color }, role: 'viewer' }], role: 'viewer' };
  await act(async () => {
    setShares([share]);
    jest.advanceTimersByTime(400);
  });
  expect(texts(tree)).toContain('Léa vous partage cette note : vous pouvez la voir.');
  const title = tree.root.findAll(node => node.type === TextInput && node.props.accessibilityLabel === 'Titre')[0];
  expect(title?.props.editable).toBe(false);
  // A write that gets to the library's door all the same changes nothing, and the shell says so.
  await act(async () => {
    updateNote(id, { title: 'Les miennes' });
    jest.advanceTimersByTime(400);
  });
  expect(useLibraryStore.getState().notes[id]?.title).toBe('Courses');
  expect(texts(tree)).toContain('Léa vous le partage en lecture seule : rien n’a été modifié.');
  await press(pressable(tree, 'Plus d’actions')[0]);
  expect(menuItem(tree, 'Supprimer')).toBeUndefined();
  await press(menuItem(tree, 'Quitter'));
  // Asked first: the note stays Léa's.
  expect(texts(tree)).toContain('Vous ne l’aurez plus dans vos applications ; Léa en reste propriétaire et peut vous l’ouvrir de nouveau.');
  await press(pressable(tree, 'Quitter').at(-1));
  expect(calls.some(call => call.method === 'POST' && call.path === '/api/shares/share-2/leave')).toBe(true);
  expect(useSharesStore.getState().shares).toEqual([]);
  await act(async () => tree.unmount());
});

it('asks whether to leave a shared note put in the bin, writes nothing, and leaves on « Quitter »', async () => {
  const { tree, id } = await openNote();
  const share: ShareInfo = { id: 'share-3', root: { type: 'note', id }, owner: LEA, members: [{ person: { id: ME.id, name: ME.name, color: ME.color }, role: 'editor' }], role: 'editor' };
  await act(async () => {
    setShares([share]);
    jest.advanceTimersByTime(400);
  });
  // As the board's selection does: the write, then its own slip with the way back.
  await act(async () => {
    const undo = trashNotes([id]);
    showSnack('Note mise à la corbeille', { label: 'Annuler', run: undo }, { tone: 'success' });
    jest.advanceTimersByTime(400);
  });
  // Nothing went to the bin, and nothing says it did.
  expect(useLibraryStore.getState().notes[id]?.trashedAt).toBeNull();
  expect(texts(tree)).not.toContain('Note mise à la corbeille');
  expect(texts(tree)).toEqual(expect.arrayContaining(['Quitter ce que Léa vous partage ?', 'Ce n’est pas à vous de le supprimer. En le quittant, il disparaît de vos applications et de vos appareils ; Léa et les autres le gardent tel quel.']));
  expect(calls.some(call => /\/leave$/.test(call.path))).toBe(false);
  await press(pressable(tree, 'Quitter').at(-1));
  expect(calls.some(call => call.method === 'POST' && call.path === '/api/shares/share-3/leave')).toBe(true);
  expect(useSharesStore.getState().shares).toEqual([]);
  expect(texts(tree)).toContain('Vous avez quitté ce que partage Léa');
  await act(async () => tree.unmount());
});

it('leaves the shared note where it is when the question is cancelled', async () => {
  const { tree, id } = await openNote();
  const share: ShareInfo = { id: 'share-4', root: { type: 'note', id }, owner: LEA, members: [{ person: { id: ME.id, name: ME.name, color: ME.color }, role: 'viewer' }], role: 'viewer' };
  await act(async () => {
    setShares([share]);
    jest.advanceTimersByTime(400);
  });
  await act(async () => {
    trashNotes([id]);
    jest.advanceTimersByTime(400);
  });
  expect(texts(tree)).toContain('Quitter ce que Léa vous partage ?');
  await press(pressable(tree, 'Annuler').at(-1));
  expect(texts(tree)).not.toContain('Quitter ce que Léa vous partage ?');
  expect(calls.some(call => /\/leave$/.test(call.path))).toBe(false);
  expect(useSharesStore.getState().shares).toHaveLength(1);
  expect(useLibraryStore.getState().notes[id]?.trashedAt).toBeNull();
  await act(async () => tree.unmount());
});
