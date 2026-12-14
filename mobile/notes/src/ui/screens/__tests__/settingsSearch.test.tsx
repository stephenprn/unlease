/**
 * Settings are searched from Réglages, never from the board: Réglages' own field, its sections giving
 * way to the places the words name while they are typed, each row opening Réglages at its section
 * (scrolled to it), « Apparence »'s page for the look's, or the Administration's section; Back lets go
 * of the words first. Réglages itself: Carnet's own first, the look one row opening its page, the
 * Administration last.
 */
import React from 'react';
import { BackHandler, ScrollView } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { APP_WORDS } from '@unlease/core/appWords';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { writePreference } from '@shared/data/repositories/stateRepository';
import { resetBootstrap } from '@app/bootstrap';
import { createNote } from '@app/store/actions';
import { resetLibrary } from '@app/store/libraryStore';
import { AppProviders } from '@app/providers/AppProviders';
import { navigationRef } from '@ui/navigation/navigationRef';
import { SettingsScroll } from '@shared/ui/features/settings/SettingsScroll';
import type { RootStackParamList } from '@ui/navigation/types';

jest.useFakeTimers();

function outermost(tree: ReactTestRenderer, match: (props: Record<string, unknown>) => boolean): ReactTestInstance[] {
  return tree.root.findAll(node => match(node.props as Record<string, unknown>), { deep: false });
}

function textOf(tree: ReactTestRenderer): string {
  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === 'string') parts.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object' && 'children' in node) walk((node as { children: unknown }).children);
  };
  walk(tree.toJSON());
  return parts.join(' ');
}

/** The text inside one element (Réglages' scroll). */
function textIn(node: ReactTestInstance): string {
  return node.children.map(child => (typeof child === 'string' ? child : textIn(child))).join(' ');
}

let mounted: ReactTestRenderer | null = null;

async function boot(seed?: () => void): Promise<ReactTestRenderer> {
  const previous = mounted;
  if (previous) await act(async () => previous.unmount());
  closeDatabase();
  resetLibrary();
  resetBootstrap();
  openDatabase({ name: 'settings-search.sqlite' });
  writePreference('onboarded', true);
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppProviders />);
  });
  if (seed) await act(async () => seed());
  await act(async () => {
    jest.advanceTimersByTime(500);
  });
  mounted = tree;
  return tree;
}

async function go<K extends keyof RootStackParamList>(screen: K, params?: RootStackParamList[K]): Promise<void> {
  await act(async () => {
    (navigationRef.navigate as (...args: unknown[]) => void)(screen, params);
    jest.advanceTimersByTime(400);
  });
}

async function search(tree: ReactTestRenderer, query: string): Promise<void> {
  // Every note's search, or a view's (« Rechercher dans « Archives » »).
  const field = outermost(tree, props => typeof props.placeholder === 'string' && (props.placeholder === APP_WORDS.notes.search || props.placeholder.startsWith('Rechercher dans')) && typeof props.onChangeText === 'function')[0]!;
  await act(async () => {
    (field.props.onChangeText as (text: string) => void)(query);
    jest.advanceTimersByTime(300);
  });
}

/** The settings' rows shown: their titles. */
const settingRows = (tree: ReactTestRenderer): string[] =>
  outermost(tree, props => typeof props.title === 'string' && typeof props.onPress === 'function' && typeof props.supporting === 'string' && /^(Réglages|Administration)/.test(props.supporting)).map(row => row.props.title as string);

async function press(node: ReactTestInstance): Promise<void> {
  await act(async () => {
    (node.props.onPress as () => void)();
    jest.advanceTimersByTime(400);
  });
}

afterAll(async () => {
  const previous = mounted;
  if (previous) await act(async () => previous.unmount());
});

/** Words typed in Réglages' own field. */
async function searchSettings(tree: ReactTestRenderer, query: string): Promise<void> {
  const field = outermost(tree, props => props.accessibilityLabel === 'Rechercher dans les réglages' && typeof props.onChangeText === 'function')[0]!;
  await act(async () => {
    (field.props.onChangeText as (text: string) => void)(query);
    jest.advanceTimersByTime(300);
  });
}

/** Android's Back, to the listeners registered last first, as the platform does. */
let backs: Parameters<typeof BackHandler.addEventListener>[1][] = [];
async function pressBack(): Promise<boolean> {
  let handled = false;
  await act(async () => {
    handled = [...backs].reverse().some(handler => handler(undefined as never) === true);
    jest.advanceTimersByTime(400);
  });
  return handled;
}

beforeEach(() => {
  backs = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    backs.push(handler);
    return { remove: () => (backs = backs.filter(each => each !== handler)) };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the board’s search', () => {
  it('finds notes only, never a setting', async () => {
    const tree = await boot(() => {
      createNote({ kind: 'text', title: 'Café en grains' });
    });
    await search(tree, 'grain');
    expect(settingRows(tree)).toEqual([]);
    expect(textOf(tree)).toMatch(/1\srésultat/);
    await search(tree, 'budget');
    expect(settingRows(tree)).toEqual([]);
    expect(textOf(tree)).toContain('Aucun résultat pour « budget »');
  });
});

describe('Réglages’ search', () => {
  it('puts the places the words name in place of the sections, and opens « Apparence » at the section', async () => {
    const tree = await boot();
    await go('Settings');
    await searchSettings(tree, 'grain');
    expect(settingRows(tree)).toEqual(['Grain du papier', 'Grain sur le fond']);
    // The sections give way.
    const scroll = tree.root.findByType(SettingsScroll);
    expect(textIn(scroll)).not.toContain('Langue');
    await press(outermost(tree, props => props.title === 'Grain sur le fond' && typeof props.onPress === 'function')[0]!);
    expect(navigationRef.getCurrentRoute()).toMatchObject({ name: 'Appearance', params: { section: 'ground' } });
    expect(textOf(tree)).toContain('Couleurs unies');

    // « Apparence » lands on « Fond » once it is laid out (12 over it, the list's own room), until the person scrolls.
    const landing = tree.root.findAllByType(SettingsScroll).at(-1)!;
    const scrolled = landing.findByType(ScrollView).instance as { scrollTo: jest.Mock };
    scrolled.scrollTo = jest.fn();
    const ground = tree.root.find(node => node.props.anchor === 'ground').find(node => typeof node.props.onLayout === 'function');
    const layout = (y: number) => ({ nativeEvent: { layout: { x: 0, y, width: 360, height: 400 } } });
    await act(async () => {
      (ground.props.onLayout as (event: unknown) => void)(layout(900));
      jest.advanceTimersByTime(50);
    });
    expect(scrolled.scrollTo).toHaveBeenLastCalledWith({ y: 888, animated: false });
    // A section above it settled taller: it follows.
    await act(async () => {
      (ground.props.onLayout as (event: unknown) => void)(layout(960));
      jest.advanceTimersByTime(50);
    });
    expect(scrolled.scrollTo).toHaveBeenLastCalledWith({ y: 948, animated: false });
    // Moved by hand: it stays where the person put it.
    await act(async () => {
      (landing.findByType(ScrollView).props.onScrollBeginDrag as (event: unknown) => void)({ nativeEvent: {} });
      (ground.props.onLayout as (event: unknown) => void)(layout(1000));
      jest.advanceTimersByTime(50);
    });
    expect(scrolled.scrollTo).toHaveBeenCalledTimes(2);
  });

  it('opens the Administration at its section, shows every place found, and says when none answers', async () => {
    const tree = await boot();
    await go('Settings');
    await searchSettings(tree, 'budget');
    expect(settingRows(tree)).toEqual(['Budget mensuel']);
    await press(outermost(tree, props => props.title === 'Budget mensuel' && typeof props.onPress === 'function')[0]!);
    expect(navigationRef.getCurrentRoute()).toMatchObject({ name: 'Admin', params: { section: 'reading' } });

    await go('Settings');
    await searchSettings(tree, 'données');
    expect(settingRows(tree).length).toBeGreaterThan(3);

    await searchSettings(tree, 'lisbonne');
    expect(settingRows(tree)).toEqual([]);
    expect(textOf(tree)).toContain('Aucun réglage pour « lisbonne »');
  });

  it('lands on a section of Réglages itself, and Back lets go of the words before leaving', async () => {
    const tree = await boot();
    await go('Settings');
    await searchSettings(tree, 'tableau');
    expect(settingRows(tree)).toEqual(['Disposition du tableau']);
    const scroll = tree.root.findByType(SettingsScroll);
    const scrolled = scroll.findByType(ScrollView).instance as { scrollTo: jest.Mock };
    scrolled.scrollTo = jest.fn();
    await press(outermost(tree, props => props.title === 'Disposition du tableau' && typeof props.onPress === 'function')[0]!);
    // Still Réglages, its sections back, the words gone.
    expect(navigationRef.getCurrentRoute()?.name).toBe('Settings');
    expect(textIn(tree.root.findByType(SettingsScroll))).toContain('Langue');
    // Carnet's section, laid out again, is landed on.
    const notes = tree.root.find(node => node.props.anchor === 'notes').find(node => typeof node.props.onLayout === 'function');
    await act(async () => {
      (notes.props.onLayout as (event: unknown) => void)({ nativeEvent: { layout: { x: 0, y: 80, width: 360, height: 400 } } });
      jest.advanceTimersByTime(50);
    });
    expect(scrolled.scrollTo).toHaveBeenLastCalledWith({ y: 68, animated: false });

    await searchSettings(tree, 'fond');
    expect(settingRows(tree).length).toBeGreaterThan(0);
    expect(await pressBack()).toBe(true);
    expect(navigationRef.getCurrentRoute()?.name).toBe('Settings');
    expect(settingRows(tree)).toEqual([]);
    expect(textIn(tree.root.findByType(SettingsScroll))).toContain('Langue');
  });
});

describe('Réglages', () => {
  it('puts Carnet’s own first, the look one row opening its page, and the Administration last', async () => {
    const tree = await boot();
    await go('Settings');
    // Réglages' own words (the drawer under the board names the Administration too).
    const text = textIn(tree.root.findByType(SettingsScroll));
    // Carnet's section, then « Apparence », « Langue », « Données », and the way to the Administration.
    const order = ['Carnet', 'Tableau', 'Apparence', 'Langue', 'Données', 'Administration'].map(words => text.indexOf(words));
    expect(order.every(at => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // No gallery on the overview.
    expect(text).not.toContain('Palettes');
    // The look in words on its row: the theme, the palette, the ground.
    const row = outermost(tree, props => props.title === 'Apparence' && typeof props.onPress === 'function')[0]!;
    expect(row.props.supporting).toBe('Thème du système · apparence d’origine');
    await press(row);
    expect(navigationRef.getCurrentRoute()?.name).toBe('Appearance');
    for (const words of ['Thème', 'Grain du papier', 'Couleurs', 'Fond']) expect(textOf(tree)).toContain(words);
    // Back is Réglages.
    await act(async () => {
      navigationRef.goBack();
      jest.advanceTimersByTime(400);
    });
    expect(navigationRef.getCurrentRoute()?.name).toBe('Settings');
  });
});
