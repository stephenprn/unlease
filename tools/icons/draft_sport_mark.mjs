/**
 * Drafts Sport's mark for packages/design/src/mark.ts (`MARK_SPORT`): the mark's beige card, the same
 * uneven corners and the same small turn, with a dumbbell cut out of it (even-odd), so the pebble shows
 * through: a grip as wide as Tasks' tick, and a pair of plates at each end, the inner one taller, all
 * of them rounded rectangles. The dumbbell is one outline, since even-odd would fill again where the
 * grip and the plates overlapped. Carnet's card holds a leaf, Tasks' what is done; Sport's card holds
 * the weight lifted.
 *
 *   node tools/icons/draft_sport_mark.mjs
 */
import { card, f, place } from './markShapes.mjs';

// On the 100 grid of the visible tile, where the mark's card sits (centre 50, 52, turned -6°).
const AT = { x: 50, y: 52, degrees: -6 };
const CARD = { w: 58, h: 66, corners: [0.3, 0.2, 0.34, 0.24].map(k => f(k * 58)) };
/** The grip's width: Tasks' tick's. */
const GRIP = 5.2;
/** From the card's centre outwards: where the grip meets the inner plate, and each plate's width, height and corner. */
const INNER = { from: 9.4, w: 5.6, h: 23, r: 2.2 };
const OUTER = { w: 4.4, h: 13.4, r: 1.9 };
/** The dumbbell sits a little above the card's middle, where the others' cut-outs weigh. */
const LIFT = -1;

/**
 * The right half's outline, from the grip's top edge round the plates to its bottom edge, then the
 * left half the same way mirrored: one closed path, its plates' corners round, the grip's square.
 */
function dumbbell() {
  const g = GRIP / 2;
  const x0 = INNER.from;
  const x1 = x0 + INNER.w;
  const x2 = x1 + OUTER.w;
  const hi = INNER.h / 2;
  const ho = OUTER.h / 2;
  const ri = INNER.r;
  const ro = OUTER.r;
  const y = v => f(v + LIFT);
  // The right half, clockwise on the screen, as [command, ...numbers] with x to be mirrored for the left.
  const right = [
    ['L', x0, -g],
    ['L', x0, -hi + ri],
    ['A', ri, x0 + ri, -hi],
    ['L', x1 - ri, -hi],
    ['A', ri, x1, -hi + ri],
    ['L', x1, -ho],
    ['L', x2 - ro, -ho],
    ['A', ro, x2, -ho + ro],
    ['L', x2, ho - ro],
    ['A', ro, x2 - ro, ho],
    ['L', x1, ho],
    ['L', x1, hi - ri],
    ['A', ri, x1 - ri, hi],
    ['L', x0 + ri, hi],
    ['A', ri, x0, hi - ri],
    ['L', x0, g],
  ];
  const draw = ([op, ...n], side) => (op === 'A' ? `A${n[0]} ${n[0]} 0 0 1 ${f(side * n[1])} ${y(n[2])}` : `L${f(side * n[0])} ${y(n[1])}`);
  // The left half: the right one turned half a turn about the centre keeps every arc's sweep.
  const left = right.map(([op, ...n]) => (op === 'A' ? [op, n[0], n[1], -n[2]] : [op, n[0], -n[1]]));
  return `M${f(-x0)} ${y(-g)}${right.map(step => draw(step, 1)).join('')}${left.map(step => draw(step, -1)).join('')}Z`;
}

const body = place(card(CARD.w, CARD.h, CARD.corners), AT);

console.log(`export const MARK_SPORT =\n  '${body}${place(dumbbell(), AT)}';`);
