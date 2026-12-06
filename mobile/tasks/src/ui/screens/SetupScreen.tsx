/** The suite's first run (`@shared/ui/screens/SetupScreen`) as Tasks': its brand (a sibling's connection offered when another app is here already), its import of Google Tasks, then the day. */
import React from 'react';

import { t } from '@unlease/core/i18n';
import { SetupScreen as SuiteSetup } from '@shared/ui/screens/SetupScreen';

import { TasksImport } from '../features/importing/TasksImport';

import type { ScreenProps } from '../navigation/types';

/** The first run's « Vos données » step: Google Tasks' export, while Tasks holds nothing. */
const IMPORTER = { source: () => t('Google Tasks'), Wizard: TasksImport };

export function SetupScreen({ navigation }: ScreenProps<'Setup'>) {
  return <SuiteSetup app="tasks" appSections={[]} importer={IMPORTER} onDone={() => navigation.reset({ index: 0, routes: [{ name: 'Home' }] })} />;
}
