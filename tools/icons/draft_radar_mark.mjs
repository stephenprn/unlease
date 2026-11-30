/**
 * Drafts Radar's mark for packages/design/src/mark.ts (`MARK_RADAR`): the mark's beige card, the
 * same uneven corners and the same small turn, with a signal cut out of it (even-odd), so the pebble
 * shows through: a dot low on the left and two waves spreading from it up and to the right, round at
 * their ends, the sign people read as news coming in. The cuts are as wide as Pages' lines and
 * Clock's ring, so the marks weigh the same. Carnet's card holds a leaf, Clock's the morning's
 * alarm; Radar's card holds what comes in.
 *
 *   node tools/icons/draft_radar_mark.mjs
 */
import { card, f, place } from './markShapes.mjs';

// On the 100 grid of the visible tile, where the mark's card sits (centre 50, 52, turned -6°).
const AT = { x: 50, y: 52, degrees: -6 };
const CARD = { w: 58, h: 66, corners: [0.3, 0.2, 0.34, 0.24].map(k => f(k * 58)) };
/** Where the waves spread from, from the card's centre, and the dot there. */
const ORIGIN = { x: -12, y: 13 };
const DOT = 4.6;
/** The waves' radii (their middle) and their width: Clock's ring's. */
const WAVES = [15, 27];
const WIDTH = 4.4;

/** A circle as two half arcs. */
function circle(cx, cy, r) {
  return `M${f(cx - r)} ${cy}A${r} ${r} 0 1 1 ${f(cx + r)} ${cy}A${r} ${r} 0 1 1 ${f(cx - r)} ${cy}Z`;
}

/** A quarter of a ring, from straight up to straight right of the origin, round at both ends. */
function wave(radius) {
  const h = WIDTH / 2;
  const { x, y } = ORIGIN;
  const outer = radius + h;
  const inner = radius - h;
  return (
    `M${x} ${f(y - outer)}` +
    `A${f(outer)} ${f(outer)} 0 0 1 ${f(x + outer)} ${y}` +
    `A${h} ${h} 0 0 1 ${f(x + inner)} ${y}` +
    `A${f(inner)} ${f(inner)} 0 0 0 ${x} ${f(y - inner)}` +
    `A${h} ${h} 0 0 1 ${x} ${f(y - outer)}Z`
  );
}

const body = place(card(CARD.w, CARD.h, CARD.corners), AT);
const signal = place(circle(ORIGIN.x, ORIGIN.y, DOT), AT) + WAVES.map(radius => place(wave(radius), AT)).join('');

console.log(`export const MARK_RADAR =\n  '${body}${signal}';`);
