/**
 * Google Tasks' export picked on the phone: `Tasks.json`, or Takeout's `.zip` holding it, read
 * (`platform/archive`) then planned by the package (`readGoogleTasks`) for the import's wizard. The
 * picker's copy goes once read.
 */
import { t } from '@unlease/core/i18n';
import { readGoogleTasks, type GoogleList } from '@unlease/tasks/services/importing';
import { pickDocument } from '@shared/platform/documents';
import { removePath } from '@shared/platform/media';
import { readExport } from '@platform/archive';

export type ExportPick = { readonly status: 'ok'; readonly lists: readonly GoogleList[] } | { readonly status: 'cancel' } | { readonly status: 'error'; readonly message: string };

const TYPES = ['application/json', 'application/zip', 'application/x-zip-compressed', 'application/octet-stream', 'text/plain'];

/** What `text` holds, read as Google Tasks' export, or why not. */
export function readExportText(text: string): ExportPick {
  try {
    const lists = readGoogleTasks(JSON.parse(text));
    return lists ? { status: 'ok', lists } : { status: 'error', message: t('This file does not read as Google Tasks’ export.') };
  } catch {
    return { status: 'error', message: t('This file does not read as Google Tasks’ export.') };
  }
}

export async function pickGoogleTasks(): Promise<ExportPick> {
  const picked = await pickDocument(TYPES);
  if (picked.status !== 'ok' || !picked.path) return picked.status === 'error' ? { status: 'error', message: picked.message ? t(picked.message) : t('Unreadable file') } : { status: 'cancel' };
  try {
    const read = await readExport(picked.path);
    if (read.status === 'missing') return { status: 'error', message: t('No Tasks.json in this archive: tick “Tasks” in Google Takeout.') };
    if (read.status === 'error') return { status: 'error', message: t('This file does not read as Google Tasks’ export.') };
    return readExportText(read.text);
  } finally {
    void removePath(picked.path);
  }
}
