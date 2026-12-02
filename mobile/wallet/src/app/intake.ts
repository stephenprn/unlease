/**
 * What other apps hand Wallet, each opened once the first run is done, never kept without the person:
 * an Apple Wallet pass (`.pkpass`) opens a new item's form filled from it; a ticket's PDF a new
 * ticket's form with it; pictures a new card's form with them as its sides. The files wait in the
 * cache until the form reads or seals them (`readShared`), and go when it is left.
 */
import { getLocale, t } from '@unlease/core/i18n';
import { fromBase64Url } from '@unlease/core/services/bytes';
import { deviceZone } from '@unlease/calendar/services/time';
import type { FileRole, ItemKind, WalletFile } from '@unlease/wallet/models/item';
import { readPkpass, type PassImport } from '@unlease/wallet/services/pkpass';
import { showSnack } from '@shared/app/store/uiStore';
import { describeImage, removePath } from '@shared/platform/media';
import { vaultNative } from '@platform/vault';
import { onShare, PASS_MIME, takePendingShare, type Share } from '@platform/intake';

import { keepPicked } from './files';

/** Files handed by another app, as the new item's form receives them. */
export interface Shared {
  readonly files: readonly string[];
  readonly mime: string;
}

/** The kind a new item takes from what was handed: a pass's own, a PDF's ticket, pictures' card. */
export const sharedKind = (shared: Shared): ItemKind => (shared.mime === 'application/pdf' ? 'ticket' : 'card');

const handled = new Set<string>();

function receive(share: Share, open: (shared: Shared) => void): void {
  if (handled.has(share.id) || share.files.length === 0) return;
  handled.add(share.id);
  open({ files: share.files, mime: share.mimeType });
}

/** From the root, once the navigator is ready and the first run done: what opened the app, then what comes while it runs. */
export function listenForShares(open: (shared: Shared) => void): () => void {
  void takePendingShare().then(share => (share ? receive(share, open) : undefined));
  return onShare(share => receive(share, open));
}

/** A handed pass read (the file then dropped), or null with a slip saying why. */
export async function readSharedPass(shared: Shared): Promise<PassImport | null> {
  const path = shared.files[0];
  if (!path) return null;
  try {
    const bytes = fromBase64Url(await vaultNative.readFile(path));
    if (!bytes) throw new Error('unreadable');
    return readPkpass(bytes, getLocale() === 'en' ? 'en' : 'fr', deviceZone());
  } catch {
    showSnack(t('This file isn’t an Apple Wallet pass Wallet can read.'), undefined, { tone: 'error' });
    return null;
  } finally {
    void removePath(path).catch(() => undefined);
  }
}

/** Handed pictures and PDFs sealed under the new item's key: a card's front then back, a ticket's pages. */
export async function sealShared(itemKey: Uint8Array, shared: Shared, kind: ItemKind, name: string): Promise<WalletFile[]> {
  const out: WalletFile[] = [];
  for (const [index, path] of shared.files.entries()) {
    try {
      const pdf = path.toLowerCase().endsWith('.pdf');
      const media = pdf ? { path, mime: 'application/pdf', width: 0, height: 0, bytes: 0 } : await describeImage(path);
      if (!media) continue;
      const role: FileRole = kind === 'ticket' || pdf ? 'front' : index === 0 ? 'front' : index === 1 ? 'back' : 'photo';
      out.push(await keepPicked(itemKey, media, role, name));
    } catch {
      void removePath(path).catch(() => undefined);
    }
  }
  return out;
}

/** Handed files never taken in (the form left): gone from the cache. */
export function dropShared(shared: Shared): void {
  for (const path of shared.files) void removePath(path).catch(() => undefined);
}

export { PASS_MIME };
