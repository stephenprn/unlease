/**
 * Reading a ZIP archive's files, as a `.pkpass` is one: its central directory, then each entry stored
 * or deflated (RFC 1951, inflated here: the packages take no library and run in Hermes, the browser and
 * Node alike). Enough for a pass, never for writing; an archive this cannot read throws `ZipError`.
 */
import { fromUtf8 } from '@unlease/core/services/bytes';

export class ZipError extends Error {}

export interface ZipEntry {
  readonly name: string;
  readonly method: number;
  readonly compressedSize: number;
  readonly size: number;
  readonly offset: number;
}

/** The most a pass's file may hold once inflated: its pictures are a few hundred kilobytes. */
const MAX_ENTRY_BYTES = 20 * 1024 * 1024;

const u16 = (b: Uint8Array, at: number): number => b[at]! | (b[at + 1]! << 8);
const u32 = (b: Uint8Array, at: number): number => (b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16) | (b[at + 3]! << 24)) >>> 0;

/** The archive's entries, from its central directory. */
export function zipEntries(bytes: Uint8Array): ZipEntry[] {
  // The end of the central directory: its signature, searched back from the end past a comment.
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 65_535); at--) {
    if (u32(bytes, at) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) throw new ZipError('not a zip');
  const count = u16(bytes, end + 10);
  let at = u32(bytes, end + 16);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || u32(bytes, at) !== 0x02014b50) throw new ZipError('broken directory');
    const method = u16(bytes, at + 10);
    const compressedSize = u32(bytes, at + 20);
    const size = u32(bytes, at + 24);
    const nameLength = u16(bytes, at + 28);
    const extraLength = u16(bytes, at + 30);
    const commentLength = u16(bytes, at + 32);
    const offset = u32(bytes, at + 42);
    const name = fromUtf8(bytes.subarray(at + 46, at + 46 + nameLength));
    entries.push({ name, method, compressedSize, size, offset });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** An entry's bytes, inflated when it is deflated. */
export function zipRead(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  const at = entry.offset;
  if (at + 30 > bytes.length || u32(bytes, at) !== 0x04034b50) throw new ZipError('broken entry');
  const start = at + 30 + u16(bytes, at + 26) + u16(bytes, at + 28);
  const data = bytes.subarray(start, start + entry.compressedSize);
  if (entry.size > MAX_ENTRY_BYTES) throw new ZipError('entry too large');
  if (entry.method === 0) return data.slice();
  if (entry.method === 8) return inflateRaw(data, entry.size);
  throw new ZipError(`method ${entry.method}`);
}

/* ------------------------------------------------------------------ inflate */

interface Tree {
  readonly counts: Uint16Array;
  readonly symbols: Uint16Array;
}

function buildTree(lengths: Uint8Array, offset: number, count: number): Tree {
  const counts = new Uint16Array(16);
  const symbols = new Uint16Array(count);
  for (let i = 0; i < count; i++) counts[lengths[offset + i]!]!++;
  counts[0] = 0;
  const offs = new Uint16Array(16);
  for (let i = 1, sum = 0; i < 16; i++) {
    offs[i] = sum;
    sum += counts[i]!;
  }
  for (let i = 0; i < count; i++) {
    const length = lengths[offset + i]!;
    if (length) symbols[offs[length]!++] = i;
  }
  return { counts, symbols };
}

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

let fixed: { readonly lit: Tree; readonly dist: Tree } | null = null;
function fixedTrees(): { readonly lit: Tree; readonly dist: Tree } {
  if (fixed) return fixed;
  const lengths = new Uint8Array(288 + 30);
  lengths.fill(8, 0, 144);
  lengths.fill(9, 144, 256);
  lengths.fill(7, 256, 280);
  lengths.fill(8, 280, 288);
  lengths.fill(5, 288, 318);
  fixed = { lit: buildTree(lengths, 0, 288), dist: buildTree(lengths, 288, 30) };
  return fixed;
}

/** Raw DEFLATE inflated, into `size` bytes when the archive says how many (it grows otherwise). */
export function inflateRaw(input: Uint8Array, size = 0): Uint8Array {
  let out = new Uint8Array(Math.max(size, 1024));
  let length = 0;
  let pos = 0;
  let bitBuffer = 0;
  let bitCount = 0;
  const ensure = (more: number): void => {
    if (length + more <= out.length) return;
    if (length + more > MAX_ENTRY_BYTES) throw new ZipError('entry too large');
    const grown = new Uint8Array(Math.max(out.length * 2, length + more));
    grown.set(out.subarray(0, length));
    out = grown;
  };
  const bit = (): number => {
    if (bitCount === 0) {
      if (pos >= input.length) throw new ZipError('truncated');
      bitBuffer = input[pos++]!;
      bitCount = 8;
    }
    const value = bitBuffer & 1;
    bitBuffer >>= 1;
    bitCount--;
    return value;
  };
  const bits = (n: number): number => {
    let value = 0;
    for (let i = 0; i < n; i++) value |= bit() << i;
    return value;
  };
  const decode = (tree: Tree): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bit();
      const count = tree.counts[len]!;
      if (code - first < count) return tree.symbols[index + code - first]!;
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new ZipError('bad code');
  };
  const block = (lit: Tree, dist: Tree): void => {
    for (;;) {
      const symbol = decode(lit);
      if (symbol === 256) return;
      if (symbol < 256) {
        ensure(1);
        out[length++] = symbol;
        continue;
      }
      const l = symbol - 257;
      if (l >= 29) throw new ZipError('bad length');
      const run = LENGTH_BASE[l]! + bits(LENGTH_EXTRA[l]!);
      const d = decode(dist);
      if (d >= 30) throw new ZipError('bad distance');
      const back = DIST_BASE[d]! + bits(DIST_EXTRA[d]!);
      if (back > length) throw new ZipError('bad distance');
      ensure(run);
      for (let i = 0; i < run; i++, length++) out[length] = out[length - back]!;
    }
  };
  let last = 0;
  while (!last) {
    last = bit();
    const type = bits(2);
    if (type === 0) {
      // Stored: from the next byte, its length and that length's complement.
      bitCount = 0;
      if (pos + 4 > input.length) throw new ZipError('truncated');
      const len = input[pos]! | (input[pos + 1]! << 8);
      pos += 4;
      if (pos + len > input.length) throw new ZipError('truncated');
      ensure(len);
      out.set(input.subarray(pos, pos + len), length);
      length += len;
      pos += len;
    } else if (type === 1) {
      const trees = fixedTrees();
      block(trees.lit, trees.dist);
    } else if (type === 2) {
      const hlit = bits(5) + 257;
      const hdist = bits(5) + 1;
      const hclen = bits(4) + 4;
      const codeLengths = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) codeLengths[CODE_ORDER[i]!] = bits(3);
      const codeTree = buildTree(codeLengths, 0, 19);
      const lengths = new Uint8Array(hlit + hdist);
      for (let i = 0; i < hlit + hdist; ) {
        const symbol = decode(codeTree);
        if (symbol < 16) lengths[i++] = symbol;
        else {
          const [repeat, value] = symbol === 16 ? [3 + bits(2), i > 0 ? lengths[i - 1]! : -1] : symbol === 17 ? [3 + bits(3), 0] : [11 + bits(7), 0];
          if (value < 0 || i + repeat > hlit + hdist) throw new ZipError('bad lengths');
          lengths.fill(value, i, i + repeat);
          i += repeat;
        }
      }
      block(buildTree(lengths, 0, hlit), buildTree(lengths, hlit, hdist));
    } else throw new ZipError('bad block');
  }
  return out.slice(0, length);
}
