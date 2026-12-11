/**
 * `unlease users …`: the server's people from a shell on the server. Whoever can run commands there
 * already holds everything (the database, the server key), so nothing here asks to sign in: it is
 * how a forgotten admin password is replaced, and how accounts are made without a device at hand.
 *
 *   docker exec -it unlease unlease users
 *   docker exec -it unlease unlease users add lea --name "Léa Martin" [--admin] [--password-stdin]
 *   docker exec -it unlease unlease users password camille [--password-stdin] [--temporary]
 *   docker exec -it unlease unlease users role lea admin|member
 *   docker exec -it unlease unlease users disable|enable lea
 *   docker exec -it unlease unlease users signout lea
 *
 * It opens the platform's database beside the running server (SQLite's WAL lets both write); the
 * server reads accounts and sessions at every request, so a change counts at once. A password typed
 * here is the person's own; one made here (no terminal, or nothing typed) is temporary, changed at
 * the next sign-in.
 */
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { SUITE_SLUG } from '@unlease/core/apps';
import { isRole, nameProblem, passwordProblem, usernameProblem } from '@unlease/core/sync/accounts';
import { hashPassword, temporaryPassword } from './accounts/passwords';
import { AccountError, AccountStore, type UserRow } from './accounts/store';
import { openDatabase } from './db/database';

const USAGE = `Usage: unlease users [list]
       unlease users add <username> --name "<Name>" [--admin] [--password-stdin]
       unlease users password <username> [--password-stdin] [--temporary]
       unlease users role <username> admin|member
       unlease users disable <username>
       unlease users enable <username>
       unlease users signout <username>

A password typed here is the person's own; with nothing typed (or no terminal), a temporary one is
made, printed once, and changed at the next sign-in.`;

class Exit extends Error {
  constructor(
    message: string,
    readonly code = 1,
  ) {
    super(message);
  }
}

function flag(args: string[], name: string): boolean {
  const at = args.indexOf(name);
  if (at === -1) return false;
  args.splice(at, 1);
  return true;
}

function option(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  if (at === -1) return undefined;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) throw new Exit(`${name} needs a value`);
  args.splice(at, 2);
  return value;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

/** Asks for a password on the terminal without showing it; empty when nothing is typed. */
function ask(question: string): Promise<string> {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const output = rl as unknown as { _writeToOutput: (text: string) => void; output: NodeJS.WritableStream };
    let asked = false;
    output._writeToOutput = text => {
      if (!asked) output.output.write(text);
    };
    rl.question(question, answer => {
      process.stdout.write('\n');
      rl.close();
      resolve(answer);
    });
    asked = true;
  });
}

/** The password to set: from stdin, typed twice on a terminal, or none (a temporary one is made). */
async function passwordFrom(args: string[]): Promise<{ readonly password: string; readonly temporary: boolean }> {
  const fromStdin = flag(args, '--password-stdin');
  const forceTemporary = flag(args, '--temporary');
  let typed = '';
  if (fromStdin) typed = await readStdin();
  else if (!forceTemporary && process.stdin.isTTY) {
    typed = await ask('New password (Enter alone: a temporary one): ');
    if (typed) {
      const again = await ask('Again: ');
      if (again !== typed) throw new Exit('The two passwords differ: nothing changed');
    }
  }
  if (!typed) return { password: temporaryPassword(), temporary: true };
  const problem = passwordProblem(typed);
  if (problem) throw new Exit(`${problem}: nothing changed`);
  return { password: typed, temporary: forceTemporary };
}

function find(accounts: AccountStore, login: string | undefined): UserRow {
  if (!login) throw new Exit(USAGE, 2);
  const user = accounts.find(login.toLowerCase());
  if (!user) throw new Exit(`No account "${login}". \`unlease users\` lists them.`);
  return user;
}

function table(accounts: AccountStore): string {
  const users = accounts.summaries();
  if (users.length === 0) return 'No accounts yet.';
  const rows = users.map(user => [
    user.username,
    user.name,
    user.role + (user.founding ? ' (first)' : ''),
    user.disabled ? 'disabled' : user.mustChangePassword ? 'temporary password' : accounts.get(user.id)?.password ? 'active' : 'to claim',
    String(user.devices),
    user.lastSeenAt ? new Date(user.lastSeenAt).toISOString().slice(0, 16).replace('T', ' ') : '-',
  ]);
  const head = ['USERNAME', 'NAME', 'ROLE', 'STATE', 'DEVICES', 'LAST SEEN (UTC)'];
  const widths = head.map((title, i) => Math.max(title.length, ...rows.map(row => row[i]!.length)));
  return [head, ...rows].map(row => row.map((cell, i) => cell.padEnd(widths[i]!)).join('  ').trimEnd()).join('\n');
}

export async function runCli(argv: readonly string[], dataDir: string, print: (line: string) => void = line => process.stdout.write(`${line}\n`)): Promise<number> {
  const args = [...argv];
  if (args[0] !== 'users') throw new Exit(USAGE, 2);
  args.shift();
  const command = args.shift() ?? 'list';
  if (command === 'help' || command === '--help' || command === '-h') {
    print(USAGE);
    return 0;
  }
  const db = openDatabase(join(dataDir, `${SUITE_SLUG}.sqlite`));
  try {
    const accounts = new AccountStore(db);
    accounts.ensureFounding();
    switch (command) {
      case 'list':
        print(table(accounts));
        return 0;
      case 'add': {
        const name = option(args, '--name');
        const admin = flag(args, '--admin');
        const username = (args.shift() ?? '').toLowerCase();
        const problem = usernameProblem(username) ?? (name === undefined ? 'A name, with --name "<Name>"' : nameProblem(name));
        if (problem) throw new Exit(`${problem}\n\n${USAGE}`, 2);
        const { password, temporary } = await passwordFrom(args);
        const user = accounts.create({ name: name!, username, role: admin ? 'admin' : 'member', password: await hashPassword(password), mustChange: temporary });
        print(`Created ${user.username} (${user.name}, ${user.role}).`);
        if (temporary) print(`Temporary password, to change at the first sign-in: ${password}`);
        return 0;
      }
      case 'password': {
        const user = find(accounts, args.shift());
        const { password, temporary } = await passwordFrom(args);
        const ended = accounts.sessionsOf(user.id).length;
        accounts.setPassword(user.id, await hashPassword(password), temporary);
        print(`Password of ${user.username} ${temporary ? 'reset' : 'changed'}; ${ended} device${ended === 1 ? '' : 's'} signed out.`);
        if (temporary) print(`Temporary password, to change at the next sign-in: ${password}`);
        return 0;
      }
      case 'role': {
        const user = find(accounts, args.shift());
        const role = args.shift();
        if (!isRole(role)) throw new Exit('The role is admin or member', 2);
        accounts.update(user.id, { role });
        print(`${user.username} is now ${role === 'admin' ? 'an admin' : 'a member'}.`);
        return 0;
      }
      case 'disable':
      case 'enable': {
        const user = find(accounts, args.shift());
        accounts.update(user.id, { disabled: command === 'disable' });
        print(command === 'disable' ? `${user.username} is disabled and signed out everywhere.` : `${user.username} can sign in again.`);
        return 0;
      }
      case 'signout': {
        const user = find(accounts, args.shift());
        const ended = accounts.endSessionsOf(user.id);
        print(`${user.username} signed out of ${ended} device${ended === 1 ? '' : 's'}.`);
        return 0;
      }
      default:
        throw new Exit(USAGE, 2);
    }
  } finally {
    db.close();
  }
}

// Run as a program (the image's `unlease` command), not when a test imports it.
if (process.argv[1] && /cli\.(m?js|ts)$/.test(process.argv[1])) {
  runCli(process.argv.slice(2), process.env.UNLEASE_DATA_DIR?.trim() || '/data').then(
    code => process.exit(code),
    error => {
      if (error instanceof Exit) {
        process.stderr.write(`${error.message}\n`);
        process.exit(error.code);
      }
      if (error instanceof AccountError) {
        process.stderr.write(`${error.message}\n`);
        process.exit(1);
      }
      process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
      process.exit(1);
    },
  );
}
