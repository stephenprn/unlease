/**
 * The suite's first run (the phone's SetupScreen, `core/services/setup`), one thing per step:
 *
 * 1. the welcome: the suite's brand, the language, and connecting to the server (its address filled
 *    in when the server serves this page, its token), or keeping everything in this browser;
 * 2. on a server whose own setup is not done: « Vos applications » (which apps it runs, saved at
 *    once), then « Votre serveur » (what the Administration sets, only what those apps use, each row
 *    optional and opened on its own: the backup to bring back first when the server held nothing,
 *    Claude once for every app, S3, Seafile, Seerr);
 * 3. how the apps look in this browser (kept with « Garder l’apparence d’origine »).
 *
 * « Commencer » marks the server set up, so the next device goes from its colours straight to its
 * app. Reopened halfway, it resumes after the welcome.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';

import { APPS, SELF_HOSTING_GUIDE, type AppId } from '@unlease/core/apps';
import { DEFAULT_APPEARANCE, isDefaultAppearance } from '@unlease/design/appearance';
import { LOCALE_NAMES, t } from '@unlease/core/i18n';
import { formatMoment, restoreSummary, thawingLine, snapshotMeta } from '@unlease/core/services/admin';
import {
  connectFailureField,
  connectFailureMessage,
  connectionProblem,
  nextSetupStep,
  previousSetupStep,
  SETUP_RESTORE_WORDS,
  SETUP_WORDS,
  setupAppChoices,
  setupFieldHelp,
  setupForward,
  setupImportShown,
  setupNoBackupsMeta,
  setupProgress,
  setupRestored,
  setupServerShown,
  setupStartedEmpty,
  setupTaskForward,
  setupTaskLine,
  setupTasks,
  setupTaskSet,
  setupTaskWords,
  setupSteps,
  setupWelcomeLead,
  toggleSetupApp,
  type SetupAppChoice,
  type SetupStep,
  type SetupTask,
} from '@unlease/core/services/setup';
import { setupImportLead } from '@unlease/core/services/importFlow';
import type { Holdings } from '@unlease/core/sync/accounts';
import type { ServerSettings } from '@unlease/core/sync/settings';

import { useMinute } from '../../app/hooks/useMinute';
import { selectServerSettings, setServerHealth, setServerSettings, useServerSettingsStore, type Health } from '../../app/store/serverSettings';
import { normalizeServer, selectAppearance, selectLocale, selectServer, setAppearance, setInterfaceLocale, setOnboarded, setServer, useSettingsStore, type ServerConfig } from '../../app/store/settings';
import { showError } from '../../app/store/ui';
import { startSync, stopSync } from '../../app/sync/loop';
import { checkServer, fetchHoldings, reachServer, restoreFile, restoreSnapshot, saveServerSettings, servedByServer, SyncError } from '../../app/sync/transport';
import { theApp } from '../../modules';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/Button';
import { Collage } from '../components/Collage';
import { StepTrail } from '../components/StepTrail';
import { settleIn } from '../components/EmptyLine';
import { ColorsSection, GroundSection } from '../features/appearance/AppearanceSections';
import { CheckMark } from '../components/Checkbox';
import { Icon } from '../components/Icon';
import { OutlinedBox, OutlineLift, useOutline } from '../components/Outline';
import { FormMessage } from '../components/FormMessage';
import { TextField } from '../components/TextField';
import { useForm } from '../components/useForm';
import { saveApps } from '../features/settings/AppsSection';
import { BACKUP_INFO, BackupSection } from '../features/settings/BackupSection';
import { ClaudeSection } from '../features/settings/ClaudeSection';
import { DRIVE_INFO, DriveSection } from '../features/settings/DriveSection';
import { IMMICH_INFO, ImmichSection } from '../features/settings/ImmichSection';
import { InfoBubble, InfoButton, useInfoBubble } from '../features/settings/InfoBubble';
import { Section, StatusRow, toneColor } from '../features/settings/Section';
import settingsStyles from '../features/settings/settings.module.css';
import { useAdmin, useBackups, type Admin } from '../features/settings/useAdmin';
import { AppMark } from '../navigation/AppBrand';
import { SignIn } from '../features/accounts/SignIn';
import styles from './screens.module.css';

interface Place {
  readonly step: SetupStep;
  /** A row of "Votre serveur" opened. */
  readonly task: SetupTask | null;
}

/** The setup's tasks that belong to one app (Carnet's Seerr, Agenda's holidays): its own web app sets them up. */
const APP_TASKS: readonly SetupTask[] = ['seerr', 'holidays'];

/** The server's own setup is done, as last heard (its settings, else its health); null until known. */
function useServerDone(): boolean | null {
  return useServerSettingsStore(s => s.settings?.setup.done ?? s.health?.setup ?? null);
}

/** What the person signed in holds on the server (`fetchHoldings`): undefined while it is asked, null when the server cannot say. */
function useHoldings(server: Parameters<typeof fetchHoldings>[0] | null): Holdings | null | undefined {
  const [held, setHeld] = useState<{ readonly server: Parameters<typeof fetchHoldings>[0]; readonly holdings: Holdings | null } | null>(null);
  // Not before a temporary password is replaced: the server answers nothing else until then.
  const asked = server !== null && !(server.token !== '' && server.account?.mustChangePassword === true);
  useEffect(() => {
    if (!server || !asked) return;
    let live = true;
    fetchHoldings(server).then(holdings => live && setHeld({ server, holdings }));
    return () => {
      live = false;
    };
  }, [server, asked]);
  return server && asked && held?.server === server ? held.holdings : undefined;
}

/** Whether this browser's session was opened with a password someone else chose, still to replace. */
const mustChooseOn = (server: ServerConfig): boolean => server.token !== '' && server.account?.mustChangePassword === true;

export function SetupScreen() {
  const server = useSettingsStore(selectServer);
  const appearance = useSettingsStore(selectAppearance);
  const settings = useServerSettingsStore(selectServerSettings);
  const serverDone = useServerDone();
  const admin = useAdmin(server);
  const app = theApp();
  // A temporary password still to replace (the page loaded again mid-way): the welcome asks it first.
  const [place, setPlace] = useState<Place>({ step: server && !mustChooseOn(server) ? 'apps' : 'server', task: null });
  const [finishing, setFinishing] = useState(false);
  // Whether the server held nothing when this browser came, as first heard: kept for the whole setup, so its restore stays while it runs.
  const [startedEmpty, setStartedEmpty] = useState<{ readonly url: string; readonly empty: boolean } | null>(null);
  const status = admin.status;
  if (server && status && startedEmpty?.url !== server.url) setStartedEmpty({ url: server.url, empty: setupStartedEmpty(status) });
  const empty = server && startedEmpty?.url === server.url ? startedEmpty.empty : null;
  // Whether the app's import is offered, decided once its records are counted (none yet: offered), kept for the whole setup.
  const importer = app.importer;
  const [importOffer, setImportOffer] = useState<{ readonly url: string | null; readonly shown: boolean } | null>(null);
  const ownHoldings = useHoldings(server);
  const offered = setupImportShown(app.id, importer !== undefined, server !== null, ownHoldings);
  const offerKey = server?.url ?? null;
  if (offered !== null && importOffer?.url !== offerKey) setImportOffer({ url: offerKey, shown: offered });
  // Not counted yet, while the import step is the one asked for: it waits there rather than flashing the next one.
  const importPending = importer !== undefined && importOffer?.url !== offerKey;
  // A backup brought back during this setup holds the app's data already: nothing to import.
  const importShown = !setupRestored(status) && ((importOffer?.url === offerKey && importOffer.shown) || (importPending && place.step === 'import'));
  // The import's wizard is past its first step: its own foot leads, the setup's waits.
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState(false);

  // The server's steps while its setup is not done (or not known yet); a device joining one set up skips them.
  const steps = setupSteps(server !== null, setupServerShown(server !== null, serverDone), importShown);
  // A step the server turned out to have done already: on to the next one there is.
  const step = steps.includes(place.step) ? place.step : place.step === 'server' ? 'server' : 'appearance';
  const task = step === place.step ? place.task : null;
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const go = (next: SetupStep, opened: SetupTask | null = null): void => {
    setPlace({ step: next, task: opened });
    window.scrollTo?.({ top: 0 });
    // The new step's title is where a screen reader and the keyboard carry on.
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  };

  if (step === 'server') {
    return <Welcome initial={server} onNext={done => go(done === false ? 'apps' : 'import')} />;
  }

  const index = steps.indexOf(step);
  const last = index === steps.length - 1;
  const words = task ? setupTaskWords(task, status) : step === 'import' && importer ? { ...SETUP_WORDS.import, lead: setupImportLead(importer.source()) } : SETUP_WORDS[step];
  const restoring = status?.restore.running === true;
  // What the server sets waits for its settings; the appearance does not.
  const ready = server !== null && settings !== null;
  const enabled = settings?.apps.enabled ?? [app.id];
  // This app's own forms: another app's task (Carnet's Seerr, set up from Pages) waits for that app's setup.
  const forms = app.adminSections ?? [];
  // A row opened is the page's one sheet: its "how it works" stands by the page's title.
  const info = task === 'backup' ? BACKUP_INFO : task === 'drive' ? DRIVE_INFO : task === 'immich' ? IMMICH_INFO : task ? forms.find(form => form.task === task)?.info : undefined;

  /** « Commencer »: the server is set up for every device that comes next, then the app opens. */
  const finish = async (): Promise<void> => {
    if (server && steps.includes('apps')) {
      setFinishing(true);
      try {
        setServerSettings(await saveServerSettings(server, { setupDone: true }));
      } catch (failure) {
        // Not kept on the server: the next device will see these steps again, nothing else is lost.
        showError(failure instanceof Error ? t(failure.message) : t('Setting refused'));
      } finally {
        setFinishing(false);
      }
    }
    setOnboarded();
  };

  const body = (): ReactNode => {
    if (step === 'appearance') {
      return (
        <>
          <ColorsSection />
          <GroundSection />
          {isDefaultAppearance(appearance) ? null : (
            <Button kind="text" icon="undo" className={styles.setupReset} onClick={() => setAppearance({ ...DEFAULT_APPEARANCE, ownColor: appearance.ownColor, ownGradient: appearance.ownGradient })}>
              {t('Back to the original look')}
            </Button>
          )}
        </>
      );
    }
    if (step === 'import' && importer) {
      if (importPending) return <p className="t-meta">{t('Reading your data…')}</p>;
      const { Wizard } = importer;
      return <Wizard embedded onFlow={setImporting} onImported={() => setImported(true)} />;
    }
    if (!ready) return <p className="t-meta">{t('Reading the server’s settings…')}</p>;
    if (step === 'apps') return <AppsStep server={server} settings={settings} />;
    switch (task) {
      case null:
        return (
          <OutlinedBox kind="panel" lift="card" className={settingsStyles.card}>
            <ul className={styles.setupTasks} aria-label={SETUP_WORDS.checklist.title}>
              {setupTasks(empty === true, enabled)
                .filter(each => !APP_TASKS.includes(each) || forms.some(form => form.task === each))
                .map(each => {
                const line = setupTaskLine(each, settings, status);
                return (
                  <li key={each}>
                    <button type="button" className={settingsStyles.row} onClick={() => go('checklist', each)}>
                      <span className={`${settingsStyles.dot} ${styles.setupTaskDot}`} style={{ '--dot': toneColor(line.tone) } as CSSProperties} aria-hidden="true" />
                      <span className={settingsStyles.rowText}>
                        <span className="t-body-strong">{line.title}</span>
                        <span className="t-meta">{line.meta}</span>
                      </span>
                      <Icon name="chevronRight" size={20} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </OutlinedBox>
        );
      case 'backup':
        return (
          <Section labelledBy={headingId}>
            <BackupSection key={server.url} server={server} backup={settings.backup} admin={admin} setup />
          </Section>
        );
      case 'restore':
        return (
          <Section labelledBy={headingId}>
            <RestoreStep server={server} settings={settings} admin={admin} onSetBackup={() => go('checklist', 'backup')} />
          </Section>
        );
      case 'drive':
        return (
          <Section labelledBy={headingId}>
            <DriveSection key={server.url} server={server} drive={settings.drive} admin={admin} />
          </Section>
        );
      case 'immich':
        return (
          <Section labelledBy={headingId}>
            <ImmichSection key={server.url} server={server} immich={settings.immich} />
          </Section>
        );
      case 'reading':
        // Claude's key once, for every app; then what an app asks of it (Pages' questions).
        return (
          <>
            <Section labelledBy={headingId}>
              <ClaudeSection key={server.url} server={server} onConnect={() => go('server')} />
            </Section>
            {forms
              .filter(form => form.claude)
              .map(({ id, title, info, Body }) => (
                <Section key={id} title={title()} info={info}>
                  <Body key={server.url} server={server} settings={settings} />
                </Section>
              ))}
          </>
        );
      default: {
        // An app's own task (Carnet's Seerr): its Administration section.
        const form = forms.find(each => each.task === task);
        if (!form) return null;
        const { Body } = form;
        return (
          <Section labelledBy={headingId}>
            <Body key={server.url} server={server} settings={settings} />
          </Section>
        );
      }
    }
  };

  const nav = (): ReactNode => {
    if (task) {
      // A row opened: both ways lead back to the list; a restore running holds the setup still.
      const held = task === 'restore' && restoring;
      const set = setupTaskSet(task, settings, status);
      return (
        <>
          <Button kind="text" icon="back" onClick={() => go('checklist')} disabled={held}>
            {t('Back')}
          </Button>
          <Button kind={set ? 'filled' : 'tonal'} onClick={() => go('checklist')} disabled={held}>
            {setupTaskForward(set)}
          </Button>
        </>
      );
    }
    // The import's own foot leads while it runs; the setup's comes back once it is done or set aside.
    if (step === 'import' && importing) return null;
    const set = step === 'appearance' ? !isDefaultAppearance(appearance) : step === 'import' ? imported : true;
    return (
      <>
        <Button kind="text" icon="back" onClick={() => go(previousSetupStep(steps, step))} disabled={restoring}>
          {t('Back')}
        </Button>
        {last ? (
          <Button icon="check" onClick={() => void finish()} busy={finishing} disabled={restoring}>
            {setupForward(step, true, true)}
          </Button>
        ) : (
          <Button kind={set ? 'filled' : 'tonal'} onClick={() => go(nextSetupStep(steps, step))}>
            {setupForward(step, set, false)}
          </Button>
        )}
      </>
    );
  };

  return (
    <main className={styles.setupFlow}>
      <header className={styles.setupHead}>
        <div className={styles.setupHeadBrand}>
          <BrandMark app={theApp().id} size={28} />
          <span className="t-body-strong">{APPS[theApp().id].name}</span>
          {/* The trail under it shows which step this is: the count is said, not shown twice. */}
          <span className={`${styles.setupHeadProgress} t-meta`}>
            {t('Getting started')}
            <span className="sr-only">{` · ${setupProgress(steps, step)}`}</span>
          </span>
        </div>
        {/* The way through, a stone per step on one thread: ticked once done, a leaf at the step open, bare ahead. */}
        <StepTrail steps={steps.map(entry => ({ id: entry, name: SETUP_WORDS[entry].short }))} current={index} label={t('Steps')} />
      </header>

      <SetupIntro key={task ?? step} id={headingId} heading={heading} title={words.title} lead={words.lead} info={info} />

      {body()}

      {step === 'import' && importing ? null : (
        <nav className={styles.setupNav} aria-label={t('Getting started')}>
          {nav()}
        </nav>
      )}
    </main>
  );
}

/** The step's or the row's title, with the row's "how it works" beside it when it has one, and what it is for. */
function SetupIntro({ id, heading, title, lead, info }: { id: string; heading: RefObject<HTMLHeadingElement | null>; title: string; lead: string; info: string | undefined }) {
  const bubble = useInfoBubble();
  return (
    <div className={styles.setupIntro}>
      <div className={styles.setupIntroTitle}>
        <h1 ref={heading} id={id} tabIndex={-1} className="t-title">
          {title}
        </h1>
        {info ? <InfoButton open={bubble.open} bubble={bubble.id} onClick={bubble.toggle} /> : null}
      </div>
      {/* `info` may be a French constant (`tx`): read in the interface's language. */}
      {info ? <InfoBubble id={bubble.id} open={bubble.open} text={t(info)} /> : null}
      <p className="t-body">{lead}</p>
    </div>
  );
}

/**
 * « Vos applications »: one card per app of the suite, ready ones ticked as the server runs them,
 * announced ones shown with « Bientôt disponible » and not tickable. Each tick is saved at once; the
 * last app on stays.
 */
function AppsStep({ server, settings }: { server: ServerConfig; settings: ServerSettings }) {
  const [busy, setBusy] = useState<AppId | null>(null);
  const enabled = settings.apps.enabled;
  const own = theApp().id;
  const choices = setupAppChoices(enabled, own);
  const toggle = async (choice: SetupAppChoice): Promise<void> => {
    const next = toggleSetupApp(enabled, choice.id, own);
    if (next === enabled) return;
    setBusy(choice.id);
    try {
      await saveApps(server, next);
    } catch (failure) {
      showError(failure instanceof Error ? t(failure.message) : t('Setting refused'));
    } finally {
      setBusy(null);
    }
  };
  return (
    <ul className={styles.setupApps} aria-label={SETUP_WORDS.apps.title}>
      {choices.map(choice => {
        // The last app on stays, and so does this one.
        const last = (choice.checked && enabled.length === 1) || choice.locked;
        return (
          <li key={choice.id}>
            <button
              type="button"
              role="checkbox"
              aria-checked={choice.checked}
              aria-disabled={choice.soon || last || busy !== null || undefined}
              className={`${styles.setupApp} paper`}
              data-outline="card"
              data-edge
              data-soon={choice.soon || undefined}
              onClick={() => !choice.soon && !last && busy === null && void toggle(choice)}
            >
              <AppMark app={choice.id} size={44} />
              <span className={styles.setupAppText}>
                <span className={styles.setupAppName}>
                  <span className="t-title">{choice.name}</span>
                  <span className="t-meta">{choice.soon ? t('Coming soon') : choice.locked ? t('This app') : choice.replaces}</span>
                </span>
                <span className="t-body">{choice.description}</span>
                {last && !choice.locked ? <span className="t-meta">{t('The server always runs at least one app.')}</span> : null}
              </span>
              {choice.soon ? null : <CheckMark checked={choice.checked} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The welcome: the suite's brand, the interface's language, and the one decision: connect to the
 * server, or keep everything in this browser. Served by the server itself, its address is this
 * page's: it is shown, not asked (« Une autre adresse » opens the field). `onNext` hears whether the
 * server's own setup is done (null: no server).
 */
function Welcome({ initial, onNext }: { initial: ServerConfig | null; onNext: (serverDone: boolean | null) => void }) {
  // The form is a sheet in its own outline, lifted by its wrapper.
  const { ref: formRef, vars: formVars } = useOutline<HTMLDivElement>('dialog');
  const locale = useSettingsStore(selectLocale);
  const other = locale === 'fr' ? 'en' : 'fr';
  const [url, setUrl] = useState(initial?.url ?? '');
  // A server from before accounts: its token is typed, as it always was.
  const [token, setToken] = useState(initial?.token ?? '');
  const [legacy, setLegacy] = useState(false);
  // The address answered: who you are comes next.
  const [reached, setReached] = useState<{ readonly url: string; readonly health: Health } | null>(null);
  // Signed in with a password someone else chose, the page loaded again before it was replaced: replaced here first.
  const choosing = initial !== null && mustChooseOn(initial);
  // This page's own server: its address is known, only who you are is left.
  const [served, setServed] = useState(false);
  const [editAddress, setEditAddress] = useState(false);
  const addressShown = served && !editAddress && url === window.location.origin;
  // A failure says what went wrong under the field it points at (`fail`), and keeps what was typed.
  const form = useForm({
    address: addressShown ? null : connectionProblem('address', url),
    token: legacy ? connectionProblem('token', token) : null,
  });

  useEffect(() => {
    if (initial) return;
    let live = true;
    void servedByServer().then(yes => {
      if (!live || !yes) return;
      setServed(true);
      setUrl(current => current || window.location.origin);
    });
    return () => {
      live = false;
    };
  }, [initial]);

  // As it says: no server (one connected earlier in the setup is left, as from the Administration).
  const later = (): void => {
    if (initial) {
      stopSync();
      setServer(null);
      setServerSettings(null);
      startSync();
    }
    onNext(null);
  };

  const signedIn = (health: Health): void => {
    // Known at once: the apps it runs, whether its setup is done, whether a link saved before the first sync is read.
    setServerHealth(health);
    startSync();
    onNext(health.setup);
  };

  const next = async (): Promise<boolean> => {
    const address = normalizeServer({ url, token: '' }).url;
    try {
      if (legacy) {
        const config = normalizeServer({ url, token });
        const health = await checkServer(config);
        setServer(config);
        signedIn(health);
        return true;
      }
      const health = await reachServer(address);
      // A server from before accounts takes its token; one with accounts asks who you are.
      if (!health.accounts) setLegacy(true);
      else setReached({ url: address, health });
      return true;
    } catch (failure) {
      const message = failure instanceof Error ? t(failure.message) : t('Server unreachable');
      const field = failure instanceof SyncError ? connectFailureField(failure.kind, failure.status) : 'address';
      if (field === 'address') setEditAddress(true);
      form.fail(legacy ? field : 'address', failure instanceof SyncError ? connectFailureMessage(failure.kind, message) : message);
      return false;
    }
  };

  const local = (
    <div className={styles.setupLocal}>
      <Button kind="text" onClick={later} stretch>
        {t('Keep everything in this browser')}
      </Button>
      <p className="t-meta">{t('You can connect a server later, in the Administration.')}</p>
    </div>
  );

  return (
    <main className={styles.setup}>
      <div className={styles.setupLanguage}>
        <Button kind="text" icon="globe" lang={other} onClick={() => setInterfaceLocale(other)}>
          {LOCALE_NAMES[other]}
        </Button>
      </div>
      <div className={styles.setupColumn}>
        <div className={styles.setupBrand}>
          <span className={styles.setupMark}>
            <BrandMark app={theApp().id} size={72} />
          </span>
          <h1 className="t-display">{APPS[theApp().id].name}</h1>
          <p className={`${styles.tagline} t-body`}>{setupWelcomeLead(theApp().id)}</p>
        </div>
        {reached || choosing ? null : (
          <div className={styles.setupArt}>
            <Collage scene="welcome" width={264} />
          </div>
        )}
        <OutlineLift lift="raised" className={styles.setupLift}>
          <div ref={formRef} style={formVars} className={`${styles.setupForm} paper`}>
            {initial && choosing && !reached ? (
              <SignIn url={initial.url} choosing onDone={() => void checkServer(initial).then(signedIn, () => onNext(true))} />
            ) : reached ? (
              <SignIn
                url={reached.url}
                onDone={() => signedIn(reached.health)}
                foot={
                  <div className={styles.setupLocal}>
                    <Button kind="text" small icon="server" onClick={() => setReached(null)}>
                      {t('Another server')}
                    </Button>
                  </div>
                }
              />
            ) : (
              <form className={styles.setupFields} onSubmit={form.onSubmit(next)} noValidate>
                {addressShown ? (
                  <div className={styles.setupServed}>
                    <Icon name="server" size={22} />
                    <span className={settingsStyles.rowText}>
                      <span className="t-body-strong">{url.replace(/^https?:\/\//, '')}</span>
                      <span className="t-meta">{setupFieldHelp('served')}</span>
                    </span>
                    <Button kind="text" small onClick={() => setEditAddress(true)}>
                      {t('Another address')}
                    </Button>
                  </div>
                ) : (
                  <TextField
                    label={t('Server address')}
                    kind="serverAddress"
                    value={url}
                    onChange={value => {
                      setUrl(value);
                      setLegacy(false);
                    }}
                    field={form.field('address')}
                    help={setupFieldHelp('address')}
                    autoFocus
                  />
                )}
                {legacy ? (
                  <TextField
                    label={t('Token')}
                    kind="serverToken"
                    value={token}
                    onChange={setToken}
                    field={form.field('token')}
                    autoFocus
                    help={setupFieldHelp('token')}
                    revealLabels={{ show: t('Show the token'), hide: t('Hide the token') }}
                  />
                ) : null}
                <FormMessage form={form} />
                <Button type="submit" icon="server" busy={form.busy} stretch>
                  {legacy ? t('Connect') : t('Continue')}
                </Button>
                {local}
              </form>
            )}
          </div>
        </OutlineLift>
        <p className={`${styles.setupAfter} t-meta`}>
          {t('No server yet?')}{' '}
          <a href={SELF_HOSTING_GUIDE} target="_blank" rel="noopener noreferrer">
            {t('The installation guide')}
          </a>
        </p>
      </div>
    </main>
  );
}

/** A backup to bring back on a server that holds nothing: one from S3 (the newest first), or an archive kept elsewhere. Without S3, a way to add it. */
function RestoreStep({ server, settings, admin, onSetBackup }: { server: ServerConfig; settings: ServerSettings; admin: Admin; onSetBackup: () => void }) {
  const now = useMinute();
  const backups = useBackups(server, settings.backup.configured, admin.backupsVersion);
  const [chosen, setChosen] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  // What the server refused, said by the buttons rather than on a slip that leaves.
  const [refused, setRefused] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const snapshots = backups.snapshots ?? [];
  const selected = chosen ?? snapshots[0]?.name ?? null;
  const status = admin.status?.restore ?? null;

  const restore = async (start: () => ReturnType<typeof restoreSnapshot>): Promise<void> => {
    setBusy(true);
    setRefused(null);
    try {
      admin.setStatus(await start());
      setSent(true);
    } catch (failure) {
      setRefused(failure instanceof Error ? t(failure.message) : SETUP_RESTORE_WORDS.refused);
    } finally {
      setBusy(false);
    }
  };

  if (sent && status && (status.running || status.report || status.error || status.thawing)) {
    if (status.running) return <StatusRow tone="waiting" title={SETUP_RESTORE_WORDS.running} meta={SETUP_RESTORE_WORDS.runningMeta} />;
    if (status.error) return <StatusRow tone="danger" title={SETUP_RESTORE_WORDS.failed} meta={t(status.error)} />;
    if (status.thawing) {
      // Brought out of Glacier in a few hours: the same choice comes back to run it again.
      const { title, meta } = thawingLine();
      return (
        <>
          <StatusRow tone="waiting" title={title} meta={meta} />
          <div className={`${settingsStyles.buttons} ${styles.setupRestoreS3}`}>
            <Button kind="tonal" icon="restore" onClick={() => setSent(false)}>
              {t('Choose again')}
            </Button>
          </div>
        </>
      );
    }
    return <StatusRow tone="ok" title={SETUP_RESTORE_WORDS.back} meta={status.report ? restoreSummary(status.report) : ''} />;
  }

  return (
    <>
      {!settings.backup.configured ? (
        <>
          <StatusRow tone="off" title={SETUP_RESTORE_WORDS.noStorage} meta={SETUP_RESTORE_WORDS.noStorageMeta} />
          <div className={`${settingsStyles.buttons} ${styles.setupRestoreS3}`}>
            <Button kind="tonal" icon="server" onClick={onSetBackup}>
              {SETUP_RESTORE_WORDS.addStorage}
            </Button>
          </div>
        </>
      ) : backups.error ? (
        <StatusRow tone="danger" title={SETUP_RESTORE_WORDS.unreadable} meta={t(backups.error)} />
      ) : backups.snapshots === null ? (
        <StatusRow tone="waiting" title={SETUP_RESTORE_WORDS.reading} />
      ) : snapshots.length === 0 ? (
        <div className={settleIn}>
          <StatusRow tone="off" title={SETUP_RESTORE_WORDS.none} meta={setupNoBackupsMeta(settings.backup.bucket, settings.backup.prefix)} />
        </div>
      ) : (
        <div className={settingsStyles.block}>
          <div role="radiogroup" aria-label={t('Backup to restore')} className={settingsStyles.choices}>
            {snapshots.slice(0, 8).map(snapshot => (
              <button key={snapshot.name} type="button" role="radio" aria-checked={selected === snapshot.name} className={settingsStyles.choice} onClick={() => setChosen(snapshot.name)}>
                <span className={settingsStyles.choiceMark} aria-hidden="true">
                  {selected === snapshot.name ? <Icon name="check" size={20} /> : null}
                </span>
                <span className={settingsStyles.rowText}>
                  <span className="t-body tabular">{formatMoment(snapshot.at, now)}</span>
                  <span className="t-meta tabular">{snapshotMeta(snapshot)}</span>
                </span>
              </button>
            ))}
          </div>
          <div className={settingsStyles.buttons}>
            <Button icon="restore" busy={busy} disabled={!selected} onClick={() => selected && void restore(() => restoreSnapshot(server, selected, 'merge'))}>
              {SETUP_RESTORE_WORDS.restore}
            </Button>
          </div>
        </div>
      )}
      <button type="button" className={settingsStyles.row} disabled={busy} onClick={() => picker.current?.click()}>
        <Icon name="restore" size={24} />
        <span className={settingsStyles.rowText}>
          <span className="t-body">{SETUP_RESTORE_WORDS.file}</span>
          <span className="t-meta">{SETUP_RESTORE_WORDS.fileMeta}</span>
        </span>
      </button>
      <FormMessage form={{ message: refused, problems: 0 }} className={styles.setupRestoreMessage} />
      <input
        ref={picker}
        type="file"
        accept=".gz,.tgz,application/gzip"
        hidden
        aria-label={t('Archive to restore')}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void restore(() => restoreFile(server, file, 'merge'));
        }}
      />
    </>
  );
}
