/**
 * Sport's part of the Réglages, for every device (one record): the unit weights are read in, the rest
 * between sets and whether a set ticked starts it, and how a rest's end is said: the flash, the
 * vibration and the sound, each for its seconds (0 leaves it out), where the sound plays and which.
 * « Essayer » plays the end of a rest here. Each row shows its value alone; how it works is the
 * section's info card (`REST_SETTINGS_INFO`).
 */
import { t, tx } from '@unlease/core/i18n';
import { REST_CHOICES, REST_SOUNDS, SOUND_OUTPUTS, STEP_CHOICES, UNITS, type RestSound, type SoundOutput, type SportSettings, type WeightUnit } from '@unlease/sport/models/settings';
import { REST_SETTINGS_INFO, SPORT_SETTINGS_SECTION } from '@unlease/sport/services/settingsPlaces';
import { formatClockTime } from '@unlease/sport/services/units';

import { Button } from '@shared/ui/components/Button';
import { SwitchMark } from '@shared/ui/components/Checkbox';
import { Segmented } from '@shared/ui/components/Segmented';
import { SelectField } from '@shared/ui/components/SelectField';
import { Section } from '@shared/ui/features/settings/Section';
import settings from '@shared/ui/features/settings/settings.module.css';
import type { SettingsSection } from '@shared/modules';
import { runAlert, unlockSound } from '../../../app/alert';
import { setSportSettings } from '../../../app/store/actions';
import { useSportStore } from '../../../app/store/library';
import styles from '../../sport.module.css';

export const OUTPUT_NAMES: Readonly<Record<SoundOutput, string>> = { headphones: tx('Headphones only'), speaker: tx('Speaker only'), both: tx('Both') };
export const SOUND_NAMES: Readonly<Record<RestSound, string>> = { chime: tx('Chime'), beep: tx('Beep'), bell: tx('Bell') };
const UNIT_NAMES: Readonly<Record<WeightUnit, string>> = { kg: tx('Kilograms'), lb: tx('Pounds') };

/** A step's seconds: « Pas de flash », « 3 s ». */
function StepField({ id, label, off, value, onChange }: { readonly id: string; readonly label: string; readonly off: string; readonly value: number; readonly onChange: (value: number) => void }) {
  const choices = (STEP_CHOICES as readonly number[]).includes(value) ? STEP_CHOICES : [...STEP_CHOICES, value].sort((a, b) => a - b);
  return (
    <div className={settings.block} id={id}>
      <SelectField<string> label={label} value={String(value)} options={choices.map(seconds => ({ value: String(seconds), label: seconds === 0 ? t(off) : t('{seconds} s', { seconds }) }))} onChange={next => onChange(Number(next))} />
    </div>
  );
}

/** The end of a rest played now, as it will be. */
function tryAlert(s: SportSettings): void {
  unlockSound();
  const flash = document.createElement('div');
  flash.className = styles.flash ?? '';
  flash.style.opacity = '0';
  document.body.append(flash);
  const run = runAlert(Date.now(), s, strength => {
    flash.style.opacity = strength > 0 ? String(Math.min(0.85, 0.15 + strength * 0.7)) : '0';
  });
  window.setTimeout(
    () => {
      run.stop();
      flash.remove();
    },
    (s.flashFor + s.vibrateFor + s.soundFor) * 1000 + 300,
  );
}

function SportSection() {
  const s = useSportStore(state => state.settings);
  return (
    <Section title={t('Sport [settings]')} id={SPORT_SETTINGS_SECTION} info={REST_SETTINGS_INFO}>
      <div className={settings.block} id="sport-unit">
        <Segmented<WeightUnit> label={t('Weight unit')} value={s.unit} options={UNITS.map(unit => ({ value: unit, label: t(UNIT_NAMES[unit]) }))} onChange={unit => setSportSettings({ unit })} />
      </div>
      <div className={settings.block} id="sport-rest">
        <SelectField<string> label={t('Rest between sets')} value={String(s.rest)} options={REST_CHOICES.map(seconds => ({ value: String(seconds), label: formatClockTime(seconds) }))} onChange={rest => setSportSettings({ rest: Number(rest) })} icon="timer" />
      </div>
      <div className={settings.block} id="sport-auto">
        <button type="button" role="switch" aria-checked={s.autoRest} className={styles.toggle} onClick={() => setSportSettings({ autoRest: !s.autoRest })}>
          <span className="t-body">{t('Start the rest after each set')}</span>
          <SwitchMark checked={s.autoRest} />
        </button>
      </div>
      <h3 className={`${styles.settingsHead} t-meta-strong`} id="sport-alert">
        {t('End of the rest')}
      </h3>
      <StepField id="sport-flash" label={t('Flash')} off={tx('No flash')} value={s.flashFor} onChange={flashFor => setSportSettings({ flashFor })} />
      <StepField id="sport-vibrate" label={t('Then vibrate')} off={tx('No vibration')} value={s.vibrateFor} onChange={vibrateFor => setSportSettings({ vibrateFor })} />
      <StepField id="sport-sound" label={t('Then a sound')} off={tx('No sound')} value={s.soundFor} onChange={soundFor => setSportSettings({ soundFor })} />
      {s.soundFor > 0 ? (
        <>
          <div className={settings.block} id="sport-output">
            <SelectField<SoundOutput> label={t('Sound plays on')} value={s.output} options={SOUND_OUTPUTS.map(output => ({ value: output, label: t(OUTPUT_NAMES[output]) }))} onChange={output => setSportSettings({ output })} icon="music" />
          </div>
          <div className={settings.block}>
            <SelectField<RestSound> label={t('Sound')} value={s.sound} options={REST_SOUNDS.map(sound => ({ value: sound, label: t(SOUND_NAMES[sound]) }))} onChange={sound => setSportSettings({ sound })} />
          </div>
        </>
      ) : null}
      <div className={settings.block}>
        <Button kind="tonal" icon="play" onClick={() => tryAlert(s)} disabled={s.flashFor + s.vibrateFor + s.soundFor === 0}>
          {t('Try it')}
        </Button>
      </div>
    </Section>
  );
}

export const SPORT_SETTINGS: readonly SettingsSection[] = [{ id: 'sport', Body: SportSection }];
