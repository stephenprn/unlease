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

/**
 * The suite's sign: a loose chain across the tile, rising a little to the right. Each outer link
 * enters at its own height and angle, cut by the tile's edges so about half of it shows; between
 * them a slimmer link has given way, its halves hanging from their hooks by different amounts, two
 * uneven rays off the break. Nothing mirrors: a chain that has just snapped is never symmetric.
 */
const LINK = { length: 52, height: 34, stroke: 7.5, middle: 24 } as const;
const OUTER_LEFT = { y: 53, angle: -4 } as const;
const OUTER_RIGHT = { y: 48, angle: -6 } as const;
/** Where the middle link broke, and half its gap. */
const BREAK = { x: 52, gap: 7 } as const;
const tan = (degrees: number): number => Math.tan((degrees * Math.PI) / 180);
const round = (value: number): number => Math.round(value * 100) / 100;
/** Each half loops through its outer link's end there, and hangs from it by `droop` degrees. */
export const HOOKS = {
  left: { x: 24, y: round(OUTER_LEFT.y + 24 * tan(OUTER_LEFT.angle)), droop: 19 },
  right: { x: 76, y: round(OUTER_RIGHT.y - 24 * tan(OUTER_RIGHT.angle)), droop: -6 },
} as const;
const R = LINK.height / 2;
const r = LINK.middle / 2;
const outer = (x: number, at: { y: number; angle: number }): string =>
  `<rect x="${x - LINK.length / 2}" y="${at.y - R}" width="${LINK.length}" height="${LINK.height}" rx="${R}" transform="rotate(${at.angle} ${x} ${at.y})"/>`;
/** The outer links, cut by the edges of the drawing (the tile is square there). */
const OUTER = outer(0, OUTER_LEFT) + outer(100, OUTER_RIGHT);
const LEFT = `M${BREAK.x - BREAK.gap} ${HOOKS.left.y - r}H${HOOKS.left.x + r - 4}a${r} ${r} 0 0 0 0 ${LINK.middle}H${BREAK.x - BREAK.gap}`;
const RIGHT = `M${BREAK.x + BREAK.gap} ${HOOKS.right.y - r}H${HOOKS.right.x - r + 4}a${r} ${r} 0 0 1 0 ${LINK.middle}H${BREAK.x + BREAK.gap}`;
const CHAIN = `fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="${LINK.stroke}"`;
/** Two uneven rays off the break. */
const ray = (degrees: number, from: number, to: number): string => {
  const angle = (degrees * Math.PI) / 180;
  const y = (HOOKS.left.y + HOOKS.right.y) / 2;
  const at = (distance: number): string => `${round(BREAK.x + distance * Math.cos(angle))} ${round(y + distance * Math.sin(angle))}`;
  return `M${at(from)}L${at(to)}`;
};
const RAYS = ray(-100, 21, 30) + ray(-60, 22, 27);
const sparks = (cls: string): string => `<path${cls ? ` class="${cls}"` : ''} stroke-width="4.5" d="${RAYS}"/>`;

/**
 * The suite's sign: a chain whose middle link gives way, in paper on a tile like every app's icon.
 * The tile takes the deep ink of the app in view (`--logo`), never black; the broken link's halves
 * part once as the page opens.
 */
export const logo = (): string =>
  `<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"><rect class="logo-tile" width="100" height="100" rx="30"/><g class="logo-chain" ${CHAIN}>${OUTER}<path class="logo-l" d="${LEFT}"/><path class="logo-r" d="${RIGHT}"/>${sparks('logo-spark')}</g></svg>`;

/** The sign as a file of its own (the tab's icon), in the colours given. */
export const logoFile = (tile: string, sign: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="30" fill="${tile}"/><g ${CHAIN} stroke="${sign}">${OUTER}<path transform="rotate(${HOOKS.left.droop} ${HOOKS.left.x} ${HOOKS.left.y})" d="${LEFT}"/><path transform="rotate(${HOOKS.right.droop} ${HOOKS.right.x} ${HOOKS.right.y})" d="${RIGHT}"/>${sparks('')}</g></svg>\n`;
