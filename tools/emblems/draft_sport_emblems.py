"""
Drafts Sport's emblems (packages/design/src/sportEmblems.ts): twelve shapes cut from painted paper in
the collection emblems' own hand (tools/emblems/draft_emblems.py, loaded here so the scissors are the
same), on the same 100-unit grid: points joined by smooth curves, 'c' a scissor corner, 'k' a soft
one, a seeded jitter keeping every cut a little off true. A shape is one or more pieces of paper and
the holes punched through them; every piece is wound one way and every hole the other. A shape of
one piece with holes is drawn even-odd, as the emblems' are (`EVEN_ODD`); where pieces overlap (the
bicycle's frame across its wheels, the racket's throat on its head) even-odd would cut the overlap
back out, so those are drawn nonzero and their holes cut by their winding alone. Prints the paths as
JSON and writes a proof sheet beside the collection emblems, at chip and card sizes and on their
stones; given a JSON file of [name, path] marks, it sets them side by side on the mark's pebble:

    python3 tools/emblems/draft_sport_emblems.py proof.svg [marks.json] > sport.json && rsvg-convert -o proof.png proof.svg
"""
import importlib.util, json, math, os, random, sys

sys.dont_write_bytecode = True  # Loading the emblems' draft leaves no __pycache__ beside it.
_spec = importlib.util.spec_from_file_location('draft_emblems', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'draft_emblems.py'))
hand = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(hand)
P, jitter, wobble, path, polar, bounds = hand.P, hand.jitter, hand.wobble, hand.path, hand.polar, hand.bounds

# --- Pieces and holes ---------------------------------------------------------------------------

def area(points):
    """Twice the signed area of the outline's polygon: positive when it turns clockwise on the screen."""
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1]))

def wound(points, clockwise):
    return points if (area(points) > 0) == clockwise else points[::-1]

def turned(points, degrees, cx=50, cy=50):
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c, kind, k) for (x, y, kind, k) in points]

def oval(cx, cy, rx, ry, n=10, start=0, kind='s'):
    """An oval as n smooth points (a hole, a wheel), to be jittered like any other cut."""
    return [P(cx + rx * math.cos(math.radians(start + i * 360 / n)), cy + ry * math.sin(math.radians(start + i * 360 / n)), kind) for i in range(n)]

def slit(line, width, taper=0.35):
    """A scissor slit along a line of points: pointed at both ends, widest in its middle."""
    n = len(line)
    left, right = [], []
    for i, (x, y) in enumerate(line):
        (px, py), (qx, qy) = line[max(i - 1, 0)], line[min(i + 1, n - 1)]
        dx, dy = qx - px, qy - py
        l = math.hypot(dx, dy) or 1
        t = i / (n - 1)
        w = width / 2 * min(1, min(t, 1 - t) / taper)
        left.append(P(x - dy / l * w, y + dx / l * w))
        right.append(P(x + dy / l * w, y - dx / l * w))
    return [P(*line[0], 'c')] + left[1:-1] + [P(*line[-1], 'c')] + right[1:-1][::-1]

class Cut:
    """Pieces of paper (filled) and holes (punched), drawn as one path."""

    def __init__(self, pieces, holes=(), spread=(5, 95), tension=1.0):
        self.pieces, self.holes, self.spread, self.tension = list(pieces), list(holes), spread, tension

    def fitted(self):
        """Moved and grown so the longer side runs across `spread`, the other centred on it."""
        boxes = [bounds(p) for p in self.pieces]
        x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
        x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
        lo, hi = self.spread
        k = (hi - lo) / max(x1 - x0, y1 - y0)
        ox, oy = 50 - (x0 + x1) / 2 * k, 50 - (y0 + y1) / 2 * k
        move = lambda pts: [(x * k + ox, y * k + oy, kind, kk) for (x, y, kind, kk) in pts]
        return [move(p) for p in self.pieces], [move(h) for h in self.holes]

    def draw(self, seed, amount=0.55):
        pieces, holes = self.fitted()
        rnd = random.Random(seed)
        out = ''
        for p in pieces:
            out += path(wound(jitter(p, amount, rnd.random()), True), self.tension)
        for h in holes:
            out += path(wound(jitter(h, amount * 0.6, rnd.random()), False), self.tension)
        return out

# --- The emblems --------------------------------------------------------------------------------

def mirror(points, axis=50):
    """The left half drawn again on the right, in the order that closes the outline."""
    return [P(2 * axis - x, y, kind, k) for (x, y, kind, k) in points[::-1]]

def haltere():
    # Two plates a side, the inner one taller, on a short grip; leaning up to the right.
    half = [
        P(30, 45.5, 'c'), P(30, 26, 'k'), P(27, 22, 'k'), P(20, 22, 'k'), P(17, 26, 'k'), P(17, 36, 'c'),
        P(11, 36.5, 'k'), P(8, 40, 'k'), P(8, 60, 'k'), P(11, 63.5, 'k'), P(17, 64, 'c'),
        P(17, 74, 'k'), P(20, 78, 'k'), P(27, 78, 'k'), P(30, 74, 'k'), P(30, 54.5, 'c'),
    ]
    # Round the left plates, along the grip's underside, round the right plates, back along its top.
    pts = half + [P(50, 55.2)] + mirror(half) + [P(50, 44.6)]
    return Cut([turned(wobble(pts, 0.7, 31, 18), -24)], spread=(4, 96))

def kettlebell():
    # A round bell on a flat foot, its handle an arch over a window punched through.
    bell = [
        P(31, 95, 'k'), P(17, 86), P(10, 70), P(14, 55), P(25, 46, 'k'),
        P(22, 30), P(25, 15), P(37, 6.5), P(50, 5), P(63, 6.5), P(75, 15), P(78, 30),
        P(75, 46, 'k'), P(86, 55), P(90, 70), P(83, 86), P(69, 95, 'k'), P(50, 96.5),
    ]
    window = [P(35.5, 29), P(38, 19.5), P(50, 16.5), P(62, 19.5), P(64.5, 29), P(63, 40, 'k'), P(50, 42.5), P(37, 40, 'k')]
    return Cut([bell], [window], spread=(5, 96))

def disque():
    # A weight plate: the bar's hole in the middle, a groove cut round inside its rim (the face inside it laid back in).
    plate = oval(50, 50, 46, 46, 12, 8)
    groove = oval(50, 50, 38.5, 38.5, 11, 25)
    face = oval(50, 50, 33, 33, 10, 5)
    hub = oval(50, 50, 9.5, 9.5, 6, 20)
    return Cut([plate, face], [groove, hub], spread=(4, 96))

def biceps():
    # A flexed arm: the shoulder cut off at the left, the muscle swelling on top, a deep crook, the fist raised.
    pts = [
        P(4, 95.5, 'c'), P(4, 67, 'c'), P(14, 63), P(22, 57), P(28, 45), P(39, 38), P(51, 41), P(57.5, 50), P(60, 61, 'c'),
        P(64, 50), P(61, 36, 'k'), P(55, 31), P(52, 21), P(56, 10), P(65, 4.5), P(78, 4.5), P(87.5, 11), P(90, 22), P(85, 31, 'k'),
        P(87, 45), P(90.5, 62), P(92.5, 78), P(88, 90), P(76, 96), P(40, 96.5), P(20, 96),
    ]
    return Cut([wobble(pts, 0.8, 41, 20)], spread=(4, 96))

def chaussure():
    # A running shoe from the side, its toe to the right, a thick sole cut apart from the upper.
    upper = [
        P(9, 66, 'k'), P(8, 49), P(11, 33, 'k'), P(18, 31), P(25, 37, 'k'), P(33, 35), P(38, 26, 'k'),
        P(43, 24, 'k'), P(52, 33), P(63, 42), P(76, 47), P(89, 54), P(95, 63, 'k'), P(93, 68, 'k'), P(50, 68.5),
    ]
    sole = [P(6, 72.5, 'k'), P(50, 73), P(96, 71, 'k'), P(95, 78), P(88, 84, 'k'), P(50, 85.5), P(9, 85, 'k'), P(5, 79)]
    return Cut([wobble(upper, 0.7, 51, 20), sole], spread=(4, 96))

def velo():
    # Two wheels as rings and a frame between them: a seat, the handlebar, the chain's wheel.
    rear, front = (24, 64), (76, 64)
    pieces, holes = [], []
    for (cx, cy) in (rear, front):
        pieces.append(oval(cx, cy, 20, 20, 10))
        holes.append(oval(cx, cy, 13.8, 13.8, 9, 15))
    seat, head, crank = (41, 38), (69, 35), (48, 64)

    def bar(a, b, w=5.6):
        dx, dy = b[0] - a[0], b[1] - a[1]
        l = math.hypot(dx, dy)
        nx, ny = -dy / l * w / 2, dx / l * w / 2
        return [P(a[0] + nx, a[1] + ny, 'k'), P(b[0] + nx, b[1] + ny, 'k'), P(b[0] - nx, b[1] - ny, 'k'), P(a[0] - nx, a[1] - ny, 'k')]

    for (a, b) in [(rear, crank), (crank, seat), (seat, rear), (seat, head), (crank, head), (head, front)]:
        pieces.append(bar(a, b))
    pieces.append([P(32, 32.5, 'k'), P(47, 31, 'k'), P(48, 36, 'k'), P(34, 37.5, 'k')])
    pieces.append([P(64, 27, 'k'), P(75, 24, 'k'), P(77, 28.5, 'k'), P(67, 32, 'k')])
    pieces.append(oval(crank[0], crank[1], 6, 6, 6))
    pieces.append(oval(rear[0], rear[1], 4, 4, 6))
    pieces.append(oval(front[0], front[1], 4, 4, 6))
    return Cut(pieces, holes, spread=(3, 97))

def gant():
    # A boxing glove, fist up: the big mitt, the thumb's seam cut along it, the cuff apart below.
    mitt = [
        P(30, 73, 'k'), P(17, 64), P(9, 50), P(12, 35), P(21, 28, 'k'), P(24, 15), P(40, 5), P(58, 4), P(74, 10),
        P(85, 24), P(89, 43), P(85, 60), P(74, 72, 'k'), P(50, 74),
    ]
    thumb = slit([(46, 69), (45, 57), (40, 45), (31, 39), (22, 38)], 5.5, 0.25)
    cuff = [P(29, 78.5, 'k'), P(50, 79.5), P(73, 78, 'k'), P(74, 94.5, 'k'), P(50, 96.5), P(28, 95.5, 'k')]
    return Cut([wobble(mitt, 0.8, 61, 20), cuff], [thumb], spread=(4, 96))

def raquette():
    # A racket leaning back: its head strung (the gaps between the strings punched), an open throat, the grip.
    cx, cy, rx, ry = 50, 31, 24, 30
    head = oval(cx, cy, rx, ry, 12, 0)
    throat = [P(37.5, 54, 'k'), P(62.5, 54, 'k'), P(55.5, 79, 'c'), P(44.5, 79, 'c')]
    window = [P(45, 62.5, 'k'), P(55, 62.5, 'k'), P(50, 71.5, 'k')]
    grip = [P(44, 76, 'k'), P(56, 76, 'k'), P(57, 97, 'k'), P(43, 97, 'k')]
    # The strings' gaps: a grid's cells, those wholly inside the frame.
    holes, pitch, half = [], 10, 3.4
    inside = lambda x, y: ((x - cx) / (rx - 3.5)) ** 2 + ((y - cy) / (ry - 3.5)) ** 2 <= 1
    for i in range(-4, 4):
        for j in range(-4, 4):
            x, y = cx + (i + 0.5) * pitch, cy + (j + 0.5) * pitch
            corners = [(x - half, y - half), (x + half, y - half), (x + half, y + half), (x - half, y + half)]
            if all(inside(*c) for c in corners):
                holes.append([P(*c, 'k') for c in corners])
    turn = lambda pts: turned(pts, 32, 50, 55)
    return Cut([turn(head), turn(throat), turn(grip)], [turn(window)] + [turn(h) for h in holes], spread=(4, 96))

def ballon():
    # A ball: a disc and three seams cut through it, turning round its middle.
    disc = oval(50, 50, 46, 46, 12, 4)
    seams = []
    for a in (-80, 40, 160):
        line = [polar(50 + 9 * math.cos(math.radians(a + 90)), 50 + 9 * math.sin(math.radians(a + 90)), r, a + r * 0.9) for r in (0, 9, 18, 27, 36)]
        seams.append(slit(line, 7.5, 0.3))
    return Cut([disc], seams, spread=(4, 96))

def montagne():
    # Two peaks, the far one taller, its snow cap cut away from the rock along a jagged line.
    top, foot_l, foot_r = (64, 6), (30, 92), (97, 92)

    def flank(y, foot):
        """Where the tall peak's flank down to `foot` crosses height y."""
        return top[0] + (foot[0] - top[0]) * (y - top[1]) / (foot[1] - top[1])

    def edge(y):
        """The jagged line the cap is cut along, from the right flank to the left one, at height y."""
        return [P(flank(y, foot_r), y, 'c'), P(68, y - 6, 'c'), P(62, y + 2, 'c'), P(56.5, y - 5.5, 'c'), P(51.5, y + 1, 'c'), P(flank(y, foot_l), y, 'c')]

    snow, gap = 39, 4.5
    cap = [P(*top, 'c')] + edge(snow)
    rock = [P(*foot_l, 'k')] + edge(snow + gap)[::-1] + [P(*foot_r, 'k'), P(64, 93)]
    near = [P(3, 92, 'k'), P(23, 35, 'c'), P(50, 80), P(56, 92, 'k'), P(30, 92.5)]
    return Cut([cap, wobble(rock, 0.6, 71, 22), wobble(near, 0.6, 72, 22)], spread=(4, 96))

def flamme():
    # A flame: a tall tongue bending left, two small ones at its sides, its heart cut out.
    pts = [
        P(50, 97), P(31, 93), P(18, 80), P(14, 63), P(20, 45), P(22, 32, 'c'), P(30, 42), P(35, 47, 'k'),
        P(36, 33), P(43, 19), P(52, 10), P(55, 3, 'c'), P(62, 15), P(68, 29), P(71, 41, 'k'),
        P(76, 34), P(78, 24, 'c'), P(84, 37), P(88, 55), P(86, 74), P(75, 90),
    ]
    heart = [P(50, 89), P(39, 85), P(35, 75), P(39, 63), P(46, 53), P(50, 45, 'c'), P(55, 56), P(62, 66), P(64, 77), P(59, 86)]
    return Cut([pts], [heart], spread=(4, 96))

def lotus():
    # A lotus open: five pointed petals, the middle one tallest, the cuts between them running down into the flower.
    half = [
        P(50, 92), P(30, 91.5), P(15, 86), P(6, 76), P(3, 61, 'c'), P(14, 63), P(23, 70, 'c'),
        P(14, 57), P(12, 42), P(17, 26, 'c'), P(30, 35), P(37, 51, 'c'), P(36, 34), P(42, 18), P(50, 6, 'c'),
    ]
    pts = half[:-1] + [P(50, 6, 'c')] + mirror(half[1:-1])
    seams = []
    for side in (1, -1):
        x = lambda v: 50 + side * (v - 50)
        seams.append(slit([(x(24), 72), (x(31), 79), (x(39), 84)], 4.2, 0.3))
        seams.append(slit([(x(37.5), 54), (x(40), 66), (x(44), 77)], 4.2, 0.3))
    return Cut([pts], seams, spread=(4, 96))

DRAFTS = [
    ('haltere', haltere), ('kettlebell', kettlebell), ('disque', disque), ('biceps', biceps), ('chaussure', chaussure), ('velo', velo),
    ('gant', gant), ('raquette', raquette), ('ballon', ballon), ('montagne', montagne), ('flamme', flamme), ('lotus', lotus),
]
SPORT = {name: draw().draw(100 + i) for i, (name, draw) in enumerate(DRAFTS)}
EVEN_ODD = {'kettlebell', 'disque', 'gant', 'ballon', 'flamme', 'lotus'}

# --- The proof ----------------------------------------------------------------------------------

FILLS = ['#B77619', '#C2410C', '#BD332C', '#9F2946', '#7B2036', '#8A65AE', '#6B4A8C', '#2F5D8C', '#2F8787', '#2F6B52', '#8A7514', '#956014', '#8C491A', '#7A8A5E']
WASHES = ['#F3E3C4', '#F6D9C7', '#F4D4CF', '#F0D3DA', '#E9D0D4', '#E6DDF0', '#DED5EA', '#D5E0EC', '#D3E8E6', '#D3E3D9', '#E9E4C6', '#EEDFC7', '#EAD8CB', '#E1E6D6']

def proof(out, marks=None):
    """The collection emblems and Sport's side by side: on cards, in rows at 30, 24 and 20, on their stones, then the marks."""
    pebble = 'M50 4C70 3 90 13 95 34C100 55 93 79 75 91C57 102 31 99 16 85C2 72 1 49 8 31C15 13 30 5 50 4Z'
    shapes = [(n, d, n in hand.EVEN_ODD) for n, d in hand.EMBLEMS.items()] + [(n, d, n in EVEN_ODD) for n, d in SPORT.items()]
    rule = lambda odd: 'evenodd' if odd else 'nonzero'
    width = 1400
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="1180"><rect width="{width}" height="1180" fill="#EDE8D0"/>']
    for i, (n, d, odd) in enumerate(shapes[len(hand.EMBLEMS):]):
        x, y = 20 + (i % 6) * 150, 20 + (i // 6) * 160
        fill = FILLS[(i * 5) % len(FILLS)]
        o.append(f'<rect x="{x}" y="{y}" width="136" height="136" rx="26" fill="#F8F5E6"/>')
        o.append(f'<g transform="translate({x + 14},{y + 14}) scale(1.08)"><path d="{d}" fill="{fill}" fill-rule="{rule(odd)}"/></g>')
        o.append(f'<text x="{x + 68}" y="{y + 152}" font-family="Helvetica" font-size="12" text-anchor="middle" fill="#6A675D">{n}{" (even-odd)" if odd else ""}</text>')
    for row, size in enumerate([30, 24, 20]):
        y = 360 + row * 46
        for i, (n, d, odd) in enumerate(shapes):
            o.append(f'<g transform="translate({20 + i * (size + 16)},{y}) scale({size / 100})"><path d="{d}" fill="{FILLS[(i * 5) % len(FILLS)]}" fill-rule="{rule(odd)}"/></g>')
    # On their stones, chip size (36 by 32, the emblem 21) and card size (44 by 40, 26), drawn twice as large here.
    for row, (sw, sh, es, zoom) in enumerate([(36, 32, 21, 1), (44, 40, 26, 1), (36, 32, 21, 2)]):
        y = 510 + [0, 46, 102][row]
        for i, (n, d, odd) in enumerate(shapes):
            if zoom > 1 and n not in SPORT:
                continue
            x = 20 + (i - (len(hand.EMBLEMS) if zoom > 1 else 0)) * (sw * zoom + 8)
            j = (i * 5) % len(FILLS)
            o.append(f'<g transform="translate({x},{y}) scale({zoom})"><g transform="scale({sw / 100},{sh / 100})"><path d="{pebble}" fill="{WASHES[j]}"/></g>')
            o.append(f'<g transform="translate({(sw - es) / 2},{(sh - es) / 2}) scale({es / 100})"><path d="{d}" fill="{FILLS[j]}" fill-rule="{rule(odd)}"/></g></g>')
    if marks:
        for i, (n, d) in enumerate(marks):
            for j, size in enumerate([160, 48, 24]):
                x, y = 20 + i * 260 + [0, 170, 228][j], 720 + [0, 56, 70][j]
                o.append(f'<g transform="translate({x},{y}) scale({size / 100})"><path d="{pebble}" fill="#5B8A32"/><path d="{d}" fill="#F2EAD5" fill-rule="evenodd"/></g>')
            o.append(f'<text x="{20 + i * 260 + 80}" y="900" font-family="Helvetica" font-size="12" text-anchor="middle" fill="#6A675D">{n}</text>')
    o.append('</svg>')
    with open(out, 'w') as handle:
        handle.write(''.join(o))

if __name__ == '__main__':
    marks = None
    if len(sys.argv) > 2:
        # Marks to set beside each other: a JSON file of [name, path] pairs.
        with open(sys.argv[2]) as handle:
            marks = json.load(handle)
    proof(sys.argv[1] if len(sys.argv) > 1 else 'proof.svg', marks)
    print(json.dumps({'emblems': SPORT, 'evenOdd': sorted(EVEN_ODD)}, indent=1))
