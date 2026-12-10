/**
 * What the website draws with: the suite's own glyphs (Onde) and the subject cut out of each app's
 * mark, on the site's own forms. Every drawing is inline SVG whose shapes take their ink from
 * classes (`a` the app's deep tone, `b` its pale one, `p` paper, `k` ink, `pop` a second ink, `f` the
 * ground showing through; `s*` the same as strokes), so one drawing serves both themes and every
 * place it is shown. No drawing is filtered: a filter is drawn again whenever something near it
 * moves, which no phone keeps up with; the grain the stylesheet lays on them is a picture
 * (`scripts/site-textures.mjs`).
 */
import { GLYPHS, GLYPH_STROKE } from '@unlease/design/glyphs';

export type GlyphName = keyof typeof GLYPHS;

function glyphPaths(name: GlyphName): string {
  const form = GLYPHS[name].line;
  const stroke = form.stroke ? `<path d="${form.stroke}" fill="none" stroke="currentColor" stroke-width="${GLYPH_STROKE}" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  const fill = form.fill ? `<path d="${form.fill}" fill="currentColor" fill-rule="evenodd"/>` : '';
  return stroke + fill;
}

export const glyph = (name: GlyphName): string => `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">${glyphPaths(name)}</svg>`;

/** A glyph inside a drawing, `size` wide at (x, y), in the ink its class names. */
export const inGlyph = (name: GlyphName, x: number, y: number, size: number, ink: string): string => `<g class="${ink}" transform="translate(${x} ${y}) scale(${size / 24})">${glyphPaths(name)}</g>`;

export const bar = (ink: string, x: number, y: number, width: number, height = 12): string => `<rect class="${ink}" x="${x}" y="${y}" width="${width}" height="${height}" rx="${height / 2}"/>`;

export const sheet = (width: number, height: number, radius = 26): string => `<rect class="p" width="${width}" height="${height}" rx="${radius}"/>`;

/** The subject cut out of a mark's card (everything after the card's own outline): an app's sign. */
export const subject = (mark: string): string => mark.split(/(?=M)/).slice(1).join('');

/** The suite's sign, drawn along a line through the tile's centre: each half is a flat link and half of the middle one, seen edge on. */
const SIGN = { angle: -42, gap: 6, at: 12, length: 36, height: 24, stroke: 7.5, tilt: 8, into: 10 } as const;
const half = (): string =>
  `<g transform="rotate(${SIGN.tilt} ${SIGN.gap} 0)"><rect x="${SIGN.at}" y="${-SIGN.height / 2}" width="${SIGN.length}" height="${SIGN.height}" rx="${SIGN.height / 2}"/><path d="M${SIGN.gap} 0H${SIGN.at + SIGN.into}"/></g>`;
const SPARKS = 'M0 -11v-8M-8 -9l-5 -5M8 -9l5 -5';
const CHAIN = `transform="translate(50 50) rotate(${SIGN.angle})" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="${SIGN.stroke}"`;

/**
 * The suite's sign: a chain on a tile, its middle link giving way between two whole ones, every link
 * inside the tile. The tile takes the ink of the app in view (`--logo`), never black; the page plays
 * the break once as it opens.
 */
export const logo = (): string =>
  `<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"><rect class="logo-tile" width="100" height="100" rx="30"/><g class="logo-chain" ${CHAIN}><g class="logo-l"><g transform="scale(-1 1)">${half()}</g></g><g class="logo-r">${half()}</g><path class="logo-spark" stroke-width="${SIGN.stroke * 0.75}" d="${SPARKS}"/></g></svg>`;

/** The sign as a file of its own (the tab's icon), in the colours given. */
export const logoFile = (tile: string, sign: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="30" fill="${tile}"/><g ${CHAIN} stroke="${sign}"><g transform="scale(-1 1)">${half()}</g>${half()}<path stroke-width="${SIGN.stroke * 0.75}" d="${SPARKS}"/></g></svg>\n`;
