/**
 * Réglages, this device's own, in the same order in every app and on both clients (DESIGN's): the
 * app's own sections first, the ones used most (Carnet's board and reminders, Agenda's calendar,
 * Contacts' order); then « Apparence », one row saying the look now and opening its own page (the
 * theme, the paper's grain, the colours and the ground: `AppearanceScreen`); the language and the
 * languages a search by word understands; the keyboard's shortcuts (where a keyboard is at hand); the data (the app's rows, Carnet's links
 * cleaned; every app's bin), then what is done once (the Keep import); last, the way to the
 * Administration (the server and what it does for every app). Each section is a sheet of paper
 * pinned to the wall. At the top, Réglages' own search (`SettingsMatches`): while words are typed, the
 * places of Réglages and the Administration they name stand in for the sections.
 */
import { useId, useState } from 'react';

import { APPS } from '@unlease/core/apps';
import { languageWords } from '@unlease/core/appWords';
import { LOCALE_NAMES, LOCALES, t, tx } from '@unlease/core/i18n';
import { eraseRowWords } from '@unlease/core/services/erase';
import { plural } from '@unlease/core/services/format';
import { SETTINGS_SECTIONS } from '@unlease/core/services/settingsSearch';
import { lookWords } from '@unlease/design/appearance';

import { ROLE_NAMES } from '@unlease/core/services/accounts';

import { LANGUAGES, selectAccount, selectAppearance, selectLanguages, selectLocale, selectServer, selectServerApps, selectThemePreference, setInterfaceLocale, setLanguage, useAdminShown, useSettingsStore } from '../../app/store/settings';
import { purging, useRecordsRevision } from '../../app/store/records';
import { selectServerSettings, useServerFeature, useServerSettingsStore } from '../../app/store/serverSettings';
import { setShortcutsOpen, showSnack } from '../../app/store/ui';
import { theApp } from '../../modules';
import { Confirm } from '../components/Dialog';
import { CheckMark } from '../components/Checkbox';
import { Icon } from '../components/Icon';
import keys from '../components/keys.module.css';
import { Segmented } from '../components/Segmented';
import { LookPebbles } from '../features/appearance/AppearanceSections';
import { ownPlaces } from '../features/admin/places';
import { useSectionLanding } from '../features/settings/landing';
import { GroupHead } from '../features/settings/GroupHead';
import { Section } from '../features/settings/Section';
import { SettingsMatches, SettingsSearchField } from '../features/settings/SettingsMatches';
import styles from '../features/settings/settings.module.css';
import { PageHead } from '../navigation/PageHead';
import { ADMIN_GLYPH, navigate, ownSettingPath, paths } from '../router';

/** « Sur tous vos appareils »'s « i »: whose these settings are. */
const OWN_INFO = tx('Yours alone, kept on the server: the same on all your devices, and no one else’s.');

/** The server's host, the Administration row's value (« unlease.example.org »). */
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** "3 éléments supprimés définitivement": the app's bin. */
function emptiedMessage(count: number): string {
  if (count === 0) return t('The bin was already empty');
  return t('{items} for good', { items: plural(count, 'item deleted', 'items deleted') });
}

/**
 * « Apparence » on Réglages: one row, its own page behind it (the colours' and the ground's
 * galleries are long), the look now in its second line and in its two pebbles. It names itself, so
 * no title repeats it.
 */
function AppearanceRow() {
  const theme = useSettingsStore(selectThemePreference);
  const appearance = useSettingsStore(selectAppearance);
  const titleId = useId();
  return (
    <Section labelledBy={titleId}>
      <button type="button" className={styles.row} onClick={() => navigate(paths.appearance)}>
        <Icon name="palette" size={24} />
        <span className={styles.rowText}>
          <span id={titleId} className="t-body">
            {t('Appearance')}
          </span>
          <span className="t-meta">{lookWords(theme, appearance)}</span>
        </span>
        <LookPebbles />
        <Icon name="chevronRight" size={20} />
      </button>
    </Section>
  );
}

export function SettingsScreen() {
  const languages = useSettingsStore(selectLanguages);
  const locale = useSettingsStore(selectLocale);
  const server = useSettingsStore(selectServer);
  const app = theApp();
  // Carnet's and Pages' language note names what Claude writes: only once Claude has a key.
  const words = languageWords(app.id, useServerFeature('claude'));
  const sections = app.settingsSections ?? [];
  /** The app's own pieces that go in one place (`SettingsSection.place`). */
  const placed = (place: 'data' | 'last' | undefined) => sections.filter(section => section.place === place).map(({ id, Body }) => <Body key={id} />);
  const [confirmTrash, setConfirmTrash] = useState(false);
  // What the bin holds, read again at every write.
  useRecordsRevision();
  const binned = app.binCount?.() ?? null;
  const adminId = useId();
  const accountId = useId();
  const account = useSettingsStore(selectAccount);
  const adminShown = useAdminShown();
  const accountLine = !server
    ? t('No account: everything stays in this browser')
    : !account
      ? t('Connected with the server key')
      : account.serverKey
        ? t('Connected with the server key')
        : `@${account.username} · ${ROLE_NAMES[account.role]} · ${hostOf(server.url)}`;
  const keysId = useId();
  const own = ownPlaces(useSettingsStore(selectServerApps));
  const serverSettings = useServerSettingsStore(selectServerSettings);
  // `#language`, `#import` from a search; `#colors` (the look's, from before its page) goes on there.
  useSectionLanding(null);
  // Réglages' search: while words are typed, what they name in place of the sections.
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;

  return (
    <div className={styles.page}>
      <PageHead title={t('Settings')} />
      <SettingsSearchField query={query} onQuery={setQuery} />

      {searching ? (
        <SettingsMatches query={query} onOpen={() => setQuery('')} />
      ) : (
        <>

          {/* The app's own first: what is set most (Carnet's board, Agenda's calendar, Contacts' order). */}
          {placed(undefined)}

          {/* The person's own, kept on the server: the same on all their devices, theirs alone (their week, their published calendar, their Immich). */}
          {server && own.length > 0 ? (
            <Section title={t('On all your devices')} info={OWN_INFO}>
              {own.map(place => {
                const line = serverSettings ? place.line({ url: server.url, settings: serverSettings, status: null, now: 0, unavailable: false }) : null;
                return (
                  <button key={place.id} type="button" className={styles.row} onClick={() => navigate(ownSettingPath(place.id))}>
                    <Icon name={place.glyph} size={24} />
                    <span className={styles.rowText}>
                      <span className="t-body">{place.title}</span>
                      {line ? <span className="t-meta">{line.title}</span> : null}
                    </span>
                    <Icon name="chevronRight" size={20} />
                  </button>
                );
              })}
            </Section>
          ) : null}

          <AppearanceRow />

          {/* What the language changes is the « i »'s (Carnet's: what Claude writes of a link). */}
          <Section title={t('Language')} info={words.languageNote} id={SETTINGS_SECTIONS.language}>
            <div className={styles.block}>
              {/* Each language named in itself, so it is found whichever is shown. */}
              <Segmented label={words.language} value={locale} onChange={setInterfaceLocale} options={LOCALES.map(id => ({ value: id, label: LOCALE_NAMES[id] }))} />
            </div>
            <GroupHead title={t('Search by word')} />
            {LANGUAGES.map(language => {
              const on = languages.includes(language.id);
              // The last language left stays: a search needs one.
              const last = on && languages.length === 1;
              return (
                <button key={language.id} type="button" role="checkbox" aria-checked={on} aria-disabled={last || undefined} className={styles.row} lang={language.id} onClick={() => !last && setLanguage(language.id, !on)}>
                  <CheckMark checked={on} recede={last} />
                  <span className={`${styles.rowText} t-body`}>{language.name}</span>
                </button>
              );
            })}
          </Section>

          {/* The keyboard's shortcuts, a row of their own (they are not data): only where a mouse or a trackpad says a keyboard is at hand. */}
          <Section labelledBy={keysId} className={styles.keysSection}>
            <button type="button" className={styles.row} onClick={() => setShortcutsOpen(true)}>
              <Icon name="keyboard" size={24} />
              <span className={styles.rowText}>
                <span id={keysId} className="t-body">
                  {t('Keyboard shortcuts')}
                </span>
              </span>
              {/* The key that opens them anywhere, as the keyboard shows it. */}
              <kbd className={keys.kbd}>?</kbd>
            </button>
          </Section>

          <Section title={t('Data')} id={SETTINGS_SECTIONS.data}>
            {/* Imports first, wearing `download`; the app's exports and cleanings after. */}
            {app.importer ? (
              <button type="button" className={styles.row} onClick={() => navigate(paths.importer)}>
                <Icon name="download" size={24} />
                <span className={styles.rowText}>
                  <span className="t-body">{t('Import')}</span>
                  <span className="t-meta">{app.importer.source()}</span>
                </span>
                <Icon name="chevronRight" size={20} />
              </button>
            ) : null}
            {placed('data')}
            {/* The app's bin, when it has one, with what it holds: as on the phone, nothing to press while it is empty. */}
            {app.emptyBin && binned === 0 ? (
              <div className={styles.row}>
                <Icon name="trash" size={24} />
                <span className={styles.rowText}>
                  <span className="t-body">{t('Empty the bin')}</span>
                  <span className="t-meta">{t('The bin is empty.')}</span>
                </span>
              </div>
            ) : app.emptyBin ? (
              <button type="button" className={styles.row} onClick={() => setConfirmTrash(true)}>
                <Icon name="trash" size={24} />
                <span className={styles.rowText}>
                  <span className="t-body">{t('Empty the bin')}</span>
                  {binned !== null ? <span className="t-meta">{plural(binned, 'item')}</span> : null}
                </span>
              </button>
            ) : null}
            {/* Last, and in danger ink: its own page asks what goes, the token and the word. */}
            {app.erase ? (
              <button type="button" className={styles.row} onClick={() => navigate(paths.erase)}>
                <Icon name="eraser" size={24} />
                <span className={`${styles.rowText} ${styles.error} t-body`}>{eraseRowWords(APPS[app.id].name).title}</span>
                <Icon name="chevronRight" size={20} />
              </button>
            ) : null}
          </Section>

          {placed('last')}

          {/* The person signed in: their account, password and devices, on a page of its own. */}
          <Section labelledBy={accountId}>
            <button type="button" className={styles.row} onClick={() => navigate(paths.account)}>
              <Icon name="person" size={24} />
              <span className={styles.rowText}>
                <span id={accountId} className="t-body">
                  {account ? account.name : t('Account')}
                </span>
                <span className="t-meta">{accountLine}</span>
              </span>
              <Icon name="chevronRight" size={20} />
            </button>
          </Section>

          {/* Last, the server's: its one row names it, no section title over it saying the same. Its admins only, once the server has people. */}
          {adminShown ? (
            <Section labelledBy={adminId}>
              <button type="button" className={styles.row} onClick={() => navigate(paths.admin)}>
                <Icon name={ADMIN_GLYPH} size={24} />
                <span className={styles.rowText}>
                  <span id={adminId} className="t-body">
                    {t('Administration')}
                  </span>
                  {server ? <span className="t-meta">{hostOf(server.url)}</span> : null}
                </span>
                <Icon name="chevronRight" size={20} />
              </button>
            </Section>
          ) : null}
        </>
      )}

      <Confirm
        open={confirmTrash}
        title={t('Empty the bin?')}
        message={t('What is in {app}’s bin will be deleted for good, on all your devices.', { app: APPS[app.id].name })}
        confirmLabel={t('Empty')}
        danger
        onCancel={() => setConfirmTrash(false)}
        onConfirm={() => {
          setConfirmTrash(false);
          // What other people shared and binned stays theirs (`purging`).
          showSnack(emptiedMessage(purging(() => app.emptyBin?.() ?? 0)), undefined, { tone: 'success' });
        }}
      />
    </div>
  );
}
