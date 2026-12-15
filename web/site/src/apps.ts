/**
 * The apps as the website shows them, in the suite's order: each one's ink (the seed of its colour
 * roles, fitted like a colour a person picks in Réglages), the giant form behind its phone, the
 * cut-paper pieces of its world lying around it, the glyphs of its three points. The words are in
 * `copy.ts`; names, anchors and paths come from the suite's registry.
 *
 * One sign per drawing: the form and the pieces of an app never show the same thing twice.
 */
import { APPS, type AppId } from '@unlease/core/apps';
import { PALETTE_COLORS, markColors, primaryRoles } from '@unlease/design/appearance';
import { MARK_CALENDAR, MARK_CARD, MARK_CLOCK, MARK_CONTACT, MARK_PAGE, MARK_RADAR, MARK_SPORT, MARK_TASKS } from '@unlease/design/mark';

import { WEB_PATHS } from '../../build/paths';
import { bar, inGlyph, sheet, type GlyphName } from './art';

export const PAPER = '#F2EAD5';
export const INK = '#201E1D';
export const NIGHT_INK = '#1A1817';

/** The words a piece carries, which change with the language. */
export interface PieceWords {
  readonly fresh: string;
}

/** A cut-paper piece: its own drawing, and where it lies around the phone (in % of the scene). */
export interface Piece {
  readonly box: readonly [width: number, height: number];
  readonly art: (words: PieceWords) => string;
  /** Drawn over the piece and never filtered: what moves inside it. */
  readonly live?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly turn: number;
  /** In front of the phone. */
  readonly front?: boolean;
  /** How far it travels with the pointer and the scroll: 1 (far) to 4 (near). */
  readonly depth: 1 | 2 | 3 | 4;
}

export interface SiteApp {
  readonly id: AppId;
  /** Its anchor on the page and the name of its rules: the suite's slug. */
  readonly key: string;
  readonly name: string;
  /** Its path in the demo and the name of its screens. */
  readonly path: string;
  readonly mark: string;
  readonly seed: string;
  /** The accent the app wears in its screens. */
  readonly accent: string;
  /** The ground the app wears in its screens: one of the suite's presets. */
  readonly ground: string;
  /** The second ink of its pieces: another app's colour. */
  readonly pop: string;
  readonly points: readonly [GlyphName, GlyphName, GlyphName];
  /** The giant form behind everything, on a 400 grid, and how it sits (size and offsets in % of the scene). */
  readonly form: string;
  readonly formAt: { readonly size: number; readonly x: number; readonly y: number };
  readonly pieces: readonly [Piece, Piece, Piece];
  /** The piece its card of the opening shows. */
  readonly cardPiece: 0 | 1 | 2;
}

const CORAL = '#EE8272';
const APRICOT = '#F4A24E';
const SEEDS = { green: PALETTE_COLORS.carnet.primary, blue: PALETTE_COLORS.myrtille.primary, teal: PALETTE_COLORS.sarcelle.primary, lilac: PALETTE_COLORS.glycine.primary, pink: PALETTE_COLORS.pivoine.primary, yellow: PALETTE_COLORS.mimosa.primary } as const;

const around = (cx: number, cy: number, radius: number, degrees: number): string => `${Math.round(cx + radius * Math.cos((degrees * Math.PI) / 180))} ${Math.round(cy + radius * Math.sin((degrees * Math.PI) / 180))}`;
/** A week of days on an arc, today the large one. */
const WEEK = [0, 1, 2, 3, 4, 5, 6].map(day => `<circle class="${day === 3 ? 'a' : 'b'} dot n${day}" cx="${around(420, 440, 360, 200 + day * 11).split(' ')[0]}" cy="${around(420, 440, 360, 200 + day * 11).split(' ')[1]}" r="${day === 3 ? 50 : 24}"/>`).join('');
/** The sun's rays, twelve round the disc. */
const RAYS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map(degrees => `M${around(200, 200, 150, degrees)}L${around(200, 200, 184, degrees)}`).join('');

const checkRow = (row: number, done: boolean, width: number): string =>
  `${done ? `<rect class="a" x="26" y="${74 + row * 52}" width="30" height="30" rx="9"/><path class="sp" stroke-width="5.5" d="M33 ${90 + row * 52}l6 6 10-12"/>` : `<rect class="nk" stroke-width="5" x="28.5" y="${76.5 + row * 52}" width="25" height="25" rx="7"/>`}${bar(done ? 'k o2' : 'k o5', 70, 83 + row * 52, width)}`;

const app = (id: AppId, rest: Omit<SiteApp, 'id' | 'key' | 'name' | 'path'>): SiteApp => ({ id, key: APPS[id].slug, name: APPS[id].name, path: WEB_PATHS[id], ...rest });

export const SITE_APPS: readonly SiteApp[] = [
  app('notes', {
    mark: MARK_CARD, seed: SEEDS.green, accent: PALETTE_COLORS.carnet.accent, ground: 'carnet', pop: CORAL, points: ['link', 'trendDown', 'draw'], cardPiece: 0,
    form: `<path class="a" d="M84 370C30 212 144 64 360 36C384 226 272 356 84 370Z"/><path class="sf" stroke-width="13" d="M104 350C160 246 244 138 338 60M168 252L132 190M222 184L196 124M178 250L250 258M236 178L306 180"/><path class="sa" stroke-width="24" d="M88 366C72 378 56 384 36 386"/>`,
    formAt: { size: 150, x: 32, y: 26 },
    pieces: [
      { box: [200, 240], x: -18, y: 8, width: 42, turn: -9, depth: 2, art: () => `${sheet(200, 240, 28)}${bar('a', 26, 30, 96, 18)}<rect class="a" x="26" y="74" width="24" height="24" rx="7"/><path class="sp" stroke-width="5" d="M32 87l5 5 8-10"/>${bar('k o3', 62, 80, 104)}<rect class="nk" stroke-width="5" x="28.5" y="114.5" width="19" height="19" rx="5"/>${bar('k o3', 62, 118, 84)}<rect class="nk" stroke-width="5" x="28.5" y="152.5" width="19" height="19" rx="5"/>${bar('k o3', 62, 156, 112)}${bar('b', 26, 196, 70, 20)}` },
      { box: [170, 150], x: 76, y: 4, width: 32, turn: 9, depth: 1, art: () => `<rect class="pop" width="170" height="150" rx="26"/>${bar('k o5', 24, 28, 84, 14)}${bar('k o3', 24, 60, 120, 10)}${bar('k o3', 24, 82, 96, 10)}${bar('k o3', 24, 104, 108, 10)}` },
      { box: [250, 92], x: -18, y: 72, width: 52, turn: -4, depth: 4, front: true, art: () => `${sheet(250, 92, 24)}<rect class="b" x="14" y="14" width="64" height="64" rx="15"/>${inGlyph('link', 28, 28, 36, 'ga')}${bar('a', 94, 24, 112, 14)}${bar('k o3', 94, 50, 70, 10)}<rect class="pop" x="176" y="44" width="56" height="24" rx="12"/>` },
    ],
  }),
  app('pages', {
    mark: MARK_PAGE, seed: SEEDS.blue, accent: PALETTE_COLORS.myrtille.accent, ground: 'brume', pop: APRICOT, points: ['table', 'mention', 'restore'], cardPiece: 0,
    form: `<path class="sa draw" pathLength="1" stroke-width="46" stroke-linejoin="round" d="M24 318C70 150 138 150 166 262C192 366 250 344 266 216C282 96 352 108 384 214"/><circle class="b" cx="352" cy="320" r="30"/>`,
    formAt: { size: 150, x: 30, y: 18 },
    pieces: [
      { box: [200, 250], x: -18, y: 6, width: 40, turn: -8, depth: 2, art: () => `${sheet(200, 250, 26)}${bar('a', 26, 30, 88, 20)}<rect class="pop" x="20" y="72" width="118" height="26" rx="8"/>${bar('k o3', 26, 79, 104)}${bar('k o3', 26, 112, 148)}${bar('k o3', 26, 136, 128)}${bar('k o3', 26, 160, 140)}${bar('a o5', 26, 196, 60, 14)}${bar('k o3', 26, 222, 120)}` },
      { box: [110, 110], x: 72, y: 8, width: 22, turn: 10, depth: 3, front: true, art: () => `<circle class="pop" cx="55" cy="55" r="55"/>${inGlyph('mention', 19, 19, 72, 'gk')}` },
      { box: [240, 132], x: -16, y: 74, width: 50, turn: 4, depth: 4, front: true, art: () => `${sheet(240, 132, 22)}<path class="a" d="M0 22a22 22 0 0 1 22-22h196a22 22 0 0 1 22 22v20H0Z"/><path class="sk o2" stroke-width="4" d="M82 42v90M160 42v90M0 87h240"/>${bar('k o3', 16, 58, 50, 10)}<rect class="pop" x="96" y="54" width="48" height="20" rx="10"/>${bar('k o3', 174, 58, 44, 10)}${bar('k o3', 16, 104, 40, 10)}<rect class="b" x="96" y="99" width="40" height="20" rx="10"/>${bar('k o3', 174, 104, 52, 10)}` },
    ],
  }),
  app('calendar', {
    mark: MARK_CALENDAR, seed: CORAL, accent: PALETTE_COLORS.pivoine.accent, ground: 'aube', pop: SEEDS.teal, points: ['calendar', 'cake', 'refresh'], cardPiece: 0,
    form: WEEK,
    formAt: { size: 150, x: 30, y: 10 },
    pieces: [
      { box: [230, 230], x: -18, y: 8, width: 46, turn: -7, depth: 2, art: () => `${sheet(230, 230, 32)}<path class="a" d="M0 32a32 32 0 0 1 32-32h166a32 32 0 0 1 32 32v28H0Z"/><rect class="k" x="56" y="-14" width="16" height="44" rx="8"/><rect class="k" x="158" y="-14" width="16" height="44" rx="8"/>${[0, 1, 2, 3].flatMap(column => [0, 1, 2].map(row => `<circle class="${column === 1 && row === 1 ? 'pop' : 'a o3'}" cx="${40 + column * 50}" cy="${96 + row * 46}" r="${column === 1 && row === 1 ? 19 : 12}"/>`)).join('')}` },
      { box: [130, 130], x: 72, y: 6, width: 26, turn: 9, depth: 3, front: true, art: () => `<rect class="pop" width="130" height="130" rx="38"/><text class="k" x="65" y="89" text-anchor="middle" font-size="68" font-weight="700" letter-spacing="-2">10</text>` },
      { box: [100, 100], x: -8, y: 76, width: 20, turn: -10, depth: 4, front: true, art: () => `<circle class="p" cx="50" cy="50" r="50"/>${inGlyph('bell', 20, 20, 60, 'gk')}` },
    ],
  }),
  app('contacts', {
    mark: MARK_CONTACT, seed: SEEDS.teal, accent: PALETTE_COLORS.sarcelle.accent, ground: 'lagon', pop: SEEDS.pink, points: ['download', 'phoneCall', 'key'], cardPiece: 2,
    form: `<circle class="b" cx="118" cy="146" r="60"/><path class="b" d="M14 372C14 290 60 240 118 240C176 240 222 290 222 372Q222 392 202 392H34Q14 392 14 372Z"/><circle class="a" cx="250" cy="126" r="82"/><path class="a" d="M102 376C102 288 168 234 250 234C332 234 398 288 398 376Q398 396 378 396H122Q102 396 102 376Z"/>`,
    formAt: { size: 150, x: 32, y: 22 },
    pieces: [
      { box: [100, 100], x: -6, y: 12, width: 20, turn: 0, depth: 2, art: () => `<circle class="a" cx="50" cy="50" r="50"/>${inGlyph('phoneCall', 22, 22, 56, 'gp')}` },
      { box: [150, 126], x: 68, y: 6, width: 32, turn: 6, depth: 3, front: true, art: () => `<path class="pop" d="M30 0h90a30 30 0 0 1 30 30v40a30 30 0 0 1-30 30H68l-36 26v-26h-2a30 30 0 0 1-30-30V30A30 30 0 0 1 30 0Z"/><circle class="k" cx="46" cy="50" r="9"/><circle class="k" cx="75" cy="50" r="9"/><circle class="k" cx="104" cy="50" r="9"/>` },
      { box: [250, 150], x: -18, y: 70, width: 54, turn: -5, depth: 4, front: true, art: () => `${sheet(250, 150, 28)}<circle class="b" cx="58" cy="60" r="38"/><text class="k" x="58" y="72" text-anchor="middle" font-size="32" font-weight="700" letter-spacing="-1">LM</text>${bar('a', 112, 36, 104, 16)}${bar('k o3', 112, 64, 84, 10)}${bar('k o3', 24, 116, 150, 10)}<rect class="pop" x="190" y="108" width="40" height="26" rx="13"/>` },
    ],
  }),
  app('clock', {
    mark: MARK_CLOCK, seed: APRICOT, accent: PALETTE_COLORS.mimosa.accent, ground: 'creme', pop: SEEDS.blue, points: ['alarm', 'sun', 'timer'], cardPiece: 2,
    form: `<circle class="a" cx="200" cy="200" r="108"/><path class="sa rays" stroke-width="26" d="${RAYS}"/>`,
    formAt: { size: 150, x: 34, y: 6 },
    pieces: [
      { box: [190, 100], x: -18, y: 12, width: 40, turn: 0, depth: 1, art: () => `<path class="p" d="M44 100a34 34 0 0 1-4-68a48 48 0 0 1 92-10a39 39 0 0 1 24 78Z"/>` },
      { box: [110, 110], x: 76, y: 4, width: 22, turn: 12, depth: 2, front: true, art: () => `<path class="pop" d="M78 6a50 50 0 1 0 26 80A44 44 0 0 1 78 6Z"/>` },
      {
        box: [240, 250], x: -18, y: 58, width: 50, turn: -7, depth: 4, front: true,
        art: () => `<circle class="a" cx="58" cy="46" r="36"/><circle class="a" cx="182" cy="46" r="36"/><path class="sa" stroke-width="20" d="M62 224l-14 20M178 224l14 20"/><circle class="a" cx="120" cy="142" r="104"/><circle class="p" cx="120" cy="142" r="80"/><path class="sk" stroke-width="8" d="M120 72v12M120 200v12M50 142h12M178 142h12"/>`,
        live: `<path class="hand hour" stroke-width="13" d="M120 142V98"/><path class="hand minute" stroke-width="9" d="M120 142V80"/><circle class="pop" cx="120" cy="142" r="11"/>`,
      },
    ],
  }),
  app('radar', {
    mark: MARK_RADAR, seed: SEEDS.lilac, accent: PALETTE_COLORS.glycine.accent, ground: 'lilas', pop: SEEDS.green, points: ['newspaper', 'globe', 'key'], cardPiece: 0,
    form: `<circle class="b" cx="70" cy="330" r="46"/>${[110, 200, 290].map((radius, wave) => `<path class="sa wave w${wave}" stroke-width="48" d="M70 ${330 - radius}A${radius} ${radius} 0 0 1 ${70 + radius} 330"/>`).join('')}`,
    formAt: { size: 150, x: 34, y: 14 },
    pieces: [
      { box: [210, 250], x: -18, y: 6, width: 42, turn: -8, depth: 2, art: () => `${sheet(210, 250, 26)}${bar('a', 26, 30, 116, 20)}${bar('k o3', 26, 68, 156)}${bar('k o3', 26, 92, 132)}${bar('k o3', 26, 116, 148)}<rect class="b" x="26" y="146" width="158" height="76" rx="16"/><circle class="a" cx="64" cy="184" r="18"/>` },
      { box: [150, 66], x: 70, y: 10, width: 30, turn: 7, depth: 3, front: true, art: () => `<rect class="p" width="66" height="66" rx="20"/><rect class="pop" x="84" width="66" height="66" rx="20"/><text class="k" x="33" y="47" text-anchor="middle" font-size="38" font-weight="700">1</text><text class="k" x="117" y="47" text-anchor="middle" font-size="38" font-weight="700">2</text>` },
      { box: [150, 70], x: -12, y: 78, width: 30, turn: -7, depth: 4, front: true, art: words => `<rect class="pop" width="150" height="70" rx="35"/><text class="k" x="75" y="${words.fresh.length > 4 ? 45 : 48}" text-anchor="middle" font-size="${words.fresh.length > 4 ? 28 : 38}" font-weight="700" letter-spacing="-1">${words.fresh}</text>` },
    ],
  }),
  app('tasks', {
    mark: MARK_TASKS, seed: SEEDS.pink, accent: PALETTE_COLORS.pivoine.accent, ground: 'rose', pop: SEEDS.teal, points: ['sun', 'moon', 'recycle'], cardPiece: 0,
    form: `<rect class="b" x="40" y="60" width="150" height="150" rx="44" transform="rotate(-8 115 135)"/><path class="sa draw" pathLength="1" stroke-width="66" stroke-linejoin="round" d="M70 232l92 92L356 96"/>`,
    formAt: { size: 150, x: 34, y: 18 },
    pieces: [
      { box: [220, 240], x: -18, y: 6, width: 44, turn: -6, depth: 2, art: () => `${sheet(220, 240, 28)}${bar('a', 26, 28, 84, 18)}${checkRow(0, true, 118)}${checkRow(1, true, 92)}${checkRow(2, false, 126)}` },
      { box: [120, 120], x: 72, y: 6, width: 24, turn: 10, depth: 3, front: true, art: () => `<rect class="pop" width="120" height="120" rx="36"/>${inGlyph('refresh', 24, 24, 72, 'gk')}` },
      { box: [100, 100], x: -8, y: 76, width: 20, turn: 0, depth: 4, front: true, art: () => `<path class="p" d="M50 0c6 30 14 38 50 50-36 12-44 20-50 50-6-30-14-38-50-50 36-12 44-20 50-50Z"/>` },
    ],
  }),
  app('sport', {
    mark: MARK_SPORT, seed: SEEDS.yellow, accent: PALETTE_COLORS.mousse.accent, ground: 'sorbet', pop: SEEDS.lilac, points: ['dumbbell', 'restore', 'trophy'], cardPiece: 0,
    // Weeks of sessions climbing, the line of the progress drawing itself over them.
    form: `<rect class="b" x="40" y="236" width="84" height="124" rx="30"/><rect class="b" x="158" y="166" width="84" height="194" rx="30"/><rect class="b" x="276" y="92" width="84" height="268" rx="30"/><path class="sa draw" pathLength="1" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" d="M60 196L200 120L338 48"/>`,
    formAt: { size: 150, x: 34, y: 16 },
    pieces: [
      // The set to do: its weight and reps between « − » and « + ».
      { box: [220, 200], x: -18, y: 8, width: 44, turn: -6, depth: 2, art: () => `${sheet(220, 200, 28)}${bar('a', 26, 28, 96, 18)}${[0, 1].map(row => `<rect class="b" x="26" y="${66 + row * 60}" width="168" height="46" rx="16"/><circle class="a" cx="49" cy="${89 + row * 60}" r="17"/><circle class="a" cx="171" cy="${89 + row * 60}" r="17"/><text class="k" x="110" y="${100 + row * 60}" text-anchor="middle" font-size="30" font-weight="700">${row === 0 ? '65' : '10'}</text>`).join('')}` },
      // The rest counted down between sets.
      { box: [170, 74], x: 72, y: 8, width: 32, turn: 7, depth: 3, front: true, art: () => `<rect class="pop" width="170" height="74" rx="37"/>${inGlyph('timer', 20, 19, 36, 'gk')}<text class="k" x="108" y="51" text-anchor="middle" font-size="36" font-weight="700" letter-spacing="-1">1:30</text>` },
      // A record set.
      { box: [110, 140], x: -10, y: 74, width: 22, turn: -4, depth: 4, front: true, art: () => `<path class="pop" d="M28 0h22l14 52H44ZM60 0h22L66 52H46Z"/><circle class="a" cx="55" cy="88" r="50"/>${inGlyph('trophy', 31, 64, 48, 'gp')}` },
    ],
  }),
];

export interface Inks {
  /** The mark's own deep tone: the tile of the app's icon. */
  readonly tile: string;
  readonly light: { readonly field: string; readonly a: string; readonly b: string; readonly chip: string; readonly onChip: string; readonly logo: string };
  readonly dark: { readonly field: string; readonly a: string; readonly b: string; readonly chip: string; readonly onChip: string; readonly logo: string };
}

/** An app's colours on the site, by day and at night: the roles the suite fits from its seed. */
export function inks(seed: string): Inks {
  const day = primaryRoles(seed, 'light');
  const night = primaryRoles(seed, 'dark');
  const tile = markColors(seed).tile;
  return {
    tile,
    light: { field: day.leaf, a: tile, b: day.actionContainer, chip: PAPER, onChip: INK, logo: tile },
    dark: {
      field: night.actionContainer,
      a: `color-mix(in oklab, ${night.leaf} 78%, ${night.actionContainer})`,
      b: `color-mix(in oklab, ${night.leaf} 26%, ${night.actionContainer})`,
      chip: night.leaf,
      onChip: NIGHT_INK,
      logo: tile,
    },
  };
}
