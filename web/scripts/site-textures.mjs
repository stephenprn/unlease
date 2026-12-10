/**
 * The website's two textures, as PNG bytes: masks the stylesheet lays on its drawings, in place of the
 * filters it once drew them with (a filter is drawn again whenever something near it moves; a picture
 * is drawn once). Both are 256 pixels square and tile without a seam; only their alpha counts.
 *  - `speck`: sparse grains, the riso dust of the ground's shade and light;
 *  - `tooth`: ink everywhere but where the paper shows through, here and there, on the giant forms.
 * Seeded, so every build writes the same bytes.
 */
import { crc32, deflateSync } from 'node:zlib';

const SIZE = 256;

/** A small seeded generator (mulberry32). */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
  return out;
}

/** A grey-and-alpha PNG, black, whose alpha is `alpha(x, y)` (0 to 255). */
function png(alpha) {
  const rows = Buffer.alloc(SIZE * (1 + SIZE * 2));
  for (let y = 0; y < SIZE; y++) {
    const row = y * (1 + SIZE * 2);
    for (let x = 0; x < SIZE; x++) rows[row + 1 + x * 2 + 1] = alpha(x, y);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(SIZE, 0);
  head.writeUInt32BE(SIZE, 4);
  head[8] = 8;
  head[9] = 4;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** A field of `0` or `1` per pixel, `1` with the odds given, in clumps of one to three pixels. */
function grains(seed, odds) {
  const random = seeded(seed);
  const field = new Uint8Array(SIZE * SIZE);
  const count = Math.round(SIZE * SIZE * odds);
  for (let made = 0; made < count; ) {
    const x = Math.floor(random() * SIZE);
    const y = Math.floor(random() * SIZE);
    const clump = random() < 0.7 ? 1 : random() < 0.6 ? 2 : 3;
    for (let at = 0; at < clump; at++) {
      const index = ((y + (at === 2 ? 1 : 0)) % SIZE) * SIZE + ((x + (at === 1 ? 1 : 0)) % SIZE);
      if (field[index] === 0) made++;
      field[index] = 1;
    }
  }
  return field;
}

export function textures() {
  const speck = grains(5, 0.34);
  const holes = grains(7, 0.07);
  return {
    speck: png((x, y) => (speck[y * SIZE + x] ? 255 : 0)),
    tooth: png((x, y) => (holes[y * SIZE + x] ? 0 : 255)),
  };
}
