/**
 * Radar: the subjects followed, Claude's short summary of what is new on each with its sources,
 * rung at their hour; synced with the owner's server, which searches them. See docs/ARCHITECTURE.md.
 *
 * @format
 */
import React from 'react';

import { AppProviders } from '@app/providers/AppProviders';

export default function App(): React.ReactElement {
  return <AppProviders />;
}
