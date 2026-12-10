/**
 * What the website draws with: the suite's own glyphs (Onde) and the subject cut out of each app's
 * mark, on the site's own forms. Every drawing is inline SVG whose shapes take their ink from
 * classes (`a` the app's deep tone, `b` its pale one, `p` paper, `k` ink, `pop` a second ink, `f` the
 * ground showing through; `s*` the same as strokes), so one drawing serves both themes and every
 * place it is shown. Edges are hand-cut by the page's filters (`FILTERS`), named by attribute so a
 * strict content policy and every browser resolve them in the document.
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

const LINK_LEFT = '<rect x="7" y="41" width="28" height="22" rx="11"/><path d="M45 41h-4a11 11 0 0 0 0 22h4"/>';
const LINK_RIGHT = '<rect x="65" y="41" width="28" height="22" rx="11"/><path d="M55 41h4a11 11 0 0 1 0 22h-4"/>';
const SPARKS = 'M50 30v-10M41 32l-6-8M59 32l6-8';
const CHAIN = 'translate(50 54) scale(.9) translate(-50 -52)';

/**
 * The suite's sign: three links of a chain on a tile, the middle one giving way. The tile takes the
 * ink of the app in view (`--logo`), never black; the page plays the break once as it opens.
 */
export const logo = (filter = ''): string =>
  `<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"${filter ? ` filter="url(#${filter})"` : ''}><rect class="logo-tile" width="100" height="100" rx="30"/><g class="logo-chain" transform="${CHAIN}" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="7.6"><g class="logo-l">${LINK_LEFT}</g><g class="logo-r">${LINK_RIGHT}</g><path class="logo-spark" stroke-width="5.4" d="${SPARKS}"/></g></svg>`;

/** The sign as a file of its own (the tab's icon): the break already made, in the colours given. */
export const logoFile = (tile: string, sign: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="30" fill="${tile}"/><g transform="${CHAIN}" fill="none" stroke="${sign}" stroke-linecap="round" stroke-linejoin="round" stroke-width="7.6"><g transform="translate(-4 3) rotate(-15 21 52)">${LINK_LEFT}</g><g transform="translate(4 3) rotate(15 79 52)">${LINK_RIGHT}</g><path stroke-width="5.4" d="${SPARKS}"/></g></svg>\n`;

const dust = (id: string, seed: number, color: string): string =>
  `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="${seed}" result="noise"/><feComposite in="SourceAlpha" in2="noise" operator="arithmetic" k1="0" k2="1.5" k3="1" k4="-1.02" result="mix"/><feComponentTransfer in="mix" result="dots"><feFuncA type="linear" slope="18" intercept="-5"/></feComponentTransfer><feFlood flood-color="${color}" result="ink"/><feComposite in="ink" in2="dots" operator="in"/></filter>`;

/**
 * The page's filters and fades: `cut` (a slow wobble on every edge, and ink that misses the paper
 * here and there) for the giant forms, `cut-s` (the wobble alone, finer) for the pieces, the cards
 * and the sign, `dust-*` (a fade turned to grain) for the ground's shade and light.
 */
export const FILTERS = `<svg class="defs" width="0" height="0" aria-hidden="true">
<filter id="cut" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".009" numOctaves="2" seed="4" result="warp"/><feDisplacementMap in="SourceGraphic" in2="warp" scale="13" xChannelSelector="R" yChannelSelector="G" result="cut"/><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="7" result="noise"/><feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -11 8.1" result="ink"/><feComposite in="cut" in2="ink" operator="in"/></filter>
<filter id="cut-s" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".02" numOctaves="2" seed="11" result="warp"/><feDisplacementMap in="SourceGraphic" in2="warp" scale="6" xChannelSelector="R" yChannelSelector="G"/></filter>
${dust('dust-dark', 5, '#000')}
${dust('dust-light', 9, '#fff')}
<radialGradient id="fade-shade" cx="1.04" cy="1.08" r=".9"><stop offset="0" stop-opacity=".62"/><stop offset=".78" stop-opacity="0"/></radialGradient>
<radialGradient id="fade-light" cx="-.06" cy="-.1" r=".8"><stop offset="0" stop-opacity=".6"/><stop offset=".85" stop-opacity="0"/></radialGradient>
</svg>`;
