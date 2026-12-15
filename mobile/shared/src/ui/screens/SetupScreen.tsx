/**
 * The first run, every app's (`core/services/setup.ts`, shared with the web), short on purpose and
 * parameterised by the app this phone is (`app`):
 *
 * 1. The welcome: the app's brand and what it does, the interface's language, and one decision:
 *    connect to the server (its address, then who you are on it: `SignIn`; when a sibling app on this phone is connected, « Utiliser la configuration
 *    de Carnet » takes its connection and its look in one tap, and the setup skips the look; « L'utiliser,
 *    et choisir l'apparence » takes the connection only), or keep everything on this phone.
 * 2. On a server whose own setup is not done: « Vos applications » (which apps it runs, this one
 *    locked on, the announced ones « Bientôt disponible »; saved at once), then « Votre serveur »
 *    (what the Administration sets, only what the chosen apps use, each row optional and opened on
 *    its own, every field saying where its value comes from).
 * 3. How the apps look on this phone (started from the sibling's colours when there is one), unless
 *    the sibling's look came with its setup.
 *
 * « Commencer » marks the server set up, so the next device goes from its colours to its app.
 * Reopened mid-setup, it resumes after the welcome.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Linking, StyleSheet, View } from 'react-native';
import Animated, { Keyframe, LayoutAnimationConfig } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';

import { APPS, SELF_HOSTING_GUIDE, type AppId } from '@unlease/core/apps';
import { DEFAULT_APPEARANCE, isDefaultAppearance } from '@unlease/design/appearance';
import { GEOMETRY } from '@unlease/design/palette';
import { SHAPES } from '@unlease/design/shapes';
import { LOCALE_NAMES, t } from '@unlease/core/i18n';
import {
  connectFailureField,
  connectFailureMessage,
  nextSetupStep,
  previousSetupStep,
  serverEmpty,
  SETUP_WORDS,
  setupAppChoices,
  setupFieldHelp,
  setupForward,
  setupImportShown,
  setupProgress,
  setupRestored,
  setupServerShown,
  setupStartedEmpty,
  setupSteps,
  setupTaskForward,
  setupTaskLine,
  setupTasks,
  setupTaskSet,
  setupTaskWords,
  setupWelcomeLead,
  siblingAppearanceNote,
  siblingConnectionWords,
  toggleSetupApp,
  type SetupAppChoice,
  type SetupStep,
  type SetupTask,
  type SetupTaskLine,
} from '@unlease/core/services/setup';
import { setupImportLead } from '@unlease/core/services/importFlow';
import type { Holdings } from '@unlease/core/sync/accounts';
import type { AdminStatus } from '@unlease/core/sync/admin';
import { useAdmin, useBackups } from '@shared/app/hooks/useAdmin';
import { useMinute } from '@shared/app/hooks/useMinute';
import { selectAppearance, selectLocale, selectServer, setAppearance, setInterfaceLocale, setOnboarded, setReading, setServer, setServerApps, takeLook, useSettingsStore, type ServerConfig } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';
import { connectedSibling, findSiblings, type Sibling } from '@shared/app/suiteLink';
import { checkServer, fetchAdminStatus, fetchHoldings, reachServer, saveServerSettings, SyncError, type Health } from '@shared/app/sync/transport';
import { rememberServerKey, siblingSession } from '@shared/app/accounts';
import { startSync, stopSync } from '@shared/app/sync/syncManager';

import { AppText, Button, CheckMark, Collage, Dialog, EdgeScrollView, footEdge, FormMessage, Ground, Icon, ListRow, Organic, PanelTappable, placedRow, TextField, useForm, type RowPlace } from '../components';
import { useKeyboardVisible } from '../components/useKeyboardVisible';
import { BACKUP_INFO, BackupSection } from '../features/admin/BackupSection';
import { ClaudeSection, type ClaudeExtra } from '../features/admin/ClaudeSection';
import { ColorsSection, GroundSection, useAppearanceEditors } from '../features/appearance/AppearanceSections';
import { DRIVE_INFO, DriveSection } from '../features/admin/DriveSection';
import type { AdminOverlays, Confirmation } from '../features/admin/overlays';
import type { AppAdminSection } from './AdminScreen';
import { SEERR_INFO, SeerrSection } from '../features/admin/SeerrSection';
import { IMMICH_INFO, ImmichSection } from '../features/admin/ImmichSection';
import { HOLIDAYS_INFO, HolidaysSection } from '../features/admin/HolidaysSection';
import { SetupRestore } from '../features/admin/SetupRestore';
import { SignIn } from '../features/accounts/SignIn';
import { ImportHost, type ImportWizardProps } from '../features/importing/ImportFlow';
import { toneColor } from '../features/admin/StatusRow';
import { InfoBubble, InfoButton, useInfoBubble } from '../features/settings/InfoBubble';
import { Section } from '../features/settings/Section';
import { BrandMark } from '../icons/BrandMark';
import { decelerate, duration } from '../theme/motion';
import { corners } from '../theme/shape';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider';
import type { Theme } from '../theme/theme';

/** Every step in order, a row opened from "Votre serveur" one deeper: to tell going on from going back. */
const ORDER: readonly SetupStep[] = ['server', 'apps', 'checklist', 'import', 'appearance'];
const depth = (step: SetupStep, task: SetupTask | null): number => ORDER.indexOf(step) * 2 + (task ? 1 : 0);

/** A step comes in with a short shift and a fade, from the left going back. */
const stepIn = (from: number) =>
  new Keyframe({ 0: { opacity: 0, transform: [{ translateX: from }] }, 100: { opacity: 1, transform: [{ translateX: 0 }], easing: decelerate } }).duration(duration.medium);
const STEP_ON = stepIn(24);
const STEP_BACK = stepIn(-24);

const NO_APPS: readonly AppId[] = [];

const INFO: Partial<Record<SetupTask, string>> = { backup: BACKUP_INFO, drive: DRIVE_INFO, seerr: SEERR_INFO, immich: IMMICH_INFO, holidays: HOLIDAYS_INFO };

interface Place {
  readonly step: SetupStep;
  /** A row of "Votre serveur" opened. */
  readonly task: SetupTask | null;
  readonly back: boolean;
}

export interface SetupScreenProps {
  /** The app this phone is: its brand on the welcome, locked on among the apps. */
  readonly app: AppId;
  /** The setup is over: the app opens. */
  readonly onDone: () => void;
  /** The app's part of the Claude form (Carnet's cost per link). */
  readonly claudeExtra?: ClaudeExtra;
  /** The app's own Administration sections: those it asks Claude for (`claude`, Pages' questions) follow Claude's key, as on the web. */
  readonly appSections?: readonly AppAdminSection[];
  /** The app's import (`core/services/importFlow`), offered as a step while the app holds nothing. */
  readonly importer?: SetupImporter;
}

/** An app's import, as the first run offers it. */
export interface SetupImporter {
  /** What it reads, named (« Google Keep »), for the step's lead. */
  readonly source: () => string;
  readonly Wizard: React.ComponentType<ImportWizardProps>;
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

export function SetupScreen({ app, onDone, claudeExtra, appSections, importer }: SetupScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const server = useSettingsStore(selectServer);
  const appearance = useSettingsStore(selectAppearance);
  const { editColor, editGradient, editors } = useAppearanceEditors();
  const focused = useIsFocused();
  const now = useMinute();
  const keyboard = useKeyboardVisible();
  const admin = useAdmin(server, focused);
  // Reopened mid-setup (a server, not yet onboarded): back after the welcome, once the server says where.
  const [place, setPlace] = useState<Place>({ step: server ? 'appearance' : 'server', task: null, back: false });
  const resumed = useRef(server !== null);
  // Whether the server held nothing when this phone connected; null until known.
  const [startedEmpty, setStartedEmpty] = useState<boolean | null>(null);
  // Whether the server's own setup is done; null until it has said (its health on connecting, its settings on resuming).
  const [serverDone, setServerDone] = useState<boolean | null>(null);
  // Once this phone sets the server up, its steps stay, whatever is set there.
  const [settingUp, setSettingUp] = useState(false);
  const [siblings, setSiblings] = useState<readonly Sibling[]>([]);
  // The look came with a sibling's setup (« Utiliser la configuration de Carnet »): the setup does not ask it.
  const [lookTaken, setLookTaken] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const serverSetup = settingUp || setupServerShown(server !== null, serverDone);
  // Whether the app's import is offered, decided once its records are counted (none yet: offered), kept for the whole setup.
  const [importOffer, setImportOffer] = useState<{ readonly url: string | null; readonly shown: boolean } | null>(null);
  const ownHoldings = useHoldings(server);
  const offered = setupImportShown(app, importer !== undefined, server !== null, ownHoldings);
  const offerKey = server?.url ?? null;
  useEffect(() => {
    if (offered !== null && importOffer?.url !== offerKey) setImportOffer({ url: offerKey, shown: offered });
  }, [offered, offerKey, importOffer]);
  // Not counted yet, while the import step is the one asked for: it waits there rather than flashing the next one.
  const importPending = importer !== undefined && importOffer?.url !== offerKey;
  // A backup brought back during this setup holds the app's data already: nothing to import.
  const importShown = !setupRestored(admin.status) && ((importOffer?.url === offerKey && importOffer.shown) || (importPending && place.step === 'import'));
  // The import's wizard is past its first step: its own foot leads.
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState(false);
  const steps = setupSteps(server !== null, serverSetup, importShown, lookTaken);
  // A step this setup turned out not to have (the import, for an app that holds something): on to the next one there is.
  const step = steps.includes(place.step) ? place.step : place.step === 'server' || !steps.includes('appearance') ? 'server' : 'appearance';
  // The look taken with a sibling's setup and no step left (the import not due): the app opens.
  const entering = lookTaken && place.step !== 'server' && !steps.includes(place.step) && !steps.includes('appearance');
  const task = step === place.step ? place.task : null;
  const enabled = admin.settings?.apps.enabled ?? NO_APPS;
  const backups = useBackups(server, admin.settings?.backup.configured === true, admin.backupsVersion, focused && task === 'restore');

  // The suite's other apps on this phone: a connection to offer, colours to start from.
  useEffect(() => {
    let live = true;
    findSiblings(app).then(found => live && setSiblings(found));
    return () => {
      live = false;
    };
  }, [app]);

  // Not while the welcome still asks who you are (signed in, the server is kept before it says whether it is
  // set up), nor before the server has said it is not: a setup reopened on a server set up never takes its steps.
  useEffect(() => {
    if (serverDone === false && !settingUp && place.step !== 'server') setSettingUp(true);
  }, [serverDone, settingUp, place.step]);

  // Resumed: the server's first status says whether it started empty, its settings whether its setup is done.
  useEffect(() => {
    if (startedEmpty === null && admin.status) setStartedEmpty(setupStartedEmpty(admin.status));
  }, [startedEmpty, admin.status]);
  useEffect(() => {
    if (serverDone === null && admin.settings) setServerDone(admin.settings.setup.done);
  }, [serverDone, admin.settings]);

  const { reload } = admin;
  const go = useCallback(
    (next: SetupStep, opened: SetupTask | null = null) => {
      resumed.current = false;
      // Back on the welcome, the choice is open again.
      if (next === 'server') setLookTaken(false);
      setPlace(current => ({ step: next, task: opened, back: depth(next, opened) < depth(current.step, current.task) }));
      // What a row changed shows on the list (and the list's rows on what they open).
      if (next !== 'server') reload();
    },
    [reload],
  );

  // Resumed on a server still to set up: its apps come first.
  useEffect(() => {
    if (resumed.current && serverDone === false && place.step === 'appearance') go('apps');
  }, [serverDone, place.step, go]);

  // This phone's app is on: the server runs it from the start.
  const ownSaved = useRef(false);
  useEffect(() => {
    if (step !== 'apps' || !server || !admin.settings || ownSaved.current || enabled.includes(app)) return;
    ownSaved.current = true;
    saveServerSettings(server, { apps: [...enabled, app] }).then(admin.setSettings, () => undefined);
  }, [step, server, admin.settings, admin.setSettings, enabled, app]);

  // The appearance starts from a sibling's, once, when this phone's is still the original.
  const sibling = siblings.find(each => each.appearance !== null && !isDefaultAppearance(each.appearance));
  const [fromSibling, setFromSibling] = useState<AppId | null>(null);
  const tookSibling = useRef(false);
  useEffect(() => {
    if (step !== 'appearance' || tookSibling.current || !sibling?.appearance) return;
    tookSibling.current = true;
    if (!isDefaultAppearance(useSettingsStore.getState().appearance)) return;
    takeLook(sibling.theme, sibling.appearance);
    setFromSibling(sibling.app);
  }, [step, sibling]);

  const index = steps.indexOf(step);
  const last = index === steps.length - 1;
  const previous = previousSetupStep(steps, step);
  // A restore running holds the setup on its list or its own view; another row opened meanwhile still goes back to the list.
  const held = admin.status?.restore.running === true && step === 'checklist' && (task === null || task === 'restore');
  useFocusEffect(
    useCallback(() => {
      if (step === 'server') return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        // The import's wizard goes back a step itself.
        if (step === 'import' && importing) return false;
        if (held) return true;
        if (task) go('checklist');
        else go(previous);
        return true;
      });
      return () => subscription.remove();
    }, [step, task, previous, held, go, importing]),
  );

  const [finishing, setFinishing] = useState(false);
  const finish = async () => {
    // Set up once for every device: the next one goes from its colours to its app.
    if (server && settingUp) {
      setFinishing(true);
      try {
        admin.setSettings(await saveServerSettings(server, { setupDone: true }));
      } catch {
        showSnack(t('The server did not record the setup: the next device will see it again.'), undefined, { tone: 'warning' });
      } finally {
        setFinishing(false);
      }
    }
    setOnboarded();
    onDone();
  };

  // Once, when nothing is left to ask: the app opens.
  const entered = useRef(false);
  useEffect(() => {
    if (!entering || entered.current) return;
    entered.current = true;
    void finish();
  });

  // The setup's sections list no snapshot and restore nothing: its own row does.
  const overlays: AdminOverlays = { ask: setConfirmation, openSnapshot: () => undefined, restore: () => undefined };

  const unavailable = <ListRow icon="info" title={t('Server settings unavailable')} supporting={admin.unavailable ? t('The server isn’t answering for now.') : t('Reading the server’s settings…')} onPress={admin.reload} />;

  const [savingApp, setSavingApp] = useState<AppId | null>(null);
  const toggleApp = async (id: AppId) => {
    if (!server) return;
    const next = toggleSetupApp(enabled, id, app);
    if (next === enabled) return;
    setSavingApp(id);
    try {
      admin.setSettings(await saveServerSettings(server, { apps: [...next] }));
    } catch (failure) {
      showSnack(failure instanceof Error ? t(failure.message) : t('Setting refused'), undefined, { tone: 'error' });
    } finally {
      setSavingApp(null);
    }
  };

  const body = (): React.ReactNode => {
    // How the apps look here needs no server.
    if (step === 'appearance') {
      return (
        <>
          {fromSibling ? <AppText variant="meta" style={styles.note}>{siblingAppearanceNote(fromSibling)}</AppText> : null}
          <ColorsSection onEdit={editColor} />
          <GroundSection onEditColor={() => editColor('ground')} onEditGradient={editGradient} />
          {/* Back to the suite's own; what the person made stays among their own grounds. */}
          {isDefaultAppearance(appearance) ? null : (
            <Button
              kind="text"
              icon="undo"
              label={t('Back to the original look')}
              onPress={() => {
                setFromSibling(null);
                setAppearance({ ...DEFAULT_APPEARANCE, ownColor: appearance.ownColor, ownGradient: appearance.ownGradient });
              }}
              style={styles.reset}
            />
          )}
        </>
      );
    }
    if (step === 'import') return importPending ? <AppText variant="meta" style={styles.note}>{t('Reading your data…')}</AppText> : null;
    if (!server) return null;
    if (step === 'apps') {
      const shownApps = enabled.includes(app) ? enabled : [...enabled, app];
      return (
        <Section>
          {admin.settings
            ? setupAppChoices(shownApps, app).map(choice => (
                // The last app on stays (`toggleSetupApp`).
                <AppCard key={choice.id} choice={choice} last={choice.checked && shownApps.length === 1} busy={savingApp === choice.id} onPress={() => void toggleApp(choice.id)} />
              ))
            : unavailable}
        </Section>
      );
    }
    switch (task) {
      case null:
        return (
          <Section>
            {admin.settings
              ? setupTasks(startedEmpty === true, enabled).map(each => <TaskRow key={each} line={setupTaskLine(each, admin.settings, admin.status)} onPress={() => go('checklist', each)} />)
              : unavailable}
          </Section>
        );
      case 'backup':
        return <Section>{admin.settings ? <BackupSection setup server={server} admin={admin} backups={backups} overlays={overlays} now={now} /> : unavailable}</Section>;
      case 'restore':
        return <SetupRestore server={server} admin={admin} backups={backups} now={now} onSetBackup={() => go('checklist', 'backup')} />;
      case 'drive':
        return <Section>{admin.settings ? <DriveSection server={server} admin={admin} overlays={overlays} now={now} /> : unavailable}</Section>;
      case 'reading':
        // Claude's key once, for every app; then what this app asks of it (Pages' questions).
        return (
          <>
            <Section>
              <ClaudeSection server={server} ask={overlays.ask} extra={claudeExtra} />
            </Section>
            {(appSections ?? [])
              .filter(each => each.claude)
              .map(each => (
                <Section key={each.id} title={each.title()} info={each.info}>
                  {admin.settings ? each.render({ server, admin, overlays, unavailable }) : unavailable}
                </Section>
              ))}
          </>
        );
      case 'seerr':
        return <Section>{admin.settings ? <SeerrSection server={server} admin={admin} overlays={overlays} /> : unavailable}</Section>;
      case 'immich':
        return <Section>{admin.settings ? <ImmichSection server={server} admin={admin} overlays={overlays} /> : unavailable}</Section>;
      case 'holidays':
        return <Section>{admin.settings ? <HolidaysSection server={server} admin={admin} /> : unavailable}</Section>;
    }
  };

  const foot = (): React.ReactNode => {
    if (task) {
      // The Claude form keeps its own copy of the settings; the store hears what it saves.
      const set = task === 'reading' ? useSettingsStore.getState().reading === true : setupTaskSet(task, admin.settings, admin.status);
      return (
        <>
          <Button kind="text" label={t('Back')} disabled={held} onPress={() => go('checklist')} />
          <Button kind={set ? 'filled' : 'tonal'} label={setupTaskForward(set)} disabled={held} onPress={() => go('checklist')} />
        </>
      );
    }
    const set = step === 'appearance' ? !isDefaultAppearance(appearance) : step === 'import' ? imported : true;
    return (
      <>
        <Button kind="text" label={t('Back')} disabled={held} onPress={() => go(previous)} />
        {last ? (
          <Button icon="check" label={setupForward(step, true, true)} busy={finishing} disabled={held} onPress={() => void finish()} />
        ) : (
          <Button kind={set ? 'filled' : 'tonal'} label={setupForward(step, set, false)} onPress={() => go(nextSetupStep(steps, step))} />
        )}
      </>
    );
  };

  const connected = (empty: boolean, health: Health, tookLook: boolean) => {
    setStartedEmpty(empty);
    // An older server knows no setup of its own: it counts as done.
    const done = health.setup !== false;
    setServerDone(done);
    setServerApps(health.apps);
    setLookTaken(tookLook);
    // A server set up already: the import when the app holds nothing there, else straight to the look
    // (or, the look taken with a sibling's setup, into the app: `entering`).
    go(done ? 'import' : 'apps');
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <Ground />
      <LayoutAnimationConfig skipExiting>
        {entering ? null : step === 'server' ? (
          <Welcome app={app} siblings={siblings} onConnected={connected} onLater={() => go('import')} />
        ) : step === 'import' && importer && !importPending ? (
          // The wizard is the step's whole body: the setup's head above its title, the setup's foot under its first and last steps.
          <Animated.View key="import" entering={place.back ? STEP_BACK : STEP_ON} style={styles.fill}>
            <ImportHost value={{ embedded: true, head: <StepHead app={app} steps={steps} step={step} task={null} status={admin.status} importSource={importer.source()} />, foot: foot(), top: insets.top }}>
              <importer.Wizard
                onFlow={setImporting}
                onImported={() => setImported(true)}
              />
            </ImportHost>
          </Animated.View>
        ) : (
          // Scrolls below the status bar, not under it (the ground still lies behind the bar).
          <EdgeScrollView key={`${step}:${task ?? ''}`} style={{ marginTop: insets.top }} contentContainerStyle={[styles.content, { paddingTop: 24 }]} keyboardShouldPersistTaps="handled">
            <Animated.View entering={place.back ? STEP_BACK : STEP_ON} style={styles.step}>
              <StepHead app={app} steps={steps} step={step} task={task} status={admin.status} />
              {body()}
            </Animated.View>
          </EdgeScrollView>
        )}
      </LayoutAnimationConfig>

      {step !== 'server' && !(step === 'import' && importer && !importPending) && !keyboard ? <View style={[styles.foot, { paddingBottom: insets.bottom + 12 }]}>{foot()}</View> : null}

      <Dialog
        visible={confirmation !== null}
        title={confirmation?.title ?? ''}
        message={confirmation?.message}
        confirmLabel={confirmation?.confirmLabel ?? ''}
        danger={confirmation?.danger}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          const run = confirmation?.run;
          setConfirmation(null);
          run?.();
        }}
      />

      {editors}
    </KeyboardAvoidingView>
  );
}

/**
 * One app of the suite on « Vos applications », as on the web: its mark, its name over the Google app
 * it replaces (« Cette application » for this phone's own, ticked for good; « Bientôt disponible »
 * for an announced one, which takes no tick), what it does, and its box at the end (ink when open,
 * the second ink ticked, never matcha). The last app on stays, and says why.
 */
function AppCard({ choice, last, busy, onPress, place }: { choice: SetupAppChoice; last: boolean; busy: boolean; onPress: () => void; place?: RowPlace | null }) {
  const styles = useThemedStyles(makeStyles);
  const fixed = choice.soon || choice.locked || last;
  return (
    <PanelTappable
      place={place}
      onPress={fixed || busy ? undefined : onPress}
      disabled={fixed || busy}
      // This phone's app and the last one on read as chosen, not faded; an announced one fades once (`soon`).
      ownDisabled={fixed}
      accessibilityRole="checkbox"
      accessibilityLabel={choice.name}
      accessibilityState={{ checked: choice.checked, disabled: fixed, busy }}
      style={[styles.app, choice.soon ? styles.soon : null]}
    >
      <BrandMark app={choice.id} size={44} />
      <View style={styles.appText}>
        <View style={styles.appHead}>
          <AppText variant="title">{choice.name}</AppText>
          <AppText variant="meta">{choice.soon ? t('Coming soon') : choice.locked ? t('This app') : choice.replaces}</AppText>
        </View>
        <AppText variant="body">{choice.description}</AppText>
        {last && !choice.locked ? <AppText variant="meta">{t('The server always runs at least one app.')}</AppText> : null}
      </View>
      {choice.soon ? null : (
        <View style={styles.appBox}>
          <CheckMark checked={choice.checked} />
        </View>
      )}
    </PanelTappable>
  );
}

/** A row of "Votre serveur": its state's dot, what it is, what it holds now (or would do), the way in. */
function TaskRow({ line, onPress, place }: { line: SetupTaskLine; onPress: () => void; place?: RowPlace | null }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  return (
    <PanelTappable place={place} onPress={onPress} accessibilityLabel={line.title} accessibilityValue={{ text: line.meta }} style={styles.task}>
      <View style={[styles.taskDot, { backgroundColor: toneColor(theme, line.tone) }]} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{line.title}</AppText>
        <AppText variant="meta">{line.meta}</AppText>
      </View>
      <Icon name="chevronRight" size={20} color={theme.color.inkMuted} />
    </PanelTappable>
  );
}

// Their sheet tells its first and last where they lie.
placedRow(AppCard);
placedRow(TaskRow);

/**
 * Where the setup stands (the app's mark and name over « Mise en route · Étape n sur m », as on the
 * web, then the steps), the title of the step or of the row opened (with its "how it works" when it
 * has one), and what it is for.
 */
function StepHead({ app, steps, step, task, status, importSource }: { app: AppId; steps: readonly SetupStep[]; step: SetupStep; task: SetupTask | null; status: AdminStatus | null; importSource?: string }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const bubble = useInfoBubble();
  const words = task ? setupTaskWords(task, status) : step === 'import' && importSource ? { ...SETUP_WORDS.import, lead: setupImportLead(importSource) } : SETUP_WORDS[step];
  const info = task ? INFO[task] : undefined;
  const index = steps.indexOf(step);
  return (
    <View style={styles.head}>
      <View style={styles.progress} accessible accessibilityLabel={t('{progress}: {step}', { progress: `${APPS[app].name} · ${t('Getting started · {progress}', { progress: setupProgress(steps, step) })}`, step: SETUP_WORDS[step].short })}>
        <View style={styles.headBrand}>
          <BrandMark app={app} size={28} />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{APPS[app].name}</AppText>
            <AppText variant="meta" color={theme.color.inkMuted}>
              {t('Getting started · {progress}', { progress: setupProgress(steps, step) })}
            </AppText>
          </View>
        </View>
        <View style={styles.marks}>
          {steps.map((each, at) => (
            <View key={each} style={styles.mark}>
              <View style={[styles.dot, { backgroundColor: at <= index ? theme.color.focus : theme.color.edge }]} />
              <AppText variant="labelSmall" color={each === step ? theme.color.ink : theme.color.inkMuted}>
                {SETUP_WORDS[each].short}
              </AppText>
            </View>
          ))}
        </View>
      </View>
      <View>
        <View style={styles.titleRow}>
          <AppText variant="title" accessibilityRole="header" style={styles.flex}>
            {words.title}
          </AppText>
          {info ? <InfoButton open={bubble.open} label={bubble.open ? t('Hide the explanation') : t('How it works')} onPress={bubble.toggle} /> : null}
        </View>
        {info && bubble.open ? <InfoBubble text={t(info)} /> : null}
      </View>
      <AppText variant="body" color={theme.color.inkMuted}>
        {words.lead}
      </AppText>
    </View>
  );
}

/**
 * The welcome: the app's brand and what it does, the interface's language, and the one decision:
 * connect to the server (its address first, then who you are on it: `SignIn`, the faces and a
 * password, or its first account; a server from before accounts asks its token, as before; or, when
 * a sibling app on this phone is connected, its setup in one tap: a session of this app's own for
 * the same person, and its look, or its connection only, the look chosen next), or keep everything
 * on this phone. Connected, it reads whether the server holds anything before this device sends a
 * thing. Keeping everything here leaves no server behind.
 */
function Welcome({ app, siblings, onConnected, onLater }: { app: AppId; siblings: readonly Sibling[]; onConnected: (startedEmpty: boolean, health: Health, tookLook: boolean) => void; onLater: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const server = useSettingsStore(selectServer);
  const locale = useSettingsStore(selectLocale);
  const other = locale === 'fr' ? 'en' : 'fr';
  const [url, setUrl] = useState(server?.url ?? '');
  // A server from before accounts: its token is typed, as it always was.
  const [token, setToken] = useState(server && !server.account ? server.token : '');
  const [legacy, setLegacy] = useState(false);
  // The address answered: who you are comes next.
  const [reached, setReached] = useState<{ readonly url: string; readonly health: Health } | null>(null);
  // Which of the sibling's buttons is at work: its whole setup, or its connection only.
  const [siblingBusy, setSiblingBusy] = useState<'setup' | 'connection' | null>(null);
  const sibling = connectedSibling(siblings);

  const address = (): string => {
    const typed = url.trim().replace(/\/+$/, '');
    return /^https?:\/\//.test(typed) ? typed : `https://${typed}`;
  };

  // A failure says what went wrong under the field it points at (`fail`), and keeps what was typed.
  const form = useForm(
    {
      address: url.trim() ? null : t('Enter your server’s address.'),
      token: !legacy || token.trim() ? null : t('Enter your server’s token.'),
    },
    // The address alone: its « OK » goes on; with the token, the keyboard goes from one to the other.
    { order: legacy ? ['address', 'token'] : ['address'], sendOnDone: () => next() },
  );

  /** Connected (the session kept, or the token checked): what the server holds, then on. */
  async function connected(config: ServerConfig, health: Health, fromSibling: Sibling | null = null, withLook = false): Promise<void> {
    const status = await fetchAdminStatus(config);
    setReading(health.analysis);
    if (fromSibling && withLook) takeLook(fromSibling.theme, fromSibling.appearance);
    startSync();
    onConnected(serverEmpty(status), health, fromSibling !== null && withLook);
  }

  /** `fromSibling`: its connection, and with `withLook` its look too (theme, colours, ground). */
  async function connect(config: ServerConfig, fromSibling: Sibling | null = null, withLook = false): Promise<boolean> {
    try {
      const health = await checkServer(config);
      setServer(config);
      await connected(config, health, fromSibling, withLook);
      return true;
    } catch (failure) {
      const message = failure instanceof Error ? t(failure.message) : t('Server unreachable');
      // The sibling's address lands in the fields (its token too, from a server before accounts), for the failure to point at.
      const tokenShown = legacy || (fromSibling !== null && !config.account);
      if (fromSibling) {
        setUrl(config.url);
        if (tokenShown) {
          setLegacy(true);
          setToken(config.token);
        }
      }
      const field = failure instanceof SyncError ? connectFailureField(failure.kind, failure.status) : 'address';
      form.fail(field === 'token' && !tokenShown ? null : field, failure instanceof SyncError ? connectFailureMessage(failure.kind, message) : message);
      return false;
    }
  }

  /** « Continuer »: the address reached, then who you are; on a server from before accounts, its token checked. */
  async function next(): Promise<boolean> {
    if (legacy) return connect({ url: address(), token: token.trim() });
    try {
      const health = await reachServer(address());
      // A server from before accounts takes its token; one with accounts asks who you are.
      if (!health.accounts) {
        setLegacy(true);
        // The token field starts clean, its help showing.
        form.reset();
      } else {
        // A token this app held for this server before it had accounts is its key: offered if the first account is still to be made.
        if (server && !server.account && server.token && server.url === address()) rememberServerKey(server.url, server.token);
        setReached({ url: address(), health });
      }
      return true;
    } catch (failure) {
      const message = failure instanceof Error ? t(failure.message) : t('Server unreachable');
      form.fail('address', failure instanceof SyncError ? connectFailureMessage(failure.kind, message) : message);
      return false;
    }
  }

  const later = () => {
    // Back here once connected: staying on the phone lets the server go.
    if (server) {
      stopSync();
      setServer(null);
      startSync();
    }
    onLater();
  };

  const words = sibling ? siblingConnectionWords(sibling.app, sibling.server.url) : null;
  const takeSibling = (withLook: boolean) => {
    if (!sibling) return;
    setSiblingBusy(withLook ? 'setup' : 'connection');
    // A session of this app's own for the same person; only a server from before accounts gives the sibling's token, as before.
    void siblingSession(sibling.server)
      .then(
        own => connect(own, sibling, withLook),
        (failure: unknown) => {
          // No session of its own (the network, the sibling's session ended): nothing is taken, and its address waits in the field for the person to sign in themselves.
          setUrl(sibling.server.url);
          const message = failure instanceof Error ? t(failure.message) : t('Server unreachable');
          const field = failure instanceof SyncError ? connectFailureField(failure.kind, failure.status) : 'address';
          form.fail(field === 'token' ? null : field, failure instanceof SyncError ? connectFailureMessage(failure.kind, message) : message);
          return false;
        },
      )
      .finally(() => setSiblingBusy(null));
  };

  return (
    <EdgeScrollView style={{ marginTop: insets.top }} contentContainerStyle={[styles.welcome, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
      {/* The interface's language, named in itself. */}
      <View style={styles.language}>
        <Button kind="text" icon="globe" label={LOCALE_NAMES[other]} onPress={() => setInterfaceLocale(other)} />
      </View>
      <View style={styles.brand}>
        <BrandMark app={app} size={72} />
        <AppText variant="display">{APPS[app].name}</AppText>
        <AppText variant="body" style={styles.tagline}>
          {setupWelcomeLead(app)}
        </AppText>
      </View>
      {reached ? (
        <SignIn
          url={reached.url}
          onDone={() => {
            const config = useSettingsStore.getState().server;
            if (config) void connected(config, reached.health).catch(() => undefined);
          }}
          foot={<Button kind="text" small icon="server" label={t('Another server')} onPress={() => setReached(null)} style={styles.centered} />}
        />
      ) : (
        <>
          <Collage scene="welcome" width={264} />
          {sibling && words ? (
            <Organic outline="card" style={[styles.sibling, { backgroundColor: theme.color.paperHigh }]}>
              <AppText variant="body">{words.note}</AppText>
              {/* Its whole setup first: connected and looking the same, the app opens (by way of the import when it is due). */}
              <Button
                label={words.action}
                icon="link"
                busy={siblingBusy === 'setup'}
                disabled={form.busy || siblingBusy === 'connection'}
                onPress={() => takeSibling(true)}
                style={styles.submit}
              />
              {/* Its connection only: the setup asks the look next, started from the sibling's. */}
              <Button
                kind="text"
                label={words.lookAction}
                icon="palette"
                busy={siblingBusy === 'connection'}
                disabled={form.busy || siblingBusy === 'setup'}
                onPress={() => takeSibling(false)}
                style={styles.centered}
              />
            </Organic>
          ) : null}
          <View style={styles.form}>
            <TextField
              label={t('Server address')}
              kind="serverAddress"
              value={url}
              onChangeText={value => {
                setUrl(value);
                setLegacy(false);
              }}
              field={form.field('address')}
              help={setupFieldHelp('address')}
            />
            {legacy ? (
              <TextField
                label={t('Token')}
                kind="serverToken"
                value={token}
                onChangeText={setToken}
                field={form.field('token')}
                help={setupFieldHelp('token')}
                revealLabels={{ show: t('Show the token'), hide: t('Hide the token') }}
              />
            ) : null}
            <FormMessage message={form.message} />
            <Button
              kind={sibling ? 'tonal' : 'filled'}
              label={legacy ? t('Connect') : t('Continue')}
              icon="server"
              busy={form.busy}
              disabled={siblingBusy !== null}
              onPress={() => void form.submit(next)}
              style={styles.submit}
            />
            <View style={styles.local}>
              <Button kind="text" label={t('Keep everything on this phone')} onPress={later} style={styles.centered} />
              <AppText variant="meta" style={styles.center}>
                {t('You can connect a server later, in the Administration.')}
              </AppText>
            </View>
          </View>
          <View style={styles.guide}>
            <AppText variant="meta">{t('No server yet?')}</AppText>
            <Button kind="text" small label={t('The installation guide')} onPress={() => void Linking.openURL(SELF_HOSTING_GUIDE)} />
          </View>
        </>
      )}
    </EdgeScrollView>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    welcome: { paddingHorizontal: 24, paddingTop: 8, gap: 24, alignItems: 'center' },
    language: { alignSelf: 'flex-end', marginRight: -12 },
    brand: { alignItems: 'center', gap: 8 },
    tagline: { textAlign: 'center', color: theme.color.inkMuted, maxWidth: 320 },
    form: { alignSelf: 'stretch', gap: 16 },
    submit: { alignSelf: 'stretch' },
    local: { alignItems: 'center', gap: 2 },
    center: { textAlign: 'center' },
    // A button sits at its line's start: this one stands centred, as the lines around it.
    centered: { alignSelf: 'center' },
    guide: { alignItems: 'center' },
    content: { padding: 12, paddingBottom: 32 },
    step: { gap: 20 },
    // In line with what the panels hold (16 in from their edge).
    head: { paddingHorizontal: 16, gap: 12 },
    progress: { gap: 12 },
    // The app's mark and name, the progress under the name (the web's on a phone-sized window).
    headBrand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    marks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 },
    mark: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    dot: { width: 6, height: 6, ...corners(SHAPES.dot) },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44 },
    flex: { flex: 1 },
    // A list row's shape (inset 6, its press cut like a tab), its dot on the title's 23 dp line.
    task: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 6, paddingHorizontal: 10, paddingVertical: 10, marginVertical: GEOMETRY.rowGap / 2, ...corners(SHAPES.tab) },
    taskDot: { width: 10, height: 10, alignSelf: 'flex-start', marginTop: 6.5, ...corners(SHAPES.dot) },
    // Under a footer's edge, as a form's foot (`FormFoot`).
    foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 12, ...footEdge(theme) },
    reset: { alignSelf: 'center' },
    fill: { flex: 1 },
    note: { paddingHorizontal: 16 },
    sibling: { alignSelf: 'stretch', gap: 12, padding: 16 },
    // A card of « Vos applications »: a list row's inset and press cut, the app's mark leading, its box at the end.
    app: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, marginHorizontal: 6, paddingHorizontal: 10, paddingVertical: 14, marginVertical: GEOMETRY.rowGap / 2, ...corners(SHAPES.tab) },
    soon: { opacity: 0.72 },
    appText: { flex: 1, gap: 4 },
    appHead: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 10, rowGap: 2 },
    appBox: { marginTop: 2 },
  });
