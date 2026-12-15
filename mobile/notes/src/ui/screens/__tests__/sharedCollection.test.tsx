/**
 * A collection someone shares with this phone's person (the web's `LineScreen`): to view, it reads
 * as it is — a sentence in the add field's place, no « Modifier la collection », « Modules » nor
 * Claude's checks in its menu, its links opened but never stamped, moved, noted or deleted — and a
 * member leaves it (« Quitter la collection », asked first) instead of deleting it; an editor still
 * adds a link. Nothing is filed into a collection shared to view from anywhere else either, and a
 * selection binned on the board never moves someone else's links.
 */
import React from 'react';
import { TextInput } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { AccountView } from '@unlease/core/sync/accounts';
import type { ShareInfo } from '@unlease/core/sync/sharing';
import { INBOX_ID } from '@unlease/notes/models/entities';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { writePreference } from '@shared/data/repositories/stateRepository';
import { setShares, useSharesStore } from '@shared/app/store/sharesStore';
import { useUiStore } from '@shared/app/store/uiStore';
import { resetBootstrap } from '@app/bootstrap';
import { writableLines, linesOf } from '@app/hooks/useLines';
import { collectionOfShortcut, sharedCollections } from '@app/shareShortcuts';
import { addLink, createLine, createNote, trashLines, updateLink } from '@app/store/actions';
import { resetLibrary, useLibraryStore } from '@app/store/libraryStore';
import { AppProviders } from '@app/providers/AppProviders';
import { stampWord } from '@ui/components/Stamp';
import { navigationRef } from '@ui/navigation/navigationRef';

jest.useFakeTimers();

Object.assign((TextInput as unknown as { prototype: object }).prototype, { setSelection: jest.fn(), focus: jest.fn() });

const ME: AccountView = { id: 'u-sam', name: 'Sam', username: 'sam', color: 'sky', role: 'member', mustChangePassword: false, serverKey: false, founding: false };
const LEA = { id: 'u-lea', name: 'Léa', color: 'peach' };

interface Call {
  readonly method: string;
  readonly path: string;
}
let calls: Call[] = [];

const answer = (body: unknown, code = 200) => ({ ok: code < 400, status: code, headers: { get: () => null }, json: async () => body, clone: () => answer(body, code) });

/** The server as this test needs it: a sync that takes what is pushed, a long-poll that never answers, and the way out of a share. */
function fakeFetch(input: string, init?: { method?: string; body?: unknown }) {
  const url = new URL(input);
  const method = init?.method ?? 'GET';
  const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
  calls.push({ method, path: `${url.pathname}${url.search}` });
  if (url.pathname === '/api/sync') return (body as { wait?: number }).wait ? new Promise(() => {}) : Promise.resolve(answer({ records: [], cursor: 0, more: false, serverTime: Date.now() }));
  if (url.pathname === '/api/auth/me') return Promise.resolve(answer(ME));
  if (/^\/api\/shares\/[^/]+\/leave$/.test(url.pathname)) return Promise.resolve(answer(null, 204));
  return Promise.resolve(answer({ error: 'not found' }, 404));
}

const pressable = (tree: ReactTestRenderer, label: string): ReactTestInstance[] => tree.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function', { deep: false });

/** A menu's item by its words. */
const menuItem = (tree: ReactTestRenderer, label: string): ReactTestInstance | undefined =>
  tree.root.find(node => node.props.accessibilityRole === 'menu').findAll(node => node.props.accessibilityRole === 'menuitem' && typeof node.props.onPress === 'function' && node.findAll(inner => inner.props.children === label).length > 0, { deep: false })[0];

const texts = (tree: ReactTestRenderer): string[] => tree.root.findAll(node => typeof node.props.children === 'string').map(node => node.props.children as string);

/** The field a link's address is typed in, on a collection's page. */
const addField = (tree: ReactTestRenderer): ReactTestInstance | undefined => tree.root.findAll(node => node.type === TextInput && String(node.props.accessibilityLabel ?? '').startsWith('Adresse du lien'))[0];

/** A link's row on its collection's page: named by its title first, opening its page. */
const linkRow = (tree: ReactTestRenderer, title: string): ReactTestInstance | undefined =>
  tree.root.findAll(node => typeof node.props.accessibilityLabel === 'string' && (node.props.accessibilityLabel as string).startsWith(title) && typeof node.props.onPress === 'function', { deep: false })[0];

async function press(node: ReactTestInstance | undefined): Promise<void> {
  expect(node).toBeDefined();
  await act(async () => {
    node!.props.onPress();
    jest.advanceTimersByTime(400);
  });
}

interface Made {
  readonly tree: ReactTestRenderer;
  /** Léa's collection, with one link read. */
  readonly line: string;
  readonly link: string;
  /** One of this person's own. */
  readonly mine: string;
}

let mounted: ReactTestRenderer | null = null;

/** `pictures`: the link's kept pictures, written before the share comes (a viewer's own writes into it are refused). */
async function open(role: ShareInfo['role'], pictures: readonly string[] = []): Promise<Made> {
  closeDatabase();
  resetLibrary();
  resetBootstrap();
  openDatabase({ name: 'sharedcollection.sqlite' });
  writePreference('onboarded', true);
  writePreference('server', { url: 'https://unlease.test', token: 'jeton', account: ME });
  calls = [];
  jest.spyOn(global, 'fetch').mockImplementation(((input: string, init?: { method?: string; body?: unknown }) => fakeFetch(input, init)) as unknown as typeof fetch);
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppProviders />);
  });
  mounted = tree;
  let line = '';
  let link = '';
  let mine = '';
  await act(async () => {
    // Made while nothing is shared yet, as the sync lays someone else's records in.
    line = createLine({ title: 'Voyage' });
    mine = createLine({ title: 'Mode' });
    link = addLink('https://example.org/lisbonne', { noteId: line });
    updateLink(link, { status: 'ready', title: 'Lisbonne en trois jours', kind: 'article', comment: 'À lire avant de partir.', ...(pictures.length > 0 ? { imageIds: [...pictures] } : {}) });
    jest.advanceTimersByTime(400);
  });
  await act(async () => {
    setShares([{ id: 'share-1', root: { type: 'note', id: line }, owner: LEA, members: [{ person: { id: ME.id, name: ME.name, color: ME.color }, role: role === 'owner' ? 'editor' : role }], role }]);
    useUiStore.setState({ snack: null });
    jest.advanceTimersByTime(400);
  });
  return { tree, line, link, mine };
}

async function go(name: 'Line' | 'Link', id: string): Promise<void> {
  await act(async () => {
    (navigationRef.navigate as (...args: unknown[]) => void)(name, { id });
    jest.advanceTimersByTime(400);
  });
}

afterEach(async () => {
  const tree = mounted;
  mounted = null;
  if (tree) await act(async () => tree.unmount());
  jest.restoreAllMocks();
});

describe('a collection shared to view', () => {
  it('says whose it is in the add field’s place, and offers neither to edit it nor to delete it', async () => {
    const { tree, line } = await open('viewer');
    await go('Line', line);
    expect(texts(tree)).toContain('Léa vous partage cette collection : vous pouvez la consulter.');
    expect(addField(tree)).toBeUndefined();
    expect(pressable(tree, 'Coller le lien copié')).toHaveLength(0);
    // Her face in its head, opening who it is shared with.
    expect(pressable(tree, 'Partagé par Léa').length).toBeGreaterThan(0);
    await press(pressable(tree, 'Plus d’actions')[0]);
    expect(menuItem(tree, 'Modifier la collection')).toBeUndefined();
    expect(menuItem(tree, 'Modules')).toBeUndefined();
    expect(menuItem(tree, 'Supprimer la collection')).toBeUndefined();
    // Where this person keeps it is still theirs.
    expect(menuItem(tree, 'Épingler sur le tableau') ?? menuItem(tree, 'Retirer du tableau')).toBeDefined();
    // Left, never deleted: asked first, then the server is told.
    await press(menuItem(tree, 'Quitter la collection'));
    expect(texts(tree)).toEqual(expect.arrayContaining(['Quitter « Voyage » ?', 'Vous ne l’aurez plus dans vos applications ; Léa en reste propriétaire et peut vous l’ouvrir de nouveau.']));
    expect(calls.some(call => /\/leave$/.test(call.path))).toBe(false);
    expect(useLibraryStore.getState().notes[line]?.trashedAt).toBeNull();
    await press(pressable(tree, 'Quitter').at(-1));
    expect(calls.some(call => call.method === 'POST' && call.path === '/api/shares/share-1/leave')).toBe(true);
    expect(useSharesStore.getState().shares).toEqual([]);
  });

  it('opens its links without stamping them from their row', async () => {
    const { tree, line, link } = await open('viewer');
    await go('Line', line);
    const row = linkRow(tree, 'Lisbonne en trois jours');
    expect(row).toBeDefined();
    // No « tamponner » for TalkBack, and nothing held moves it.
    expect(row!.props.accessibilityActions ?? []).toEqual([]);
    expect(row!.props.onAccessibilityAction).toBeUndefined();
    await act(async () => {
      row!.props.onLongPress?.();
      jest.advanceTimersByTime(400);
    });
    expect(texts(tree)).not.toContain('Changer de collection');
    expect(useLibraryStore.getState().links[link]?.done).toBe(false);
    // Pressed, it opens the link's page, which only reads.
    await press(row);
    expect(texts(tree)).toContain('Lisbonne en trois jours');
    expect(pressable(tree, stampWord('article'))).toHaveLength(0);
    expect(pressable(tree, 'Ouvrir la page').length).toBeGreaterThan(0);
    const note = tree.root.findAll(node => node.type === TextInput && node.props.accessibilityLabel === 'Votre note sur ce lien')[0];
    expect(note?.props.editable).toBe(false);
    await press(pressable(tree, 'Plus d’actions').at(-1));
    expect(menuItem(tree, 'Changer de collection')).toBeUndefined();
    expect(menuItem(tree, 'Supprimer')).toBeUndefined();
    expect(menuItem(tree, 'Copier l’adresse')).toBeDefined();
  });

  it('shows which picture is its main one, and offers no other', async () => {
    const { tree, link } = await open('viewer', ['image-a', 'image-b']);
    await go('Link', link);
    expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Photo principale').length).toBeGreaterThan(0);
    expect(pressable(tree, 'En faire la photo principale')).toHaveLength(0);
  });

  it('is never offered as a place to file a link, from the app or the share sheet', async () => {
    const { line, mine } = await open('viewer');
    const library = useLibraryStore.getState();
    const all = linesOf(library.noteOrder, library.notes).map(each => each.id);
    expect(all).toEqual(expect.arrayContaining([line, mine]));
    expect(writableLines(linesOf(library.noteOrder, library.notes)).map(each => each.id)).not.toContain(line);
    expect(sharedCollections(library).map(each => each.id)).toEqual([mine]);
    // A sharing shortcut published before it was shared to view files as any share.
    expect(collectionOfShortcut(`collection:${line}`, library)).toBeNull();
    expect(collectionOfShortcut(`collection:${mine}`, library)).toBe(mine);
  });
});

describe('a collection shared to edit', () => {
  it('still takes a link, and stamps one from its row; its member leaves it all the same', async () => {
    const { tree, line, link } = await open('editor');
    await go('Line', line);
    expect(texts(tree)).not.toContain('Léa vous partage cette collection : vous pouvez la consulter.');
    const field = addField(tree);
    expect(field).toBeDefined();
    await act(async () => {
      field!.props.onChangeText('https://example.org/porto');
      jest.advanceTimersByTime(50);
    });
    await press(pressable(tree, 'Ajouter')[0]);
    const held = (useLibraryStore.getState().linksByNote[line] ?? []).map(id => useLibraryStore.getState().links[id]?.url);
    expect(held).toEqual(expect.arrayContaining(['https://example.org/porto', 'https://example.org/lisbonne']));
    // The row's stamp is theirs too.
    const row = linkRow(tree, 'Lisbonne en trois jours');
    expect((row!.props.accessibilityActions as { name: string }[]).map(action => action.name)).toEqual(['stamp']);
    await act(async () => {
      row!.props.onAccessibilityAction();
      jest.advanceTimersByTime(400);
    });
    expect(useLibraryStore.getState().links[link]?.done).toBe(true);
    await press(pressable(tree, 'Plus d’actions')[0]);
    expect(menuItem(tree, 'Modifier la collection')).toBeDefined();
    expect(menuItem(tree, 'Modules')).toBeDefined();
    expect(menuItem(tree, 'Supprimer la collection')).toBeUndefined();
    expect(menuItem(tree, 'Quitter la collection')).toBeDefined();
    // On the link's page, what a viewer's lacks: the stamp at its foot, its note to type in.
    await go('Link', link);
    expect(pressable(tree, 'Remettre à faire').length).toBeGreaterThan(0);
    const note = tree.root.findAll(node => node.type === TextInput && node.props.accessibilityLabel === 'Votre note sur ce lien')[0];
    expect(note?.props.editable).not.toBe(false);
  });

  it('makes another of a link’s pictures the main one from its page, with « Annuler »', async () => {
    const { tree, link } = await open('editor');
    await act(async () => {
      updateLink(link, { imageIds: ['image-a', 'image-b', 'image-c'] });
      jest.advanceTimersByTime(400);
    });
    await go('Link', link);
    const make = pressable(tree, 'En faire la photo principale');
    expect(make).toHaveLength(2);
    await press(make[1]);
    expect(useLibraryStore.getState().links[link]?.cover).toBe('image-c');
    const snack = useUiStore.getState().snack;
    expect(snack).toMatchObject({ message: 'Photo principale choisie', action: { label: 'Annuler' } });
    await act(async () => {
      snack!.action!.run();
      jest.advanceTimersByTime(400);
    });
    expect(useLibraryStore.getState().links[link]?.cover).toBeNull();
  });
});

describe('someone else’s collection binned with a selection', () => {
  it('keeps its links where they are, and asks whether to leave it', async () => {
    const { tree, line, link, mine } = await open('editor');
    let own = '';
    await act(async () => {
      own = addLink('https://example.org/pull', { noteId: mine });
      createNote({ kind: 'text', title: 'Pense-bête', body: '' });
      jest.advanceTimersByTime(400);
    });
    await act(async () => {
      // As the board's « Supprimer » does once the person said where the links go.
      trashLines([line, mine], INBOX_ID);
      jest.advanceTimersByTime(400);
    });
    const state = useLibraryStore.getState();
    // This person's own collection went, its link to « Non classé »…
    expect(state.notes[mine]?.trashedAt).not.toBeNull();
    expect(state.links[own]?.noteId).toBe(INBOX_ID);
    // …Léa's stays whole, and the shell asks.
    expect(state.notes[line]?.trashedAt).toBeNull();
    expect(state.links[link]?.noteId).toBe(line);
    expect(texts(tree)).toContain('Quitter ce que Léa vous partage ?');
  });
});
