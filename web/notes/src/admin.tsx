/** Carnet's own sections of the Administration (Seerr; Meta's token for Instagram and Facebook links), in its Administration and its setup. */
import { t } from '@unlease/core/i18n';
import { META_INFO, META_TITLE, metaLine, seerrLine } from '@unlease/notes/services/admin';

import type { AdminSection } from '@shared/modules';
import { MetaSection } from './ui/features/settings/MetaSection';
import { SEERR_INFO, SeerrSection } from './ui/features/settings/SeerrSection';

export const NOTES_ADMIN_SECTIONS: readonly AdminSection[] = [
  { id: 'seerr', app: 'notes', title: () => 'Seerr', glyph: 'film', line: settings => seerrLine(settings.seerr), info: SEERR_INFO, task: 'seerr', Body: ({ server, settings }) => <SeerrSection server={server} seerr={settings.seerr} /> },
  // How links are read: shown too under Claude's key in the setup.
  { id: 'meta', app: 'notes', title: () => t(META_TITLE), glyph: 'camera', line: settings => metaLine(settings.meta), info: META_INFO, claude: true, Body: ({ server, settings }) => <MetaSection server={server} meta={settings.meta} /> },
];
