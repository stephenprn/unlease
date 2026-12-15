/**
 * The empty-state pictures: a few cut-outs pinned around a sheet, as data so the phone and the
 * web draw the same collage. Pieces draw in order, back to front, on a 240 by 150 board; an
 * emblem's box is its 100 grid scaled to `size`, turned `rotate` degrees about its centre.
 */
import type { LineColor } from './colors';
import type { Cutout } from './sportEmblems';

/** A gouache, or the matcha of the leaf role. */
export type CollageInk = LineColor | 'leaf';

export type CollagePiece =
  | {
      readonly kind: 'emblem';
      readonly emblem: Cutout;
      readonly ink: CollageInk;
      readonly x: number;
      readonly y: number;
      readonly size: number;
      readonly rotate: number;
    }
  | {
      /** A note: a paper sheet with a few ink lines, the first one a title. */
      readonly kind: 'sheet';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly rotate: number;
      /** Its ink lines; none, a sheet turned over on its blank back. */
      readonly lines: number;
      /** A ticked box before the lines: a list. */
      readonly check?: boolean;
    };

export type CollageScene = 'notes' | 'reminders' | 'archive' | 'trash' | 'label' | 'welcome' | 'search' | 'radar' | 'tasks' | 'today' | 'history' | 'sport' | 'sessions' | 'progress';

export const COLLAGE_SIZE = { width: 240, height: 150 } as const;

const NOTES: readonly CollagePiece[] = [
  { kind: 'emblem', emblem: 'feuille', ink: 'leaf', x: 4, y: 10, size: 106, rotate: -16 },
  { kind: 'emblem', emblem: 'vague', ink: 'blue', x: 138, y: 70, size: 86, rotate: -4 },
  { kind: 'sheet', x: 80, y: 24, width: 90, height: 104, rotate: 5, lines: 3, check: true },
  { kind: 'emblem', emblem: 'etoile', ink: 'red', x: 174, y: 4, size: 52, rotate: 14 },
  { kind: 'emblem', emblem: 'soleil', ink: 'yellow', x: 22, y: 100, size: 40, rotate: 0 },
];

export const SCENES: Record<CollageScene, readonly CollagePiece[]> = {
  notes: NOTES,
  reminders: [
    { kind: 'emblem', emblem: 'lune', ink: 'yellow', x: 18, y: 14, size: 96, rotate: -10 },
    { kind: 'emblem', emblem: 'nuage', ink: 'lilac', x: 146, y: 86, size: 74, rotate: 0 },
    { kind: 'sheet', x: 92, y: 28, width: 88, height: 100, rotate: -4, lines: 2 },
    { kind: 'emblem', emblem: 'etoile', ink: 'sky', x: 178, y: 10, size: 34, rotate: 10 },
    { kind: 'emblem', emblem: 'etoile', ink: 'yellow', x: 204, y: 52, size: 22, rotate: -12 },
  ],
  archive: [
    { kind: 'emblem', emblem: 'galet', ink: 'green', x: 16, y: 70, size: 66, rotate: 0 },
    { kind: 'sheet', x: 70, y: 40, width: 88, height: 96, rotate: -8, lines: 2 },
    { kind: 'sheet', x: 90, y: 26, width: 88, height: 100, rotate: 4, lines: 3 },
    { kind: 'emblem', emblem: 'feuille', ink: 'leaf', x: 170, y: 28, size: 72, rotate: 22 },
  ],
  trash: [
    { kind: 'emblem', emblem: 'bac', ink: 'grey', x: 26, y: 26, size: 72, rotate: -12 },
    { kind: 'emblem', emblem: 'bac', ink: 'grey', x: 146, y: 64, size: 62, rotate: 18 },
    { kind: 'sheet', x: 84, y: 30, width: 80, height: 94, rotate: -6, lines: 2 },
    { kind: 'emblem', emblem: 'etoile', ink: 'red', x: 186, y: 12, size: 32, rotate: 0 },
  ],
  label: [
    { kind: 'emblem', emblem: 'trefle', ink: 'pink', x: 18, y: 20, size: 88, rotate: -10 },
    { kind: 'sheet', x: 92, y: 26, width: 90, height: 102, rotate: 4, lines: 3 },
    { kind: 'emblem', emblem: 'goutte', ink: 'sky', x: 178, y: 78, size: 52, rotate: 12 },
  ],
  welcome: NOTES,
  /** Tasks' empty list: a list ticked on its sheet, a leaf and a clover pinned beside it, a star for what matters. */
  tasks: [
    { kind: 'emblem', emblem: 'trefle', ink: 'green', x: 10, y: 24, size: 78, rotate: -14 },
    { kind: 'sheet', x: 76, y: 26, width: 92, height: 104, rotate: -4, lines: 3, check: true },
    { kind: 'emblem', emblem: 'feuille', ink: 'leaf', x: 168, y: 62, size: 66, rotate: 18 },
    { kind: 'emblem', emblem: 'etoile', ink: 'orange', x: 178, y: 6, size: 36, rotate: 10 },
  ],
  /** Tasks' day before it is planned: the sun coming up behind a blank sheet, a cloud passing. */
  today: [
    { kind: 'emblem', emblem: 'soleil', ink: 'yellow', x: 22, y: 8, size: 92, rotate: 0 },
    { kind: 'sheet', x: 86, y: 30, width: 88, height: 100, rotate: 5, lines: 2, check: true },
    { kind: 'emblem', emblem: 'nuage', ink: 'sky', x: 150, y: 86, size: 70, rotate: -4 },
    { kind: 'emblem', emblem: 'etoile', ink: 'red', x: 186, y: 10, size: 30, rotate: -10 },
  ],
  /** Tasks' days gone by: sheets in a pile under the evening's moon, a pebble kept. */
  history: [
    { kind: 'emblem', emblem: 'lune', ink: 'lilac', x: 14, y: 10, size: 80, rotate: -12 },
    { kind: 'sheet', x: 66, y: 40, width: 82, height: 96, rotate: -9, lines: 2 },
    { kind: 'sheet', x: 98, y: 24, width: 86, height: 104, rotate: 4, lines: 3, check: true },
    { kind: 'emblem', emblem: 'galet', ink: 'green', x: 184, y: 92, size: 44, rotate: 0 },
  ],
  /** Sport before a routine is made: a dumbbell and a kettlebell laid by a blank programme, a flame for the effort to come. */
  sport: [
    { kind: 'emblem', emblem: 'kettlebell', ink: 'lilac', x: 8, y: 30, size: 82, rotate: -10 },
    { kind: 'sheet', x: 80, y: 26, width: 88, height: 102, rotate: 4, lines: 3, check: true },
    { kind: 'emblem', emblem: 'haltere', ink: 'orange', x: 150, y: 74, size: 80, rotate: -16 },
    { kind: 'emblem', emblem: 'flamme', ink: 'red', x: 182, y: 4, size: 44, rotate: 8 },
  ],
  /** Sport's history before a session: a running shoe set down beside a sheet, the morning's sun, a drop of sweat. */
  sessions: [
    { kind: 'emblem', emblem: 'soleil', ink: 'yellow', x: 16, y: 6, size: 70, rotate: 0 },
    { kind: 'sheet', x: 72, y: 34, width: 86, height: 98, rotate: -6, lines: 2 },
    { kind: 'emblem', emblem: 'chaussure', ink: 'blue', x: 132, y: 70, size: 92, rotate: -8 },
    { kind: 'emblem', emblem: 'goutte', ink: 'sky', x: 192, y: 18, size: 30, rotate: 12 },
  ],
  /** An exercise before its progress shows: a mountain to climb behind a sheet, a flexed arm, a star for the record to come. */
  progress: [
    { kind: 'emblem', emblem: 'montagne', ink: 'green', x: 4, y: 26, size: 96, rotate: 0 },
    { kind: 'sheet', x: 88, y: 28, width: 86, height: 100, rotate: 5, lines: 3 },
    { kind: 'emblem', emblem: 'biceps', ink: 'orange', x: 164, y: 74, size: 70, rotate: -6 },
    { kind: 'emblem', emblem: 'etoile', ink: 'yellow', x: 186, y: 8, size: 32, rotate: 14 },
  ],
  /** Radar's subjects: two clippings laid askew, a wave for what comes in, a bird bringing the news, the morning's sun. */
  radar: [
    { kind: 'emblem', emblem: 'vague', ink: 'sky', x: 2, y: 12, size: 58, rotate: -12 },
    { kind: 'sheet', x: 48, y: 40, width: 80, height: 94, rotate: -8, lines: 3 },
    { kind: 'sheet', x: 102, y: 26, width: 84, height: 100, rotate: 5, lines: 2 },
    { kind: 'emblem', emblem: 'oiseau', ink: 'orange', x: 172, y: 4, size: 58, rotate: 10 },
    { kind: 'emblem', emblem: 'soleil', ink: 'yellow', x: 186, y: 100, size: 40, rotate: 0 },
  ],
  /**
   * An app's search with nothing found: sheets fanned as if leafed through, the front one turned
   * over on its blank back, a pebble's ring for the glass that looked.
   */
  search: [
    { kind: 'emblem', emblem: 'nuage', ink: 'lilac', x: 0, y: 2, size: 72, rotate: -8 },
    { kind: 'sheet', x: 26, y: 40, width: 76, height: 90, rotate: -17, lines: 2 },
    { kind: 'sheet', x: 70, y: 26, width: 80, height: 98, rotate: -4, lines: 3 },
    { kind: 'sheet', x: 120, y: 32, width: 76, height: 92, rotate: 11, lines: 0 },
    { kind: 'emblem', emblem: 'galet', ink: 'sky', x: 170, y: 88, size: 54, rotate: -6 },
    { kind: 'emblem', emblem: 'etoile', ink: 'yellow', x: 194, y: 6, size: 30, rotate: 12 },
  ],
};

// ── laying the collage down ────────────────────────────────────────────────

/** Each piece is laid this long after the one under it (drawing order), each in `COLLAGE_LAY` ms. */
export const COLLAGE_STAGGER = 70;
export const COLLAGE_LAY = 420;

/** How a cut-out is laid: from this far outside its place (board units), turned this many degrees more, from this scale. */
export const CUTOUT_LAY = { drift: 10, turn: 12, scale: 0.92 } as const;

/** A piece's box on the board, unturned: a sheet's own, an emblem's square. */
export function pieceBox(piece: CollagePiece): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  if (piece.kind === 'sheet') return { x: piece.x, y: piece.y, width: piece.width, height: piece.height };
  return { x: piece.x, y: piece.y, width: piece.size, height: piece.size };
}

/** Where a piece starts as it is laid: offset (board units), turned a little more, a touch smaller, and when. */
export interface PieceEntrance {
  readonly dx: number;
  readonly dy: number;
  /** Degrees added to its resting turn at the start. */
  readonly turn: number;
  /** Its scale at the start: never under 0.9, nothing grows from nothing. */
  readonly scale: number;
  readonly delay: number;
}

/**
 * How each piece of a scene is laid down, as a hand lays paper on a board: the cut-outs drift in
 * from just outside their place and turn into it; a sheet slides up a little from below and
 * settles from a steeper angle. In drawing order, the back first.
 */
export function collageEntrances(scene: CollageScene): PieceEntrance[] {
  const centre = { x: COLLAGE_SIZE.width / 2, y: COLLAGE_SIZE.height / 2 };
  return SCENES[scene].map((piece, index) => {
    const box = pieceBox(piece);
    const away = { x: box.x + box.width / 2 - centre.x, y: box.y + box.height / 2 - centre.y };
    const length = Math.hypot(away.x, away.y) || 1;
    const side = index % 2 === 0 ? -1 : 1;
    if (piece.kind === 'sheet') return { dx: (away.x / length) * 6, dy: 14, turn: side * 7, scale: 0.97, delay: index * COLLAGE_STAGGER };
    return { dx: (away.x / length) * CUTOUT_LAY.drift, dy: (away.y / length) * CUTOUT_LAY.drift, turn: side * CUTOUT_LAY.turn, scale: CUTOUT_LAY.scale, delay: index * COLLAGE_STAGGER };
  });
}

/**
 * A collection's ghost (the washed emblem behind its page's head) is laid as a cut-out, once each
 * time the page opens: from just beyond the corner it leaves by (up and to the right, in pixels),
 * upright, turning into its slant as it fades up to its wash, `COLLAGE_LAY` long.
 */
export const GHOST_ENTRANCE: PieceEntrance = {
  dx: CUTOUT_LAY.drift * Math.SQRT1_2,
  dy: -CUTOUT_LAY.drift * Math.SQRT1_2,
  turn: CUTOUT_LAY.turn,
  scale: CUTOUT_LAY.scale,
  delay: 0,
};
