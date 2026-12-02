/**
 * « Remplir avec Claude », on the person's say only: the item's pictures opened here, drawn again no
 * larger than 1600 px as JPEG (`jpegForReading`), sent once to `POST /api/wallet/read`; the fields
 * Claude read come back to be checked. Nothing is kept on the server (`server/src/apps/wallet/reader.ts`).
 * The web's `app/read.ts`.
 */
import { getLocale } from '@unlease/core/i18n';
import type { ItemKind, WalletFile } from '@unlease/wallet/models/item';
import { READ_MAX_PAGES, readReadFields, WALLET_READ_PATH, type ReadFields, type ReadPage } from '@unlease/wallet/sync/routes';
import { useSettingsStore } from '@shared/app/store/settingsStore';
import { askServer } from '@shared/app/sync/transport';
import { vaultNative } from '@platform/vault';

import { openWalletFile } from './files';

const READ_LONG_SIDE = 1600;

/** What Claude read of an item's pictures; null when nothing could be sent. */
export async function readWithClaude(itemKey: Uint8Array, files: readonly WalletFile[], kind: ItemKind | null): Promise<ReadFields | null> {
  const server = useSettingsStore.getState().server;
  if (!server) return null;
  const pages: ReadPage[] = [];
  for (const file of files.filter(each => each.mime.startsWith('image/')).slice(0, READ_MAX_PAGES)) {
    const uri = await openWalletFile(itemKey, file);
    if (!uri) continue;
    const base64 = await vaultNative.jpegForReading(uri.replace(/^file:\/\//, ''), READ_LONG_SIDE).catch(() => '');
    if (base64) pages.push({ mime: 'image/jpeg', base64 });
  }
  if (pages.length === 0) return null;
  return askServer(server, WALLET_READ_PATH, { pages, kind, lang: getLocale() }, value => (typeof value === 'object' && value !== null && 'fields' in value ? readReadFields((value as { fields: unknown }).fields) : null));
}
