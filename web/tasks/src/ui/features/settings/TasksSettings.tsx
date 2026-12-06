/**
 * Tasks' part of the Réglages, « Journée », for every device (one record): the morning's prompt to
 * plan the day (on, its time, its weekdays), the evening's to look back on it (the same), what becomes
 * of the tasks left over from a day (waiting to be decided, carried to the next day, or back to their
 * lists), and how many tasks make a full day. Applies at once. The prompts ring on the phones that
 * ring; the web shows the day's panel and « Faire le point ».
 */
import { APP_NAME } from '@unlease/tasks/brand';
import { t, tx } from '@unlease/core/i18n';
import { DAY_CAP_RANGE, LEFTOVER_RULES, type LeftoverRule } from '@unlease/tasks/models/settings';
import { HALF_HOURS } from '@unlease/tasks/services/days';
import { TASKS_SETTINGS_SECTION } from '@unlease/tasks/services/settingsPlaces';

import { SwitchMark } from '@shared/ui/components/Checkbox';
import { Icon } from '@shared/ui/components/Icon';
import { SelectField } from '@shared/ui/components/SelectField';
import { WeekdayToggles } from '@shared/ui/components/WeekdayToggles';
import { Section } from '@shared/ui/features/settings/Section';
import settings from '@shared/ui/features/settings/settings.module.css';
import type { SettingsSection } from '@shared/modules';
import { setTasksSettings } from '../../../app/store/actions';
import { useTasksStore } from '../../../app/store/library';
import styles from '../../tasks.module.css';

const LEFTOVER_NAMES: Readonly<Record<LeftoverRule, string>> = {
  ask: tx('Wait to be decided'),
  carry: tx('Carried to the next day'),
  list: tx('Back to their lists'),
};

const LEFTOVER_HINTS: Readonly<Record<LeftoverRule, string>> = {
  ask: tx('Offered first when you plan the next day, to decide one by one.'),
  carry: tx('Moved to the next day by themselves, counted as put off.'),
  list: tx('Out of the day, quietly: they wait in their lists.'),
};

function Prompt({ id, icon, title, meta, on, at, days, onChange }: { id: string; icon: 'sun' | 'moon'; title: string; meta: string; on: boolean; at: string; days: readonly number[]; onChange: (patch: { on?: boolean; at?: string; days?: readonly number[] }) => void }) {
  return (
    <div className={settings.block} id={id}>
      <button type="button" role="switch" aria-checked={on} className={styles.toggle} onClick={() => onChange({ on: !on })}>
        <Icon name={icon} size={24} />
        <span className={styles.toggleText}>
          <span className="t-body">{title}</span>
          <span className="t-meta">{meta}</span>
        </span>
        <SwitchMark checked={on} />
      </button>
      {on ? (
        <div className={styles.promptDetails}>
          <SelectField<string> label={t('At')} value={at} options={HALF_HOURS.map(hour => ({ value: hour, label: hour }))} onChange={next => onChange({ at: next })} icon="clock" />
          <WeekdayToggles label={t('On')} days={days} weekStart={1} onChange={next => onChange({ days: next.length > 0 ? [...next].sort((a, b) => a - b) : days })} />
        </div>
      ) : null}
    </div>
  );
}

function DaySection() {
  const s = useTasksStore(state => state.settings);
  return (
    <Section title={t('Your day')} id={TASKS_SETTINGS_SECTION}>
      <Prompt
        id="tasks-plan"
        icon="sun"
        title={t('Plan my day')}
        meta={t('A notification in the morning, to pick what the day is for. Not on a day already planned.')}
        on={s.planOn}
        at={s.planAt}
        days={s.planDays}
        onChange={patch => setTasksSettings({ ...(patch.on !== undefined ? { planOn: patch.on } : {}), ...(patch.at ? { planAt: patch.at } : {}), ...(patch.days ? { planDays: patch.days } : {}) })}
      />
      <Prompt
        id="tasks-review"
        icon="moon"
        title={t('Look back on my day')}
        meta={t('A notification in the evening, to decide where what is left goes. Not on a day with nothing planned.')}
        on={s.reviewOn}
        at={s.reviewAt}
        days={s.reviewDays}
        onChange={patch => setTasksSettings({ ...(patch.on !== undefined ? { reviewOn: patch.on } : {}), ...(patch.at ? { reviewAt: patch.at } : {}), ...(patch.days ? { reviewDays: patch.days } : {}) })}
      />
      <div className={settings.block} id="tasks-leftover">
        <SelectField<LeftoverRule>
          label={t('Tasks left over')}
          value={s.leftover}
          options={LEFTOVER_RULES.map(rule => ({ value: rule, label: t(LEFTOVER_NAMES[rule]) }))}
          onChange={leftover => setTasksSettings({ leftover })}
          help={t(LEFTOVER_HINTS[s.leftover])}
        />
      </div>
      <div className={settings.block} id="tasks-cap">
        <SelectField<string>
          label={t('A full day')}
          value={String(s.dayCap)}
          options={Array.from({ length: DAY_CAP_RANGE.max - DAY_CAP_RANGE.min + 1 }, (_, index) => String(index + DAY_CAP_RANGE.min)).map(count => ({ value: count, label: t('{count} tasks', { count }) }))}
          onChange={count => setTasksSettings({ dayCap: Number(count) })}
          help={t('Past this many, the day says it is a lot. Never a limit: Ivy Lee kept six.')}
        />
      </div>
      <p className={`${settings.help} t-meta`}>{t('Notifications ring on the phones with {app} for Android.', { app: APP_NAME })}</p>
    </Section>
  );
}

export const TASKS_SETTINGS: readonly SettingsSection[] = [{ id: 'tasks-day', Body: DaySection }];
