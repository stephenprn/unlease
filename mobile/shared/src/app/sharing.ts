/**
 * Sharing from this phone app (`core/sync/sharing.ts`; the web's `app/sharing.ts`): a person shares
 * one of their records with people of the server, changes with whom, stops, or leaves what someone
 * shared with them. The shares come back with every sync; an answer here is laid in at once, so the
 * sheet and the faces follow without waiting for it. And which share a record lies in, for the
 * screens (`shareFor`, `useShareFor`).
 */
import { t } from '@unlease/core/i18n';
import { authHeader } from '@unlease/core/sync/protocol';
import type { RecordRef } from '@unlease/core/sync/schema';
import { parseShare, shareOf, type ShareInfo, type ShareRole } from '@unlease/core/sync/sharing';

import { activeLibrary } from './store/library';
import { selectShares, useSharesStore, writeShares } from './store/sharesStore';
import { useSettingsStore } from './store/settingsStore';
import { requestSync } from './sync/syncManager';
import { check, request, SyncError } from './sync/transport';

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const server = useSettingsStore.getState().server;
  if (!server?.token) throw new SyncError('unauthorized', t('Sign in to share'));
  const response = await request(
    `${server.url}${path}`,
    { method, headers: { ...authHeader(server.token), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
    undefined,
    30_000,
  );
  // The server's own words (an English key) for a refusal: not shareable, no such person, not the owner.
  if (!response.ok && response.status !== 401 && response.status !== 429) {
    const answer = (await response.json().catch(() => ({}))) as { error?: unknown };
    if (typeof answer.error === 'string') throw new SyncError('http', t(answer.error), response.status);
  }
  check(response);
  return response;
}

/** The shares as this phone holds them, with `next` in place of the one it replaces (or without `goneId`). */
function lay(next: ShareInfo | null, goneId?: string): void {
  const current = useSharesStore.getState().shares.filter(share => share.id !== goneId && share.id !== next?.id);
  // Kept until the sync's own answer replaces them: no tag, so the server says them again.
  writeShares(next ? [...current, next] : current, '');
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

/** A member leaves: what was shared leaves this phone with the next sync (`forget`). */
export async function leaveShare(id: string): Promise<void> {
  await send('POST', `/api/shares/${encodeURIComponent(id)}/leave`);
  lay(null, id);
}

/** The share a record lies in (itself, or what holds it: a list's task, a page's sub-page); null when it is not shared. */
export function shareFor(ref: RecordRef, shares: readonly ShareInfo[] = useSharesStore.getState().shares): ShareInfo | null {
  const library = activeLibrary();
  return shareOf(ref, (type, id) => library.getRecord(type, id), shares);
}

/** `shareFor` in a component, followed as records and shares change. */
export function useShareFor(ref: RecordRef | null): ShareInfo | null {
  const shares = useSharesStore(selectShares);
  // A record moved into or out of something shared (a task to another list, a page under another).
  activeLibrary().useRevision();
  return ref ? shareFor(ref, shares) : null;
}

/** Whether `share` is of this very record (its owner may change it from here), not of one holding it. */
export const isRootOf = (share: ShareInfo | null, ref: RecordRef | null): share is ShareInfo => !!share && !!ref && share.root.type === ref.type && share.root.id === ref.id;
