/**
 * Agenda's sections kept on the server. Each person's own, set from Réglages (`personal`): « Votre
 * semaine » (also a row of the setup's « Votre serveur »), « Publication » and « Partager mon agenda »
 * (the people of the server who see one's calendar). The server's, in the Administration: the
 * questions to Claude. « Votre semaine »: the days worked (Agenda's week may leave the others out, Clock's « Jours travaillés »
 * rings on them) and the public holidays the server fetches from Nager.Date (a country, and a region
 * when it has days of its own); the calendar published at a secret address (for Google Agenda,
 * Apple or Thunderbird to subscribe to); and questions about the calendar to Claude.
 */
import { useEffect, useState } from 'react';

import { t, tx } from '@unlease/core/i18n';
import { workDaysWords } from '@unlease/core/services/admin';
import { COUNTRY_NAMES, countryName } from '@unlease/core/services/setup';
import { ASK_INFO, askLine, HOLIDAYS_INFO, holidaysLine, PUBLISH_INFO, publishLine } from '@unlease/calendar/services/admin';
import type { CalendarPatch, ServerSettings } from '@unlease/core/sync/settings';
import type { HolidayCountry } from '@unlease/calendar/sync/routes';

import type { AdminSection } from '@shared/modules';
import { setServerSettings } from '@shared/app/store/serverSettings';
import type { ServerConfig } from '@shared/app/store/settings';
import { showError, showSnack } from '@shared/app/store/ui';
import { saveServerSettings } from '@shared/app/sync/transport';
import { Button } from '@shared/ui/components/Button';
import controls from '@shared/ui/components/controls.module.css';
import { SelectField } from '@shared/ui/components/SelectField';
import { WeekdayToggles } from '@shared/ui/components/WeekdayToggles';
import { StatusRow } from '@shared/ui/features/settings/Section';
import { SwitchMark } from '@shared/ui/components/Checkbox';
import { Confirm } from '@shared/ui/components/Dialog';
import { Icon } from '@shared/ui/components/Icon';
import settingsStyles from '@shared/ui/features/settings/settings.module.css';
import { CALENDAR_SHARING_INFO, sharingLine } from '@unlease/calendar/services/sharedCalendars';
import { fetchCountries, fetchRegions } from './app/api';
import { useCalendarStore } from './app/store/library';
import { SharingSection } from './ui/features/CalendarSharing';
import styles from './ui/calendar.module.css';

async function save(server: ServerConfig, patch: CalendarPatch, done: string): Promise<boolean> {
  try {
    setServerSettings(await saveServerSettings(server, { calendar: patch }));
    showSnack(done, undefined, { tone: 'success' });
    return true;
  } catch (failure) {
    showError(t(failure instanceof Error ? failure.message : tx('Setting refused')));
    return false;
  }
}

// ── the week: the days worked, the holidays ────────────────────────────────

/** The browser's country (`fr-FR` -> `FR`), proposed first. */
function browserCountry(): string | null {
  const tag = typeof navigator === 'undefined' ? '' : navigator.language;
  const region = /[-_]([A-Za-z]{2})$/.exec(tag)?.[1];
  return region ? region.toUpperCase() : null;
}

/** A select's value for « Aucun ». */
const NONE = 'none';

function HolidaysSection({ server, settings }: { server: ServerConfig; settings: ServerSettings }) {
  const { country, region } = settings.calendar.holidays;
  const workDays = settings.calendar.workDays;
  // The days worked join the form: « Enregistrer » sends them with the country.
  const [days, setDays] = useState<readonly number[]>(workDays);
  const [countries, setCountries] = useState<HolidayCountry[] | null>(null);
  const [regionsOf, setRegionsOf] = useState<{ readonly country: string; readonly regions: readonly string[] } | null>(null);
  const [chosen, setChosen] = useState(country ?? browserCountry() ?? '');
  // The region goes with the country, and is sent with it by « Enregistrer » (one save for the form).
  const [chosenRegion, setChosenRegion] = useState<string | null>(region);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void fetchCountries(server).then(
      list => alive && setCountries(list),
      () => alive && setCountries([]),
    );
    return () => {
      alive = false;
    };
  }, [server]);
  useEffect(() => {
    if (!chosen) return;
    let alive = true;
    void fetchRegions(server, chosen).then(
      list => alive && setRegionsOf({ country: chosen, regions: list }),
      () => alive && setRegionsOf({ country: chosen, regions: [] }),
    );
    return () => {
      alive = false;
    };
  }, [server, chosen]);
  const regions = regionsOf?.country === chosen ? regionsOf.regions : [];
  const pickedRegion = chosenRegion && chosenRegion.startsWith(`${chosen}-`) ? chosenRegion : null;
  // The countries this build names first, then the others as Nager.Date names them.
  const known = Object.keys(COUNTRY_NAMES);
  const options = [
    ...known.map(code => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name)),
    ...(countries ?? []).filter(each => !known.includes(each.code)).sort((a, b) => a.name.localeCompare(b.name)),
  ];
  const nextCountry = chosen || null;
  const nextRegion = chosen ? pickedRegion : null;
  const holidaysChanged = nextCountry !== country || nextRegion !== region;
  const daysChanged = days.join() !== workDays.join();
  const apply = async (): Promise<void> => {
    // Only what changed is sent: the server tries a country again only when it is a new one.
    const patch: CalendarPatch = { ...(holidaysChanged ? { holidays: { country: nextCountry, region: nextRegion } } : {}), ...(daysChanged ? { workDays: days } : {}) };
    const holidaysWords = nextCountry ? t('Public holidays: {country}', { country: countryName(nextCountry) }) : t('Public holidays removed');
    const daysWords = t('Working days: {days}', { days: workDaysWords(days) });
    setBusy(true);
    await save(server, patch, holidaysChanged && daysChanged ? t('Your week is saved') : holidaysChanged ? holidaysWords : daysWords);
    setBusy(false);
  };
  // What the server holds now, as the other sections say it: the field below may propose this browser's country.
  const line = holidaysLine(settings);
  return (
    <>
      {/* The status on the panel's own column, as every section's; the form under it. */}
      <StatusRow tone={line.tone} title={line.title} meta={line.meta} />
      <div className={settingsStyles.block}>
        <div className={controls.field}>
          {/* Seen, not read: the days' group says its name itself. */}
          <span className={`${controls.fieldLabel} t-meta-strong`} aria-hidden="true">
            {t('Days you work')}
          </span>
          {/* A working week reads from Monday, whatever day the calendar starts on. */}
          <WeekdayToggles days={days} weekStart={1} label={t('Days you work')} disabled={busy} onChange={setDays} />
          <p className={`${controls.help} ${controls.fieldNoteAlone} t-meta`}>{t('Agenda can leave the other days out of its week, and Clock’s “Workdays” rings on them; for every device.')}</p>
        </div>
        <SelectField
          label={t('Country')}
          value={chosen || NONE}
          disabled={busy}
          onChange={code => {
            setChosen(code === NONE ? '' : code);
            setChosenRegion(null);
          }}
          options={[{ value: NONE, label: t('None') }, ...options.map(each => ({ value: each.code, label: each.name }))]}
        />
        {chosen && regions.length > 0 ? (
          <SelectField
            label={t('Region')}
            value={pickedRegion ?? NONE}
            disabled={busy}
            onChange={each => setChosenRegion(each === NONE ? null : each)}
            options={[{ value: NONE, label: t('The whole country’s days') }, ...regions.map(each => ({ value: each, label: each }))]}
            help={t('Some regions have extra public holidays: choose yours to see them too.')}
          />
        ) : null}
        <div className={styles.formFoot} style={{ justifyContent: 'flex-start' }}>
          <Button icon="check" busy={busy} disabled={!holidaysChanged && !daysChanged} onClick={() => void apply()}>
            {t('Save')}
          </Button>
        </div>
      </div>
    </>
  );
}

// ── the published calendar ─────────────────────────────────────────────────

function PublishSection({ server, settings }: { server: ServerConfig; settings: ServerSettings }) {
  const [busy, setBusy] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const path = settings.calendar.publishPath;
  const address = path ? `${server.url}${path}` : null;
  const run = async (patch: CalendarPatch, done: string): Promise<void> => {
    setBusy(true);
    await save(server, patch, done);
    setBusy(false);
  };
  return (
    <>
      <button type="button" role="switch" aria-checked={!!path} className={settingsStyles.row} disabled={busy} onClick={() => void run({ publish: !path }, path ? t('Calendar unpublished') : t('Calendar published'))}>
        <Icon name="share" size={24} />
        <span className={settingsStyles.rowText}>
          <span className="t-body">{t('Publish my calendar')}</span>
          <span className="t-meta">{path ? t('Your events, at the address below.') : t('Off: nothing is served outside the app.')}</span>
        </span>
        <SwitchMark checked={!!path} />
      </button>
      {address ? (
        <div className={settingsStyles.block}>
          <p className="t-body" style={{ overflowWrap: 'anywhere' }}>
            <code>{address}</code>
          </p>
          <div className={styles.formFoot} style={{ justifyContent: 'flex-start' }}>
            <Button
              kind="tonal"
              icon="copy"
              onClick={() =>
                void navigator.clipboard?.writeText(address).then(
                  () => showSnack(t('Address copied'), undefined, { tone: 'success' }),
                  () => showError(t('Could not copy: select the address.')),
                )
              }
            >
              {t('Copy the address')}
            </Button>
            <Button kind="text" icon="refresh" disabled={busy} onClick={() => setRenewing(true)}>
              {t('New address')}
            </Button>
          </div>
          <p className="t-meta">{t('In Google Calendar: Other calendars, +, “From URL”, then paste the address. Google reads it again on its own every few hours.')}</p>
        </div>
      ) : null}
      <Confirm
        open={renewing}
        title={t('New address?')}
        message={t('The current address stops working: subscribed calendars will need the new one.')}
        confirmLabel={t('New address')}
        onCancel={() => setRenewing(false)}
        onConfirm={() => {
          setRenewing(false);
          void run({ publish: 'renew' }, t('New address made'));
        }}
      />
    </>
  );
}

// ── questions to Claude ────────────────────────────────────────────────────

function AskSection({ server, settings }: { server: ServerConfig; settings: ServerSettings }) {
  const [busy, setBusy] = useState(false);
  const keyed = settings.analysis.enabled;
  const on = settings.calendar.ask && keyed;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={settingsStyles.row}
      disabled={busy || !keyed}
      onClick={() => {
        setBusy(true);
        void save(server, { ask: !settings.calendar.ask }, settings.calendar.ask ? t('Questions about the calendar turned off') : t('Questions about the calendar turned on')).finally(() => setBusy(false));
      }}
    >
      <Icon name="sparkle" size={24} />
      <span className={settingsStyles.rowText}>
        <span className="t-body">{t('“Ask Claude” about the calendar')}</span>
        <span className="t-meta">{!keyed ? t('Add a Claude key first, above.') : on ? t('Claude answers from your events.') : t('Off: nothing from your calendar is sent to Claude.')}</span>
      </span>
      <SwitchMark checked={on} />
    </button>
  );
}

export const CALENDAR_ADMIN_SECTIONS: readonly AdminSection[] = [
  { id: 'calendar-holidays', app: 'calendar', title: () => t('Your week'), glyph: 'calendar', line: holidaysLine, info: HOLIDAYS_INFO, task: 'holidays', personal: true, Body: HolidaysSection },
  { id: 'calendar-publish', app: 'calendar', title: () => t('Publishing'), glyph: 'share', line: publishLine, info: PUBLISH_INFO, personal: true, Body: PublishSection },
  { id: 'calendar-sharing', app: 'calendar', title: () => t('Share my calendar'), glyph: 'people', line: () => sharingLine(Object.values(useCalendarStore.getState().shares)), info: CALENDAR_SHARING_INFO, personal: true, Body: SharingSection },
  { id: 'calendar-ask', app: 'calendar', title: () => t('Questions about the calendar'), glyph: 'bubble', line: askLine, info: ASK_INFO, claude: true, Body: AskSection },
];

