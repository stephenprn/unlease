/**
 * Passwords, kept as PHC strings: Argon2id (OWASP's minimum, 19 MiB, two passes, one lane) where
 * Node has it (`crypto.argon2`, Node 24.7 on OpenSSL 3.2 and later), scrypt otherwise (N=2^17, r=8,
 * p=1). The string names its own algorithm and costs, so a hash made either way always verifies, and
 * one made with weaker costs than today's is made again at the next sign-in (`needsRehash`).
 *
 * Sessions are random tokens, kept only as their SHA-256: a copy of the database opens nothing.
 */
import * as crypto from 'node:crypto';
import { promisify } from 'node:util';

const ARGON2 = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 } as const;
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, keylen: 32 } as const;
/** scrypt needs 128·N·r bytes; Node refuses past `maxmem`. */
const SCRYPT_MAXMEM = 256 * 1024 * 1024;

type Argon2 = (algorithm: string, parameters: Record<string, unknown>, callback: (error: Error | null, key: Buffer) => void) => void;
const argon2 = (crypto as unknown as { argon2?: Argon2 }).argon2;
const scrypt = promisify(crypto.scrypt) as (password: crypto.BinaryLike, salt: crypto.BinaryLike, keylen: number, options: crypto.ScryptOptions) => Promise<Buffer>;

/** Whether this Node derives Argon2id (else scrypt). */
export const HAS_ARGON2 = typeof argon2 === 'function';
/** Whether Argon2id really works here: the function may be there on an OpenSSL without it. Null until tried. */
let argon2Works: boolean | null = HAS_ARGON2 ? null : false;

const b64 = (bytes: Buffer): string => bytes.toString('base64').replace(/=+$/, '');
const unb64 = (text: string): Buffer => Buffer.from(text, 'base64');

function deriveArgon2(password: string, salt: Buffer, memory: number, passes: number, parallelism: number, tagLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2!('argon2id', { message: Buffer.from(password.normalize('NFC'), 'utf8'), nonce: salt, memory, passes, parallelism, tagLength }, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** A new hash of `password`, as a PHC string. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  if (HAS_ARGON2) {
    try {
      const key = await deriveArgon2(password, salt, ARGON2.memory, ARGON2.passes, ARGON2.parallelism, ARGON2.tagLength);
      argon2Works = true;
      return `$argon2id$v=19$m=${ARGON2.memory},t=${ARGON2.passes},p=${ARGON2.parallelism}$${b64(salt)}$${b64(key)}`;
    } catch {
      // An OpenSSL without Argon2 behind a Node that has the function: scrypt instead, from now on.
      argon2Works = false;
    }
  }
  const key = await scrypt(password.normalize('NFC'), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: SCRYPT_MAXMEM });
  return `$scrypt$ln=17,r=${SCRYPT.r},p=${SCRYPT.p}$${b64(salt)}$${b64(key)}`;
}

function costs(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of text.split(',')) {
    const [name, value] = part.split('=');
    if (name && value && /^\d+$/.test(value)) out[name] = Number(value);
  }
  return out;
}

/** Whether `password` is the one `stored` was made from. Constant time on the derived keys. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  try {
    if (parts[1] === 'argon2id' && parts.length === 6 && HAS_ARGON2) {
      const { m, t, p } = costs(parts[3]!);
      const salt = unb64(parts[4]!);
      const expected = unb64(parts[5]!);
      if (!m || !t || !p || expected.length < 16) return false;
      const key = await deriveArgon2(password, salt, m, t, p, expected.length);
      return crypto.timingSafeEqual(key, expected);
    }
    if (parts[1] === 'scrypt' && parts.length === 5) {
      const { ln, r, p } = costs(parts[2]!);
      const salt = unb64(parts[3]!);
      const expected = unb64(parts[4]!);
      if (!ln || !r || !p || ln > 22 || expected.length < 16) return false;
      const key = await scrypt(password.normalize('NFC'), salt, expected.length, { N: 2 ** ln, r, p, maxmem: Math.max(SCRYPT_MAXMEM, 256 * 2 ** ln * r) });
      return crypto.timingSafeEqual(key, expected);
    }
  } catch {
    return false;
  }
  return false;
}

/** A hash made with other costs than today's, or with scrypt where Argon2id is at hand. */
export function needsRehash(stored: string): boolean {
  // Where Argon2id turned out not to work, a scrypt hash is as good as it gets: never made again at every sign-in.
  if (argon2Works !== false) return !stored.startsWith(`$argon2id$v=19$m=${ARGON2.memory},t=${ARGON2.passes},p=${ARGON2.parallelism}$`);
  return !stored.startsWith(`$scrypt$ln=17,r=${SCRYPT.r},p=${SCRYPT.p}$`);
}

let dummy: Promise<string> | null = null;

/** Spends the time of a check on an account that does not exist, so the answer's delay tells nothing. */
export async function burnCheck(password: string): Promise<void> {
  dummy ??= hashPassword(crypto.randomBytes(12).toString('base64url'));
  await verifyPassword(password, await dummy);
}

/** A session's token: 32 random bytes, prefixed so a leaked one is recognised for what it is. */
export function newSessionToken(): string {
  return `uls_${crypto.randomBytes(32).toString('base64url')}`;
}

export function tokenDigest(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('base64url');
}

/** Easy to read out and type on a phone: four groups of four, no look-alike characters. */
export function temporaryPassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 16; i += 1) {
    if (i > 0 && i % 4 === 0) out += '-';
    out += alphabet[crypto.randomInt(alphabet.length)];
  }
  return out;
}
