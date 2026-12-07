/**
 * Tasks' part of the Réglages, « Journée », for every device (one record): the morning's prompt to
 * plan the day (on, its time, its weekdays), the evening's to look back on it (the same), what becomes
 * of the tasks left over from a day (waiting to be decided, carried to the next day, or back to their
 * lists), and how many tasks make a full day. Applies at once. Each row shows its value alone; how it
 * all works is the section's info card (`DAY_SETTINGS_INFO`).
 */
import { t, tx } from '@unlease/core/i18n';
import { DAY_CAP_RANGE, LEFTOVER_RULES, type LeftoverRule } from '@unlease/tasks/models/settings';
import { HALF_HOURS } from '@unlease/tasks/services/days';
import { DAY_SETTINGS_INFO, TASKS_SETTINGS_SECTION } from '@unlease/tasks/services/settingsPlaces';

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

function Prompt({ id, icon, title, on, at, days, onChange }: { id: string; icon: 'sun' | 'moon'; title: string; on: boolean; at: string; days: readonly number[]; onChange: (patch: { on?: boolean; at?: string; days?: readonly number[] }) => void }) {
  return (
    <div className={settings.block} id={id}>
      <button type="button" role="switch" aria-checked={on} className={styles.toggle} onClick={() => onChange({ on: !on })}>
        <Icon name={icon} size={24} />
        <span className={`${styles.toggleText} t-body`}>{title}</span>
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
    <Section title={t('Your day')} id={TASKS_SETTINGS_SECTION} info={DAY_SETTINGS_INFO}>
      <Prompt
        id="tasks-plan"
        icon="sun"
        title={t('Plan my day')}
        on={s.planOn}
        at={s.planAt}
        days={s.planDays}
        onChange={patch => setTasksSettings({ ...(patch.on !== undefined ? { planOn: patch.on } : {}), ...(patch.at ? { planAt: patch.at } : {}), ...(patch.days ? { planDays: patch.days } : {}) })}
      />
      <Prompt
        id="tasks-review"
        icon="moon"
        title={t('Look back on my day')}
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
        />
      </div>
      <div className={settings.block} id="tasks-cap">
        <SelectField<string>
          label={t('A full day')}
          value={String(s.dayCap)}
          options={Array.from({ length: DAY_CAP_RANGE.max - DAY_CAP_RANGE.min + 1 }, (_, index) => String(index + DAY_CAP_RANGE.min)).map(count => ({ value: count, label: t('{count} tasks', { count }) }))}
          onChange={count => setTasksSettings({ dayCap: Number(count) })}
        />
      </div>
    </Section>
  );
}

export const TASKS_SETTINGS: readonly SettingsSection[] = [{ id: 'tasks-day', Body: DaySection }];
