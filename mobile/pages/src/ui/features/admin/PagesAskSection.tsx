/**
 * « Questions sur les pages »: whether the pages offer « Demander à Claude », and how far one
 * question may read. Off until turned on here, and only with Claude's key (the section above):
 * nothing of the pages is sent before. The web's `PagesAskSection`.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { askWords } from '@unlease/pages/services/pagesAsk';
import { askCost } from '@unlease/pages/sync/pagesAsk';
import { PAGES_REACH_CHARS, PAGES_REACH_NAMES, PAGES_REACHES, type PagesAskSettings } from '@unlease/core/sync/settings';
import type { AdminState } from '@shared/app/hooks/useAdmin';
import { selectModel, selectReading, useSettingsStore, type ServerConfig } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';
import { saveServerSettings } from '@shared/app/sync/transport';

import { AppText, ListRow, Segmented, SwitchMark } from '@shared/ui/components';
import { formatUsd } from '@shared/ui/features/settings/money';

export function PagesAskSection({ server, admin }: { server: ServerConfig; admin: AdminState }) {
  const pages = admin.settings!.pages;
  // The key and the model as the reading's section last saved them (it keeps its own copy of the settings).
  const keyed = useSettingsStore(selectReading) === true;
  const model = useSettingsStore(selectModel);
  const on = pages.enabled && keyed;
  const [busy, setBusy] = useState(false);

  const save = async (patch: Partial<PagesAskSettings>, done: string): Promise<void> => {
    setBusy(true);
    try {
      // The store hears it too, so the pages show (or drop) « Demander à Claude » at once.
      admin.setSettings(await saveServerSettings(server, { pages: patch }));
      showSnack(done, undefined, { tone: 'success' });
    } catch (failure) {
      showSnack(failure instanceof Error ? t(failure.message) : t('Setting refused'), undefined, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  // The whole row is the switch (the web's): its title names it, the switch is drawn at its end.
  const toggle = (value: boolean, onChange: (next: boolean) => void) => ({
    onPress: () => onChange(!value),
    disabled: busy,
    accessibilityRole: 'switch' as const,
    accessibilityState: { checked: value, disabled: busy },
    trailing: <SwitchMark checked={value} />,
  });
  const chars = PAGES_REACH_CHARS[pages.reach];

  return (
    <>
      <ListRow
        icon="sparkle"
        title={t('“Ask Claude” on pages')}
        supporting={keyed ? undefined : t('Add a Claude key first, above.')}
        {...(keyed ? toggle(on, next => void save({ enabled: next }, next ? t('Questions about pages turned on') : t('Questions about pages turned off'))) : {})}
      />
      {on ? (
        <>
          <ListRow
            icon="collections"
            title={t('Questions about all pages')}
            {...toggle(pages.everywhere, next => void save({ everywhere: next }, t('Setting saved')))}
          />
          <ListRow
            icon="globe"
            title={t('Add the web')}
            {...toggle(pages.web, next => void save({ web: next }, t('Setting saved')))}
          />
          <View style={styles.block}>
            <AppText variant="metaStrong">{t('Reading per question')}</AppText>
            <Segmented
              options={PAGES_REACHES.map(reach => ({ value: reach, label: PAGES_REACH_NAMES[reach] }))}
              value={pages.reach}
              disabled={busy}
              onChange={reach => void save({ reach }, t('Reading per question: {reach}', { reach: PAGES_REACH_NAMES[reach] }))}
            />
            <AppText variant="meta">
              {t('About {words} words, {cost} at most', { words: askWords(chars), cost: formatUsd(askCost(chars, model, false)) })}
            </AppText>
          </View>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
});
