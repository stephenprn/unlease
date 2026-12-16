import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_APPEARANCE, PALETTE_COLORS } from '@unlease/design/appearance';
import type { AdminStatus } from '@unlease/core/sync/admin';
import type { AppId } from '@unlease/core/apps';
import type { BackupSettings, ServerSettings } from '@unlease/core/sync/settings';

import { freshLibrary } from '@test/library';
import { resetSettings, useSettingsStore } from '../../app/store/settings';
import { setServerSettings } from '../../app/store/serverSettings';
import { stopSync } from '../../app/sync/loop';
import { SetupScreen } from '../screens/SetupScreen';

const NO_S3: BackupSettings = { configured: false, endpoint: '', region: '', bucket: '', prefix: '', accessKeyId: '', secretHint: null, recurrence: 'off', keep: 30, storageClass: 'STANDARD' };
const SNAPSHOT = 'carnet-2026-10-25T03-00-00Z.tar.gz';

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

const CAMILLE = { id: '01a00000-0000-7000-8000-000000000001', username: 'camille', name: 'Camille Martin', color: 'green' };
const LEA = { id: '01a00000-0000-7000-8000-000000000002', username: 'lea', name: 'Léa Martin', color: 'violet' };

const status = (notes: number): AdminStatus => ({
  server: { version: '0.1.0', notes, pages: 0, contacts: 0, events: 0, files: 0, fileBytes: 0 },
  backup: { running: false, last: null, lastSuccessAt: null, nextAt: null },
  drive: { running: false, files: 0, bytes: 0, waiting: 0, lastPassAt: null, error: null },
  restore: { running: false, startedAt: null, finishedAt: null, error: null, report: null, thawing: false },
});

/**
 * A server (new and empty, or holding `notes` and set up already when `done`): its health, settings
 * that PUT changes (S3 set daily, as the real one; the apps; the setup done), the status, a
 * snapshot, restores.
 */
function fakeServer(notes = 0, done = notes > 0, accounts: { claim?: boolean; temporary?: boolean } | null = {}) {
  let backup = NO_S3;
  let claim = accounts?.claim === true;
  let me: Record<string, unknown> = { ...CAMILLE, role: 'admin', mustChangePassword: false, serverKey: false };
  let apps: AppId[] = ['notes', 'pages'];
  let setupDone = done;
  const sent: { method: string; path: string; body: unknown }[] = [];
  const view = (): ServerSettings => ({
    apps: { enabled: apps },
    setup: { done: setupDone },
    analysis: { enabled: false, keySource: null, keyHint: null, model: 'claude-opus-5-5', budgetUsd: 15 },
    pages: { enabled: false, everywhere: true, web: true, reach: 'medium' },
    backup,
    drive: { provider: null, url: '', folder: '/Unlease', library: null, tokenHint: null, leaving: false },
    calendar: { holidays: { country: null, region: null }, publishPath: null, ask: false, workDays: [1, 2, 3, 4, 5] },
    seerr: { url: '', keyHint: null },
    immich: { url: '', keyHint: null },
    meta: { tokenHint: null, instagram: null, expiresAt: null, refusedAt: null },
    strava: { clientId: '', secretHint: null, athlete: null, connectedAt: null, importedAt: null, refusedAt: null },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const { pathname, search } = new URL(url);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body;
      sent.push({ method, path: `${pathname}${search}`, body });
      if (pathname === '/api/health') return json({ ok: true, version: '0.1.0', apiVersion: 1, apps, setup: setupDone, analysis: false, ...(accounts ? { accounts: { claim } } : {}) });
      if (accounts && pathname === '/api/auth/profiles') return json({ profiles: claim ? null : [CAMILLE, LEA], claim });
      if (accounts && pathname === '/api/auth/sessions' && method === 'POST') {
        const sent = body as { user: string; password: string };
        if (sent.password !== 'correct horse') return json({ error: 'Wrong name or password' }, 401);
        const who = sent.user === LEA.username ? LEA : CAMILLE;
        me = { ...who, role: who === CAMILLE ? 'admin' : 'member', mustChangePassword: accounts.temporary === true, serverKey: false };
        return json({ token: 'uls_session-token-123456', account: me });
      }
      if (accounts && pathname === '/api/auth/claim') {
        claim = false;
        const sent = body as { name: string; username: string };
        me = { id: CAMILLE.id, name: sent.name, username: sent.username, color: 'green', role: 'admin', mustChangePassword: false, serverKey: false };
        return json({ token: 'uls_session-token-123456', account: me });
      }
      if (accounts && pathname === '/api/auth/password' && method === 'PUT') {
        me = { ...me, mustChangePassword: false };
        return new Response(null, { status: 204 });
      }
      if (accounts && pathname === '/api/auth/me') return json(me);
      if (pathname === '/api/settings' && method === 'PUT') {
        const patch = body as { backup?: Partial<BackupSettings>; apps?: AppId[]; setupDone?: true };
        if (patch.backup) backup = { ...backup, ...patch.backup, configured: true, recurrence: 'daily', secretHint: '…1234' };
        if (patch.apps) apps = patch.apps;
        if (patch.setupDone) setupDone = true;
        return json(view());
      }
      if (pathname === '/api/settings') return json(view());
      if (pathname === '/api/admin') return json(status(notes));
      if (pathname === '/api/admin/backups') return json({ snapshots: [{ name: SNAPSHOT, at: Date.parse('2026-10-25T03:00:00Z'), bytes: 180_000 }] });
      if (pathname === '/api/admin/restore') return json({ ...status(notes), restore: { running: true, startedAt: Date.now(), finishedAt: null, error: null, report: null, thawing: false } }, 202);
      if (pathname === '/api/sync') return json({ records: [], cursor: 0, more: false, serverTime: Date.now(), epoch: 'e1' });
      return json({ error: 'not found' }, 404);
    }),
  );
  return { sent, puts: () => sent.filter(request => request.path === '/api/settings' && request.method === 'PUT').map(request => request.body) };
}

/**
 * On to the appearance: past the import (« Vos données », offered while the app holds nothing and has
 * an importer), left for later, when this app's setup shows it.
 */
async function toAppearance(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  const heading = await screen.findByRole('heading', { name: /^(Vos données|Apparence)$/ });
  if (heading.textContent === 'Vos données') {
    await user.click(screen.getByRole('button', { name: 'Plus tard' }));
    await screen.findByRole('heading', { name: 'Apparence' });
  }
}

/** The address, then Camille's face and her password. */
async function signInAt(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByLabelText('Adresse du serveur'), 'https://unlease.test');
  await user.click(screen.getByRole('button', { name: 'Continuer' }));
  await user.click(await screen.findByRole('radio', { name: 'Camille Martin' }));
  await user.type(screen.getByLabelText('Mot de passe de Camille Martin'), 'correct horse');
  await user.click(screen.getByRole('button', { name: 'Se connecter' }));
}

/** Connected to a new server, past its apps as they come, on "Votre serveur". */
async function connect(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await signInAt(user);
  await screen.findByRole('heading', { name: 'Vos applications' });
  await screen.findByRole('checkbox', { name: /^Carnet/ });
  await user.click(screen.getByRole('button', { name: 'Continuer' }));
  await screen.findByRole('heading', { name: 'Votre serveur' });
}

describe('the first run', () => {
  beforeEach(async () => {
    await freshLibrary();
    resetSettings();
    setServerSettings(null);
  });

  afterEach(() => {
    stopSync();
    vi.unstubAllGlobals();
  });

  it('sets a new server up from its list: S3 from Scaleway Paris, then the newest backup brought back', async () => {
    const user = userEvent.setup();
    const server = fakeServer();
    render(<SetupScreen />);
    await connect(user);
    expect(useSettingsStore.getState().onboarded).toBe(false);
    expect(screen.getByText('Étape 3 sur 5', { exact: false })).toBeInTheDocument();
    // On a server that held nothing, bringing a backup back comes first.
    const rows = within(screen.getByRole('list', { name: 'Votre serveur' })).getAllByRole('button');
    expect(rows.map(row => row.textContent)).toEqual([
      expect.stringMatching(/^Retrouver vos données/),
      expect.stringMatching(/^Claude/),
      expect.stringMatching(/^Sauvegarde sur S3/),
      expect.stringMatching(/^Fichiers sur Seafile/),
      expect.stringMatching(/^Films et séries avec Seerr/),
      // Pages is on: its albums come from Immich.
      expect.stringMatching(/^Photos sur Immich/),
    ]);

    await user.click(screen.getByRole('button', { name: /^Sauvegarde sur S3/ }));
    await screen.findByRole('heading', { name: 'Sauvegarde sur S3' });
    expect(screen.getByRole('textbox', { name: 'Adresse du service' })).toHaveValue('https://s3.fr-par.scw.cloud');
    expect(screen.getByRole('textbox', { name: 'Région' })).toHaveValue('fr-par');
    await user.type(screen.getByRole('textbox', { name: 'Bucket' }), 'mes-sauvegardes');
    await user.type(screen.getByRole('textbox', { name: 'Clé d’accès' }), 'SCWACCESSKEY');
    await user.type(screen.getByLabelText('Clé secrète'), 'secret-de-test-1234');
    await user.click(screen.getByRole('button', { name: 'Tester et enregistrer' }));
    await waitFor(() =>
      expect(server.puts().at(-1)).toEqual({ backup: { endpoint: 'https://s3.fr-par.scw.cloud', region: 'fr-par', prefix: 'unlease', bucket: 'mes-sauvegardes', accessKeyId: 'SCWACCESSKEY', secretAccessKey: 'secret-de-test-1234' } }),
    );

    // Back on the list, the row says what it holds now.
    await user.click(await screen.findByRole('button', { name: 'Continuer' }));
    await screen.findByRole('heading', { name: 'Votre serveur' });
    expect(screen.getByText('mes-sauvegardes/unlease · chaque jour')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Retrouver vos données/ }));
    await screen.findByRole('heading', { name: 'Retrouver vos données' });
    expect(await screen.findByRole('radio', { checked: true })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Restaurer cette sauvegarde' }));
    await waitFor(() => expect(server.sent.some(request => request.path === '/api/admin/restore?mode=merge' && (request.body as { snapshot: string }).snapshot === SNAPSHOT)).toBe(true));
    expect(await screen.findByText('Restauration en cours…')).toBeInTheDocument();
  });

  it('leaves a row for later, then the appearance, and « Commencer » marks the server set up', async () => {
    const user = userEvent.setup();
    const server = fakeServer();
    render(<SetupScreen />);
    await connect(user);
    await user.click(screen.getByRole('button', { name: /^Films et séries avec Seerr/ }));
    await screen.findByRole('heading', { name: 'Films et séries avec Seerr' });
    expect(screen.getByText(/Dans Seerr : Réglages, puis Général/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Plus tard' }));
    await screen.findByRole('heading', { name: 'Votre serveur' });
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    await toAppearance(user);
    await user.click(screen.getByRole('button', { name: 'Commencer' }));
    await waitFor(() => expect(useSettingsStore.getState().onboarded).toBe(true));
    expect(server.puts().at(-1)).toEqual({ setupDone: true });
  });

  it('picks the apps the server runs, each saved at once, this one kept on, the announced ones not tickable, and keeps the rows to what they use', async () => {
    const user = userEvent.setup();
    const server = fakeServer();
    render(<SetupScreen />);
    await signInAt(user);
    await screen.findByRole('heading', { name: 'Vos applications' });
    const carnet = await screen.findByRole('checkbox', { name: /^Carnet/ });
    const pages = screen.getByRole('checkbox', { name: /^Pages/ });
    expect(carnet).toHaveAttribute('aria-checked', 'true');
    expect(pages).toHaveAttribute('aria-checked', 'true');
    // Agenda is ready: off on this server, tickable.
    const agenda = screen.getByRole('checkbox', { name: /^Agenda/ });
    expect(agenda).toHaveAttribute('aria-checked', 'false');
    expect(agenda).not.toHaveAttribute('aria-disabled', 'true');

    // Carnet is the app being set up: it stays on, said so.
    expect(carnet).toHaveAttribute('aria-disabled', 'true');
    expect(within(carnet).getByText('Cette application')).toBeInTheDocument();
    await user.click(carnet);
    expect(server.puts()).toEqual([]);

    // Pages off: saved at once.
    await user.click(pages);
    await waitFor(() => expect(server.puts().at(-1)).toEqual({ apps: ['notes'] }));
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /^Pages/ })).toHaveAttribute('aria-checked', 'false'));

    // Carnet's Seerr is one of its rows.
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    await screen.findByRole('heading', { name: 'Votre serveur' });
    const rows = within(screen.getByRole('list', { name: 'Votre serveur' })).getAllByRole('button');
    expect(rows.map(row => row.textContent)).toContainEqual(expect.stringMatching(/Seerr/));

    // Claude once, for every app on, its key's source said: without Pages, nothing of its questions.
    await user.click(screen.getByRole('button', { name: /^Claude/ }));
    expect(await screen.findByText(/Carnet : chaque lien enregistré est lu/)).toBeInTheDocument();
    expect(screen.queryByText(/Pages : des questions sur vos pages/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'console.anthropic.com' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Questions sur les pages' })).not.toBeInTheDocument();
  });

  it('joins a server already set up straight from the appearance', async () => {
    const user = userEvent.setup();
    fakeServer(12);
    render(<SetupScreen />);
    await signInAt(user);
    await screen.findByRole('heading', { name: 'Apparence' });
    await waitFor(() => expect(screen.getByText('Étape 2 sur 2', { exact: false })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Commencer' }));
    expect(useSettingsStore.getState().onboarded).toBe(true);
    expect(screen.queryByRole('heading', { name: 'Votre serveur' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Vos applications' })).not.toBeInTheDocument();
  });

  it('says a refused token under the token on a server from before accounts, and what to check when nothing answers under the address', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const { hostname, pathname } = new URL(url);
        if (hostname === 'nulle-part.test') throw new TypeError('Failed to fetch');
        if (pathname === '/api/health') return json({ ok: true, version: '0.1.0', apiVersion: 1, analysis: false });
        return json({ error: 'unauthorized' }, 401);
      }),
    );
    render(<SetupScreen />);
    await user.type(screen.getByLabelText('Adresse du serveur'), 'https://unlease.test');
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    // No accounts on that server: its token, as before.
    await user.type(await screen.findByLabelText('Jeton'), 'mauvais');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByText('Jeton refusé par le serveur')).toBeInTheDocument();
    expect(screen.getByLabelText('Jeton')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Adresse du serveur')).not.toHaveAttribute('aria-invalid');

    await user.clear(screen.getByLabelText('Adresse du serveur'));
    await user.type(screen.getByLabelText('Adresse du serveur'), 'https://nulle-part.test');
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(await screen.findByText('Serveur injoignable : vérifiez l’adresse, et que le serveur est en marche.')).toBeInTheDocument();
    expect(screen.getByLabelText('Adresse du serveur')).toHaveAttribute('aria-invalid', 'true');
  });

  it('says a wrong password under the password, the face kept', async () => {
    const user = userEvent.setup();
    fakeServer();
    render(<SetupScreen />);
    await user.type(screen.getByLabelText('Adresse du serveur'), 'https://unlease.test');
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(await screen.findByRole('heading', { name: 'Qui êtes-vous ?' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Léa Martin' }));
    await user.type(screen.getByLabelText('Mot de passe de Léa Martin'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByText('Nom ou mot de passe incorrect')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Léa Martin' })).toHaveAttribute('aria-checked', 'true');
    expect(useSettingsStore.getState().server).toBeNull();
    // Another account: the username typed instead of a face.
    await user.click(screen.getByRole('button', { name: 'Un autre compte' }));
    expect(screen.getByLabelText('Nom d’utilisateur')).toBeInTheDocument();
  });

  it('makes a new server’s first account with the server key', async () => {
    const user = userEvent.setup();
    const server = fakeServer(0, false, { claim: true });
    render(<SetupScreen />);
    await user.type(screen.getByLabelText('Adresse du serveur'), 'https://unlease.test');
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(await screen.findByRole('heading', { name: 'Le premier compte du serveur' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Votre nom'), 'Élise Durand');
    // The username follows the name until typed.
    expect(screen.getByLabelText('Nom d’utilisateur')).toHaveValue('elise.durand');
    await user.type(screen.getByLabelText('Mot de passe'), 'a long password');
    await user.type(screen.getByLabelText('Clé du serveur'), 'the-server-key');
    await user.click(screen.getByRole('button', { name: 'Créer le compte' }));
    await screen.findByRole('heading', { name: 'Vos applications' });
    expect(server.sent.find(request => request.path === '/api/auth/claim')?.body).toMatchObject({ serverKey: 'the-server-key', name: 'Élise Durand', username: 'elise.durand', password: 'a long password' });
    expect(useSettingsStore.getState().server).toMatchObject({ url: 'https://unlease.test', token: 'uls_session-token-123456', account: { username: 'elise.durand', role: 'admin' } });
  });

  it('replaces a temporary password before going on', async () => {
    const user = userEvent.setup();
    const server = fakeServer(12, true, { temporary: true });
    render(<SetupScreen />);
    await signInAt(user);
    expect(await screen.findByRole('heading', { name: 'Choisissez votre mot de passe' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'my own password');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByRole('heading', { name: 'Apparence' });
    expect(server.sent.find(request => request.path === '/api/auth/password')?.body).toEqual({ next: 'my own password' });
  });

  it('says what is missing when « Continuer » is pressed empty, and sends nothing', async () => {
    const user = userEvent.setup();
    const server = fakeServer();
    render(<SetupScreen />);
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    const address = screen.getByLabelText('Adresse du serveur');
    expect(address).toHaveAccessibleDescription('Saisissez l’adresse de votre serveur.');
    expect(address).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Un champ est à corriger.');
    expect(server.sent).toEqual([]);
    await user.type(address, 'https://unlease.test');
    expect(address).not.toHaveAttribute('aria-invalid');
  });

  it('keeps everything in this browser: the appearance, then the app', async () => {
    const user = userEvent.setup();
    render(<SetupScreen />);
    await user.click(screen.getByRole('button', { name: 'Tout garder dans ce navigateur' }));
    await toAppearance(user);
    expect(useSettingsStore.getState().onboarded).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Commencer' }));
    expect(useSettingsStore.getState()).toMatchObject({ onboarded: true, server: null, appearance: DEFAULT_APPEARANCE });
  });

  it('shows the address when the server serves the page, asking only who you are', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const path = new URL(url, location.origin).pathname;
        if (path === '/api/health') return json({ ok: true, version: '0.1.0', apiVersion: 1, apps: ['notes', 'pages'], setup: true, analysis: false, accounts: { claim: false } });
        if (path === '/api/auth/profiles') return json({ profiles: [CAMILLE], claim: false });
        return json({ error: 'not found' }, 404);
      }),
    );
    render(<SetupScreen />);
    expect(await screen.findByText('L’adresse de cette page : c’est votre serveur qui la sert.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Adresse du serveur')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    // One face: chosen already, its password asked.
    expect(await screen.findByLabelText('Mot de passe de Camille Martin')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Un autre serveur' }));
    await user.click(screen.getByRole('button', { name: 'Une autre adresse' }));
    expect(screen.getByLabelText('Adresse du serveur')).toHaveValue(location.origin);
  });

  it('speaks English from the welcome on', async () => {
    const user = userEvent.setup();
    render(<SetupScreen />);
    await user.click(screen.getByRole('button', { name: 'English' }));
    expect(useSettingsStore.getState().locale).toBe('en');
    const back = await screen.findByRole('button', { name: 'Français' });
    expect(back).toHaveAttribute('lang', 'fr');
    expect(screen.getByLabelText('Server address')).toBeInTheDocument();
    // The language is the interface's, kept beyond this test.
    await user.click(back);
    expect(useSettingsStore.getState().locale).toBe('fr');
  });

  it('keeps a look chosen on the way, and can go back to the original', async () => {
    const user = userEvent.setup();
    render(<SetupScreen />);
    await user.click(screen.getByRole('button', { name: 'Tout garder dans ce navigateur' }));
    await toAppearance(user);
    await user.click(screen.getByRole('radio', { name: 'Mimosa' }));
    await user.click(screen.getByRole('radio', { name: 'Opale' }));
    expect(useSettingsStore.getState().appearance).toMatchObject({ ...PALETTE_COLORS.mimosa, ground: { kind: 'preset', key: 'opale' } });
    await user.click(screen.getByRole('button', { name: 'Revenir à l’apparence d’origine' }));
    expect(useSettingsStore.getState().appearance).toEqual(DEFAULT_APPEARANCE);
    await user.click(screen.getByRole('radio', { name: 'Lagon' }));
    await user.click(screen.getByRole('button', { name: 'Commencer' }));
    expect(useSettingsStore.getState()).toMatchObject({ onboarded: true, appearance: { ground: { kind: 'preset', key: 'lagon' } } });
  });
});
