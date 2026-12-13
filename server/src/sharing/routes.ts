/**
 * Sharing's routes (`core/sync/sharing.ts` lists them): an owner shares one of their records with
 * people of the server, changes with whom, or stops; a member leaves. What is shared then travels
 * with each person's sync (`Sharing.exchange`).
 */
import type { Context, Hono } from 'hono';
import { isShareRole, MAX_SHARE_MEMBERS, type ShareRole } from '@unlease/core/sync/sharing';
import { isValidId } from '@unlease/core/sync/schema';
import type { Env } from '../apps/types';
import { log } from '../log';
import { SharingError, type Sharing } from './service';

const noStore = { 'Cache-Control': 'no-store' };

async function bodyOf(c: Context<Env>): Promise<Record<string, unknown> | null> {
  try {
    if (Number(c.req.header('content-length') ?? 0) > 64 * 1024) return null;
    const body: unknown = await c.req.json();
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function membersOf(value: unknown): { userId: string; role: ShareRole }[] | null {
  if (!Array.isArray(value) || value.length > MAX_SHARE_MEMBERS) return null;
  const out: { userId: string; role: ShareRole }[] = [];
  for (const raw of value) {
    const member = raw as { userId?: unknown; role?: unknown } | null;
    if (!member || typeof member.userId !== 'string' || !isValidId(member.userId) || !isShareRole(member.role)) return null;
    if (!out.some(one => one.userId === member.userId)) out.push({ userId: member.userId, role: member.role });
  }
  return out;
}

export function sharingRoutes(app: Hono<Env>, sharing: Sharing): void {
  const fail = (c: Context<Env>, error: unknown) => {
    if (error instanceof SharingError) return c.json({ error: error.message }, error.status);
    throw error;
  };
  const answer = (c: Context<Env>, shareId: string) => {
    const { user } = c.get('who');
    const info = sharing.infosFor(user).find(one => one.id === shareId);
    return info ? c.json(info, 200, noStore) : c.body(null, 204);
  };

  app.post('/api/shares', async c => {
    const { user } = c.get('who');
    const body = await bodyOf(c);
    const members = membersOf(body?.members);
    if (typeof body?.rootType !== 'string' || typeof body.rootId !== 'string' || !isValidId(body.rootId) || !members) return c.json({ error: 'Invalid request' }, 400);
    try {
      const share = sharing.share(user, { type: body.rootType, id: body.rootId }, members);
      log.info('shared', { user: user.username, type: body.rootType, members: members.length });
      return answer(c, share.id);
    } catch (error) {
      return fail(c, error);
    }
  });

  app.put('/api/shares/:id', async c => {
    const { user } = c.get('who');
    const body = await bodyOf(c);
    const members = membersOf(body?.members);
    if (!members) return c.json({ error: 'Invalid request' }, 400);
    const info = sharing.infosFor(user).find(one => one.id === c.req.param('id'));
    if (!info || info.role !== 'owner') return c.json({ error: 'Only its owner can change with whom it is shared' }, 403);
    try {
      const share = sharing.share(user, info.root, members);
      return answer(c, share.id);
    } catch (error) {
      return fail(c, error);
    }
  });

  app.delete('/api/shares/:id', c => {
    try {
      sharing.unshare(c.get('who').user, c.req.param('id'));
      return c.body(null, 204);
    } catch (error) {
      return fail(c, error);
    }
  });

  app.post('/api/shares/:id/leave', c => {
    try {
      sharing.leave(c.get('who').user, c.req.param('id'));
      return c.body(null, 204);
    } catch (error) {
      return fail(c, error);
    }
  });
}
