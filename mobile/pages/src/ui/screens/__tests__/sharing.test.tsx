/**
 * Pages someone else shares with this phone's person (the web's `PageMenu`): a page shared to view
 * offers nothing that would be refused (no sub-page, no version history, no « Garder hors de
 * Claude »), a page inside a viewed share nothing of where it sits either (no move, copy, lock or
 * bin), and a member's shared page is left on a confirmed « Quitter », never binned, from its own
 * menu as from its row held down; its owner's menu stays whole. A shared page shows who else has it
 * on its row, a viewed page is never somewhere to move to, and its history is not reached.
 */
import React from 'react';
import { TextInput } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { AccountView } from '@unlease/core/sync/accounts';
import type { ShareInfo } from '@unlease/core/sync/sharing';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { writePreference } from '@shared/data/repositories/stateRepository';
import { setShares, useSharesStore } from '@shared/app/store/sharesStore';
import { useSettingsStore } from '@shared/app/store/settingsStore';
import { setDrawerOpen, useUiStore } from '@shared/app/store/uiStore';
import { resetBootstrap } from '@app/bootstrap';
import { resetLibrary, useLibraryStore } from '@app/store/libraryStore';
import { createPage, insertBlock, trashPage } from '@app/store/pages';
import { AppProviders } from '@app/providers/AppProviders';
import { navigationRef } from '@ui/navigation/navigationRef';

jest.useFakeTimers();

Object.assign((TextInput as unknown as { prototype: object }).prototype, { setSelection: jest.fn(), focus: jest.fn() });

const ME: AccountView = { id: 'u-sam', name: 'Sam', username: 'sam', color: 'sky', role: 'member', mustChangePassword: false, serverKey: false, founding: false };
const SAM = { id: ME.id, name: ME.name, color: ME.color };
const LEA = { id: 'u-lea', name: 'Léa', color: 'peach' };

let calls: { readonly method: string; readonly path: string }[] = [];

const answer = (body: unknown, code = 200) => ({ ok: code < 400, status: code, headers: { get: () => null }, json: async () => body, clone: () => answer(body, code) });

/** The server as these screens use it: a sync waits forever (nothing comes), leaving a share is taken. */
function fakeFetch(input: string, init?: { method?: string }) {
  const url = new URL(input);
  const method = init?.method ?? 'GET';
  calls.push({ method, path: url.pathname });
  if (url.pathname === '/api/sync') return new Promise(() => {});
  if (url.pathname === '/api/auth/me') return Promise.resolve(answer(ME));
  if (/^\/api\/shares\/[^/]+\/leave$/.test(url.pathname)) return Promise.resolve(answer(null, 204));
  return Promise.resolve(answer({ error: 'not found' }, 404));
}

const pressable = (tree: ReactTestRenderer, label: string): ReactTestInstance[] => tree.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function', { deep: false });

/** The menu's items, by their words, in order (none while no menu is open). */
function menuLabels(tree: ReactTestRenderer): string[] {
  const menus = tree.root.findAll(node => node.props.accessibilityRole === 'menu', { deep: false });
  if (menus.length === 0) return [];
  return menus[0]!
    .findAll(node => node.props.accessibilityRole === 'menuitem' && typeof node.props.onPress === 'function', { deep: false })
    .map(item => item.findAll(inner => typeof inner.props.children === 'string')[0]?.props.children as string);
}

const menuItem = (tree: ReactTestRenderer, label: string): ReactTestInstance | undefined =>
  tree.root.find(node => node.props.accessibilityRole === 'menu').findAll(node => node.props.accessibilityRole === 'menuitem' && typeof node.props.onPress === 'function' && node.findAll(inner => inner.props.children === label).length > 0, { deep: false })[0];

const texts = (tree: ReactTestRenderer): string[] => tree.root.findAll(node => typeof node.props.children === 'string').map(node => node.props.children as string);

/** The pressable rows drawing `text` (a sheet's row is named by its words). */
const rowsWith = (tree: ReactTestRenderer, text: string): ReactTestInstance[] => tree.root.findAll(node => typeof node.props.onPress === 'function' && node.findAll(child => child.children.includes(text)).length > 0, { deep: false });

async function press(node: ReactTestInstance | undefined): Promise<void> {
  expect(node).toBeDefined();
  await act(async () => {
    node!.props.onPress();
    jest.advanceTimersByTime(400);
  });
}

async function settle(): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(400);
  });
}

interface Pages {
  /** Léa's page, shared with this person. */
  readonly trip: string;
  /** A page inside it. */
  readonly day: string;
  /** Pages of this person's own. */
  readonly own: string;
  readonly other: string;
}

let mounted: ReactTestRenderer | null = null;

/** The app on its pages, signed in on a server where Claude answers about pages; `role`: how Léa's page is shared with this person (null: it is their own, not shared). */
async function boot(role: ShareInfo['role'] | null): Promise<{ tree: ReactTestRenderer; pages: Pages; share: ShareInfo | null }> {
  const previous = mounted;
  if (previous) await act(async () => previous.unmount());
  closeDatabase();
  resetLibrary();
  resetBootstrap();
  openDatabase({ name: 'sharing.sqlite' });
  writePreference('onboarded', true);
  writePreference('server', { url: 'https://unlease.test', token: 'jeton', account: ME });
  calls = [];
  jest.spyOn(global, 'fetch').mockImplementation(((input: string, init?: { method?: string }) => fakeFetch(input, init)) as unknown as typeof fetch);
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppProviders />);
  });
  mounted = tree;
  let pages!: Pages;
  await act(async () => {
    const trip = createPage({ title: 'Voyage' });
    insertBlock(trip, trip, 0, { kind: 'text', text: 'Lisbonne en mai' });
    const day = createPage({ parentId: trip, title: 'Jour 1' });
    const own = createPage({ title: 'Recettes' });
    const other = createPage({ title: 'Archives' });
    pages = { trip, day, own, other };
    useSettingsStore.setState({ reading: true, pagesAsk: { enabled: true, everywhere: true, web: true, reach: 'medium' } });
    useUiStore.setState({ snack: null, leaveAsk: null });
  });
  const share: ShareInfo | null = role ? { id: 'share-1', root: { type: 'block', id: pages.trip }, owner: role === 'owner' ? SAM : LEA, members: role === 'owner' ? [{ person: LEA, role: 'editor' }] : [{ person: SAM, role }], role } : null;
  await act(async () => {
    setShares(share ? [share] : []);
    jest.advanceTimersByTime(400);
  });
  return { tree, pages, share };
}

async function openMenu(tree: ReactTestRenderer, page: string): Promise<string[]> {
  await act(async () => {
    (navigationRef.navigate as (...args: unknown[]) => void)('Page', { id: page });
    jest.advanceTimersByTime(400);
  });
  await press(pressable(tree, 'Plus d’actions')[0]);
  return menuLabels(tree);
}

afterEach(() => jest.restoreAllMocks());

afterAll(async () => {
  const last = mounted;
  if (last) await act(async () => last.unmount());
});

describe('a page’s menu', () => {
  it('is whole for its owner, shared or not', async () => {
    const whole = ['Demander à Claude', 'Ajouter une sous-page', 'Déplacer vers…', 'Dupliquer', 'Partager en Markdown', 'Partager avec des personnes', 'Historique des versions', 'Garder hors de Claude', 'Protéger par mot de passe', 'Mettre à la corbeille'];
    const alone = await boot(null);
    expect(await openMenu(alone.tree, alone.pages.trip)).toEqual(whole);
    const shared = await boot('owner');
    expect(await openMenu(shared.tree, shared.pages.trip)).toEqual(whole.map(label => (label === 'Partager avec des personnes' ? 'Partagé avec…' : label)));
    // Its own page goes to the bin as ever, with the way back on its slip.
    await press(menuItem(shared.tree, 'Mettre à la corbeille'));
    expect(useLibraryStore.getState().blocks[shared.pages.trip]!.trashedAt).not.toBeNull();
    expect(texts(shared.tree)).toContain('Page placée dans la corbeille');
    expect(useUiStore.getState().leaveAsk).toBeNull();
  });

  it('offers a viewer no sub-page, no history and nothing about Claude’s reading, and « Quitter » for the bin', async () => {
    const { tree, pages } = await boot('viewer');
    const labels = await openMenu(tree, pages.trip);
    expect(texts(tree)).toContain('Léa vous partage cette page : vous pouvez la voir.');
    expect(labels).toEqual(['Demander à Claude', 'Déplacer vers…', 'Dupliquer', 'Partager en Markdown', 'Partagé avec…', 'Protéger par mot de passe', 'Quitter']);
    for (const gone of ['Ajouter une sous-page', 'Historique des versions', 'Garder hors de Claude', 'Montrer à Claude', 'Mettre à la corbeille']) expect(labels).not.toContain(gone);
  });

  it('keeps an editor’s menu whole but for the bin, which is « Quitter »', async () => {
    const { tree, pages } = await boot('editor');
    const labels = await openMenu(tree, pages.trip);
    expect(labels).toEqual(['Demander à Claude', 'Ajouter une sous-page', 'Déplacer vers…', 'Dupliquer', 'Partager en Markdown', 'Partagé avec…', 'Historique des versions', 'Garder hors de Claude', 'Protéger par mot de passe', 'Quitter']);
  });

  it('offers nothing of where it sits for a page inside a share viewed: no move, copy, lock or bin', async () => {
    const { tree, pages } = await boot('viewer');
    const labels = await openMenu(tree, pages.day);
    expect(labels).toEqual(['Demander à Claude', 'Partager en Markdown']);
    // An editor's page inside the share keeps everything: its bin is its own (the shared page is the one above).
    const editing = await boot('editor');
    expect(await openMenu(editing.tree, editing.pages.day)).toEqual(['Demander à Claude', 'Ajouter une sous-page', 'Déplacer vers…', 'Dupliquer', 'Partager en Markdown', 'Historique des versions', 'Garder hors de Claude', 'Protéger par mot de passe', 'Mettre à la corbeille']);
  });

  it('asks before a member leaves, writes nothing, and leaves on « Quitter »', async () => {
    const { tree, pages } = await boot('viewer');
    await openMenu(tree, pages.trip);
    await press(menuItem(tree, 'Quitter'));
    expect(texts(tree)).toEqual(expect.arrayContaining(['Quitter ce que Léa vous partage ?', 'Ce n’est pas à vous de le supprimer. En le quittant, il disparaît de vos applications et de vos appareils ; Léa et les autres le gardent tel quel.']));
    // Asked, not done: the page is Léa's, as it was, and the screen stays on it.
    expect(useLibraryStore.getState().blocks[pages.trip]!.trashedAt).toBeNull();
    expect(calls.some(call => /\/leave$/.test(call.path))).toBe(false);
    expect(navigationRef.getCurrentRoute()?.name).toBe('Page');
    await press(pressable(tree, 'Quitter').at(-1));
    expect(calls.some(call => call.method === 'POST' && call.path === '/api/shares/share-1/leave')).toBe(true);
    expect(useSharesStore.getState().shares).toEqual([]);
    expect(texts(tree)).toContain('Vous avez quitté ce que partage Léa');
    // Left, it is no longer here: back on the pages.
    expect(navigationRef.getCurrentRoute()?.name).toBe('Pages');
  });
});

describe('a shared page among the pages', () => {
  it('shows who else has it, and held down offers « Quitter », never the bin nor a sub-page to a viewer', async () => {
    const { tree, pages } = await boot('viewer');
    // Its row names who shares it; this person's own pages name no one.
    const row = (title: string) => tree.root.findAll(node => typeof node.props.onLongPress === 'function' && typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith(title), { deep: false });
    expect(row('Voyage').at(-1)!.props.accessibilityLabel).toContain('Partagé par Léa');
    expect(row('Recettes').at(-1)!.props.accessibilityLabel).not.toContain('Partagé');
    await act(async () => {
      row('Voyage').at(-1)!.props.onLongPress();
      jest.advanceTimersByTime(400);
    });
    expect(texts(tree)).toContain('Léa vous partage cette page : vous pouvez la voir.');
    expect(rowsWith(tree, 'Ajouter une sous-page')).toHaveLength(0);
    expect(rowsWith(tree, 'Mettre à la corbeille')).toHaveLength(0);
    expect(rowsWith(tree, 'Dupliquer').length).toBeGreaterThan(0);
    await press(rowsWith(tree, 'Quitter').at(-1));
    expect(texts(tree)).toContain('Quitter ce que Léa vous partage ?');
    expect(texts(tree)).not.toContain('Page placée dans la corbeille');
    expect(useLibraryStore.getState().blocks[pages.trip]!.trashedAt).toBeNull();
    await press(pressable(tree, 'Annuler').at(-1));
    expect(useSharesStore.getState().shares).toHaveLength(1);
    expect(calls.some(call => /\/leave$/.test(call.path))).toBe(false);
  });

  it('shows its faces in the drawer’s tree, and offers nothing for a page inside a share viewed', async () => {
    const { tree, pages } = await boot('viewer');
    await act(async () => {
      setDrawerOpen(true);
      jest.advanceTimersByTime(400);
    });
    // The faces of the shared page itself, in the tree and on the home's row; none on the page inside it.
    expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Partagé par Léa' && node.props.accessible === true, { deep: false }).length).toBeGreaterThanOrEqual(2);
    const branch = tree.root.findAll(node => node.props.accessibilityRole === 'menuitem' && typeof node.props.onLongPress === 'function' && node.findAll(child => child.children.includes('Voyage')).length > 0, { deep: false });
    expect(branch.length).toBeGreaterThan(0);
    await act(async () => {
      branch.at(-1)!.props.onLongPress();
      jest.advanceTimersByTime(400);
    });
    expect(rowsWith(tree, 'Quitter').length).toBeGreaterThan(0);
    expect(rowsWith(tree, 'Mettre à la corbeille')).toHaveLength(0);
    // A write that reaches the library all the same (an older path) puts nothing in the bin and says nothing false.
    await act(async () => {
      trashPage(pages.day);
      jest.advanceTimersByTime(400);
    });
    expect(useLibraryStore.getState().blocks[pages.day]!.trashedAt).toBeNull();
    expect(texts(tree)).toContain('Léa vous le partage en lecture seule : rien n’a été modifié.');
  });

  it('is never somewhere to move a page to when it is shared to view, and its history is not reached', async () => {
    const { tree, pages } = await boot('viewer');
    await openMenu(tree, pages.own);
    await press(menuItem(tree, 'Déplacer vers…'));
    const places = (label: string) => tree.root.findAll(node => node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel === label && typeof node.props.onPress === 'function', { deep: false });
    expect(places('Archives').length).toBeGreaterThan(0);
    expect(places('Voyage')).toHaveLength(0);
    expect(places('Jour 1, Voyage')).toHaveLength(0);
    // « Historique des versions » opened all the same (a link kept from before): the screen goes back.
    await act(async () => {
      (navigationRef.navigate as (...args: unknown[]) => void)('Versions', { page: pages.trip });
      jest.advanceTimersByTime(400);
    });
    await settle();
    expect(navigationRef.getCurrentRoute()?.name).not.toBe('Versions');
    // An editor moves pages into the shared one.
    const editing = await boot('editor');
    await openMenu(editing.tree, editing.pages.own);
    await press(menuItem(editing.tree, 'Déplacer vers…'));
    expect(editing.tree.root.findAll(node => node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel === 'Voyage' && typeof node.props.onPress === 'function', { deep: false }).length).toBeGreaterThan(0);
  });
});
