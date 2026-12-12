/**
 * Sharing from this browser (`core/sync/sharing.ts`): a person shares one of their records with
 * people of the server, changes with whom, stops, or leaves what someone shared with them. The
 * shares come back with every sync; an answer here is laid in at once so the dialog and the faces
 * follow without waiting for it.
 */
import { t } from '@unlease/core/i18n';
import { parseShare, type ShareInfo, type ShareRole } from '@unlease/core/sync/sharing';
import type { RecordRef } from '@unlease/core/sync/schema';
import { authHeader } from '@unlease/core/sync/protocol';

import { writeShares } from './store/records';
import { useSettingsStore } from './store/settings';
import { useSharesStore } from './store/shares';
import { requestSync } from './sync/loop';
import { check, request, SyncError } from './sync/transport';

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const server = useSettingsStore.getState().server;
  if (!server?.token) throw new SyncError('unauthorized', t('Sign in to share'));
  const response = await request(`${server.url}${path}`, { method, headers: { ...authHeader(server.token), 'Content-Type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }, undefined, 30_000);
  if (!response.ok && response.status !== 401 && response.status !== 429) {
    const answer = (await response.json().catch(() => ({}))) as { error?: unknown };
    if (typeof answer.error === 'string') throw new SyncError('http', t(answer.error), response.status);
  }
  check(response);
  return response;
}

/** The shares as this browser holds them, with `next` in place of the one it replaces (or without `goneId`). */
function lay(next: ShareInfo | null, goneId?: string): void {
  const current = useSharesStore.getState().shares.filter(share => share.id !== goneId && share.id !== next?.id);
  const shares = next ? [...current, next] : current;
  // Kept until the sync's own answer replaces them: no tag, so the server says them again.
  writeShares(shares, '');
  requestSync();
}

/** Shares `root` with `members`, or changes with whom (none left: no longer shared). */
export async function saveShare(root: RecordRef, members: readonly { readonly userId: string; readonly role: ShareRole }[], existing: ShareInfo | null): Promise<void> {
  if (existing && members.length === 0) return stopSharing(existing.id);
  const response = existing ? await send('PUT', `/api/shares/${encodeURIComponent(existing.id)}`, { members }) : await send('POST', '/api/shares', { rootType: root.type, rootId: root.id, members });
  const share = response.status === 204 ? null : parseShare(await response.json().catch(() => null));
  lay(share, existing?.id);
}

export async function stopSharing(id: string): Promise<void> {
  await send('DELETE', `/api/shares/${encodeURIComponent(id)}`);
  lay(null, id);
}

export async function leaveShare(id: string): Promise<void> {
  await send('POST', `/api/shares/${encodeURIComponent(id)}/leave`);
  lay(null, id);
}
