import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { verifyPassword } from '../src/accounts/passwords';
import { runCli } from '../src/cli';
import { createTestServer, type TestServer } from './helpers';

let server: TestServer;
beforeEach(() => {
  server = createTestServer();
});
afterEach(() => server.close());

/** The server's data directory holds `unlease.sqlite`; the test server's file is named otherwise, so the shell gets a folder of its own beside it. */
async function shell(...argv: string[]): Promise<{ code: number; lines: string[] }> {
  const lines: string[] = [];
  const code = await runCli(argv, server.dir, line => lines.push(line));
  return { code, lines };
}

describe('unlease users', () => {
  it('lists the accounts, the first one waiting to be claimed', async () => {
    const { code, lines } = await shell('users');
    expect(code).toBe(0);
    expect(lines.join('\n')).toMatch(/admin\s+Admin\s+admin \(first\)\s+to claim/);
  });

  it('makes an account with a temporary password, and replaces a forgotten one', async () => {
    const added = await shell('users', 'add', 'lea', '--name', 'Léa Martin', '--admin', '--temporary');
    expect(added.code).toBe(0);
    const temporary = /Temporary password[^:]*: (\S+)/.exec(added.lines.join('\n'))![1]!;
    const { openDatabase } = await import('../src/db/database');
    const { AccountStore } = await import('../src/accounts/store');
    const db = openDatabase(`${server.dir}/unlease.sqlite`);
    try {
      const lea = new AccountStore(db).byUsername('lea')!;
      expect(lea).toMatchObject({ name: 'Léa Martin', role: 'admin', mustChange: true });
      expect(await verifyPassword(temporary, lea.password!)).toBe(true);
    } finally {
      db.close();
    }
    const reset = await shell('users', 'password', 'lea', '--temporary');
    expect(reset.lines[0]).toMatch(/Password of lea reset; 0 devices signed out/);
  });

  it('refuses what it cannot do, saying why', async () => {
    await expect(shell('users', 'role', 'nobody', 'admin')).rejects.toThrow(/No account "nobody"/);
    await expect(shell('users', 'add', 'two words', '--name', 'X')).rejects.toThrow(/Lower-case letters/);
    // The only admin stays one.
    await expect(shell('users', 'role', 'admin', 'member')).rejects.toThrow(/at least one admin/);
  });
});
