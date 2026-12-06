/**
 * Drafts Tasks' mark for packages/design/src/mark.ts (`MARK_TASKS`): the mark's beige card, the
 * same uneven corners and the same small turn, with a tick cut out of it (even-odd), so the pebble
 * shows through: a short stroke down and a long one up, round at their ends and at their elbow, the
 * sign everyone reads as done. The stroke is as wide as Clock's ring and Radar's waves, so the marks
 * weigh the same. Carnet's card holds a leaf, Radar's what comes in; Tasks' card holds what is done.
 *
 *   node tools/icons/draft_tasks_mark.mjs
 */
import { card, f, place } from './markShapes.mjs';

// On the 100 grid of the visible tile, where the mark's card sits (centre 50, 52, turned -6°).
const AT = { x: 50, y: 52, degrees: -6 };
const CARD = { w: 58, h: 66, corners: [0.3, 0.2, 0.34, 0.24].map(k => f(k * 58)) };
/** The tick's three points, from the card's centre: the short stroke's start, the elbow, the long one's end. */
const START = { x: -13, y: 1 };
const ELBOW = { x: -4, y: 11 };
const END = { x: 14, y: -11 };
/** The stroke's width: Clock's ring's. */
const WIDTH = 5.2;

const body = place(card(CARD.w, CARD.h, CARD.corners), AT);
// One outline for the tick, round at both ends and at its elbow: two strokes would overlap there, and
// even-odd would cut the overlap back out.
const h = WIDTH / 2;
const down = { x: ELBOW.x - START.x, y: ELBOW.y - START.y };
const up = { x: END.x - ELBOW.x, y: END.y - ELBOW.y };
const unit = v => {
  const l = Math.hypot(v.x, v.y);
  return { x: v.x / l, y: v.y / l };
};
const d = unit(down);
const u = unit(up);
// Normals on the tick's outer (lower) side and inner (upper) side.
const nd = { x: -d.y * h, y: d.x * h };
const nu = { x: -u.y * h, y: u.x * h };
// The inner corner: where the two strokes' upper edges meet.
const p1 = { x: START.x - nd.x, y: START.y - nd.y };
const p2 = { x: END.x - nu.x, y: END.y - nu.y };
const det = d.x * u.y - d.y * u.x;
const s = ((p2.x - p1.x) * u.y - (p2.y - p1.y) * u.x) / det;
const inner = { x: p1.x + d.x * s, y: p1.y + d.y * s };
const tick =
  `M${f(START.x - nd.x)} ${f(START.y - nd.y)}` +
  `A${h} ${h} 0 0 0 ${f(START.x + nd.x)} ${f(START.y + nd.y)}` +
  `L${f(ELBOW.x + nd.x)} ${f(ELBOW.y + nd.y)}` +
  `A${h} ${h} 0 0 0 ${f(ELBOW.x + nu.x)} ${f(ELBOW.y + nu.y)}` +
  `L${f(END.x + nu.x)} ${f(END.y + nu.y)}` +
  `A${h} ${h} 0 0 0 ${f(END.x - nu.x)} ${f(END.y - nu.y)}` +
  `L${f(inner.x)} ${f(inner.y)}Z`;

console.log(`export const MARK_TASKS =\n  '${body}${place(tick, AT)}';`);
