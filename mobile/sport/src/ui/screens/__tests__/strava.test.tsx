/**
 * Strava on the phone, read in French: the person's own section in Réglages (connecting opens Strava's
 * page with this app's link to come back to, the way back says how it went, a linked account imports
 * now) and the Administration's application.
 */
import { Linking } from 'react-native';
import { act } from 'react-test-renderer';

import type { ServerSettings } from '@unlease/core/sync/settings';
import { setServer } from '@shared/app/store/settingsStore';
import { useUiStore } from '@shared/app/store/uiStore';
import { navigationRef } from '@ui/navigation/navigationRef';

import { answer, boot, pressableWithText, settle, textOf, unmountAll } from './harness';

jest.useFakeTimers();

const SETTINGS: ServerSettings = {
  apps: { enabled: ['sport'] },
  setup: { done: true },
  analysis: { enabled: false, keySource: null, keyHint: null, model: 'claude-opus-5-5', budgetUsd: 15 },
  pages: { enabled: false, everywhere: true, web: true, reach: 'medium' },
  backup: { configured: false, endpoint: '', region: '', bucket: '', prefix: '', accessKeyId: '', secretHint: null, recurrence: 'off', keep: 30, storageClass: 'STANDARD' },
  drive: { provider: null, url: '', folder: '', library: null, tokenHint: null, leaving: false },
  calendar: { holidays: { country: null, region: null }, publishPath: null, ask: false, workDays: [1, 2, 3, 4, 5] },
  seerr: { url: '', keyHint: null },
  immich: { url: '', keyHint: null },
  meta: { tokenHint: null, instagram: null, expiresAt: null, refusedAt: null },
  strava: { clientId: '12345', secretHint: 'cdef', athlete: null, connectedAt: null, importedAt: null, refusedAt: null },
};

let settings: ServerSettings = SETTINGS;
let asked: { path: string; body: unknown }[] = [];

function fakeServer(input: string, init?: { method?: string; body?: unknown }) {
  const url = new URL(input);
  if (url.pathname === '/api/sync') return new Promise(() => {});
  if (url.pathname === '/api/health') return Promise.resolve(answer({ ok: true, analysis: false, version: '0.6.0', apps: ['sport'], setup: true }));
  if (url.pathname === '/api/settings' && init?.method !== 'PUT') return Promise.resolve(answer(settings));
  if (url.pathname === '/api/sport/strava/connect') {
    asked.push({ path: url.pathname, body: JSON.parse(String(init?.body)) });
    return Promise.resolve(answer({ url: 'https://www.strava.com/oauth/authorize?client_id=12345' }));
  }
  if (url.pathname === '/api/sport/strava/import') {
    asked.push({ path: url.pathname, body: null });
    return Promise.resolve(answer({ imported: 3 }));
  }
  return Promise.resolve(answer({ error: 'not found' }, 404));
}

async function open(params: Record<string, string>): Promise<void> {
  await act(async () => {
    setServer({ url: 'https://suite.test', token: 'jeton' });
    (navigationRef.navigate as (...args: unknown[]) => void)('OwnSetting', params);
  });
  await settle();
}

describe('Sport, Strava', () => {
  beforeEach(() => {
    settings = SETTINGS;
    asked = [];
    global.fetch = jest.fn(fakeServer) as unknown as typeof fetch;
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  afterAll(unmountAll);

  it('opens Strava’s page from « Se connecter à Strava », to come back to its own setting', async () => {
    const tree = await boot({ onboarded: true });
    await open({ section: 'sport-strava' });
    expect(textOf(tree)).toContain('Strava non connecté');
    await act(async () => {
      pressableWithText(tree, 'Se connecter à Strava').props.onPress();
    });
    await settle();
    expect(asked).toEqual([{ path: '/api/sport/strava/connect', body: { server: 'https://suite.test', back: expect.stringMatching(/^unlease-sport(-dev)?:\/\/settings\/own\/sport-strava$/) } }]);
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.strava.com/oauth/authorize?client_id=12345');
  });

  it('says it is connected when Strava sends the browser back, and imports now', async () => {
    settings = { ...SETTINGS, strava: { ...SETTINGS.strava, athlete: 'Ada Lovelace', connectedAt: 1, importedAt: null } };
    const tree = await boot({ onboarded: true });
    await open({ section: 'sport-strava', strava: 'connected' });
    expect(useUiStore.getState().snack).toMatchObject({ message: 'Strava connecté : vos activités arrivent dans Sport.', tone: 'success' });
    expect(textOf(tree)).toContain('Connecté en tant que Ada Lovelace');
    await act(async () => {
      pressableWithText(tree, 'Importer maintenant').props.onPress();
    });
    await settle();
    expect(asked.map(each => each.path)).toEqual(['/api/sport/strava/import']);
    expect(textOf(tree)).toContain('Déconnecter Strava');
  });

  it('lists the person’s Strava in Réglages, and the application in the Administration', async () => {
    const tree = await boot({ onboarded: true });
    await act(async () => {
      setServer({ url: 'https://suite.test', token: 'jeton' });
      (navigationRef.navigate as (...args: unknown[]) => void)('Settings');
    });
    await settle();
    expect(textOf(tree)).toContain('Strava non connecté');
    await act(async () => {
      (navigationRef.navigate as (...args: unknown[]) => void)('Admin', { section: 'sport-strava-app' });
    });
    await settle();
    expect(textOf(tree)).toContain('Client ID');
    expect(textOf(tree)).toContain('Tester et enregistrer');
  });
});
