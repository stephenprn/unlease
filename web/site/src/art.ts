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

/** The suite's sign: half a link on each side of a break, facing each other, drawn on the tile's middle line. */
const SIGN = { height: 30, stroke: 9, gap: 9, reach: 36 } as const;
const R = SIGN.height / 2;
const LEFT = `M${50 - SIGN.gap} ${50 - R}H${50 - SIGN.reach + R}a${R} ${R} 0 0 0 0 ${SIGN.height}H${50 - SIGN.gap}`;
const RIGHT = `M${50 + SIGN.gap} ${50 - R}H${50 + SIGN.reach - R}a${R} ${R} 0 0 1 0 ${SIGN.height}H${50 + SIGN.gap}`;
const CHAIN = `fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="${SIGN.stroke}"`;

/**
 * The suite's sign: a chain broken in two, half a link on each side, in paper on a tile like every
 * app's icon. The tile takes the deep ink of the app in view (`--logo`), never black; the halves
 * part once as the page opens.
 */
export const logo = (): string =>
  `<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"><rect class="logo-tile" width="100" height="100" rx="30"/><g class="logo-chain" ${CHAIN}><path class="logo-l" d="${LEFT}"/><path class="logo-r" d="${RIGHT}"/></g></svg>`;

/** The sign as a file of its own (the tab's icon), in the colours given. */
export const logoFile = (tile: string, sign: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="30" fill="${tile}"/><g ${CHAIN} stroke="${sign}"><path d="${LEFT}"/><path d="${RIGHT}"/></g></svg>\n`;
