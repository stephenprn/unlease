/**
 * What the page does once it runs: it names its scene (the part crossing the middle of the window
 * gives the page its ink), lets the pieces travel a little with the scroll and the pointer, turns
 * the opening's sentence from app to app with its card, keeps the theme, copies the commands.
 * Nothing is fetched and nothing is counted.
 */
import { THEME_KEY } from './boot';

const root = document.documentElement;
const body = document.body;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const middle = new IntersectionObserver(
  entries => {
    for (const entry of entries) if (entry.isIntersecting && entry.target instanceof HTMLElement) body.dataset.scene = entry.target.dataset.sceneOf ?? 'home';
  },
  { rootMargin: '-50% 0px -50% 0px' },
);
for (const part of document.querySelectorAll('[data-scene-of]')) middle.observe(part);

const arrive = new IntersectionObserver(
  entries => {
    for (const entry of entries) if (entry.isIntersecting) entry.target.classList.add('in');
  },
  { threshold: 0.3 },
);
for (const app of document.querySelectorAll('.app')) arrive.observe(app);

// The pieces travel with the scroll and the pointer, the near ones more than the far ones.
const scene = document.querySelector<HTMLElement>('.stage .scene');
let asked = false;
let pointerX = 0;
let pointerY = 0;

function drift(): void {
  asked = false;
  root.classList.toggle('scrolled', scrollY > 8);
  if (scene === null || still) return;
  const now = document.getElementById(body.dataset.scene ?? '');
  if (now !== null) {
    const box = now.getBoundingClientRect();
    scene.style.setProperty('--p', String(Math.max(-1, Math.min(1, (innerHeight / 2 - (box.top + box.height / 2)) / box.height))));
  }
  scene.style.setProperty('--mx', pointerX.toFixed(3));
  scene.style.setProperty('--my', pointerY.toFixed(3));
}

function ask(): void {
  if (asked) return;
  asked = true;
  requestAnimationFrame(drift);
}

addEventListener('scroll', ask, { passive: true });
addEventListener('resize', ask, { passive: true });
ask();
addEventListener(
  'pointermove',
  event => {
    if (event.pointerType !== 'mouse') return;
    pointerX = (event.clientX / innerWidth) * 2 - 1;
    pointerY = (event.clientY / innerHeight) * 2 - 1;
    ask();
  },
  { passive: true },
);

// The opening's sentence: what you stop leasing, one app after the other; its card stands up with
// it, and the suite's sign takes its ink. On a narrow screen the cards are a deck swiped sideways:
// the card in the middle names the word, and the sentence turns the deck until a finger takes it.
const swap = document.querySelector<HTMLElement>('.swap');
const words = document.querySelector<HTMLElement>('.words');
const deck = document.querySelector<HTMLElement>('.tiles');
const tiles = [...document.querySelectorAll<HTMLElement>('.tile')];
const narrow = matchMedia('(max-width: 920px)');

if (swap !== null && words !== null && deck !== null) {
  const whole = words.textContent ?? '';
  const names = [{ word: whole, app: '' }, ...tiles.map(tile => ({ word: tile.dataset.word ?? '', app: tile.dataset.app ?? '' }))];
  let at = 0;
  let held = false;
  let touched = false;

  const stand = (index: number): void => tiles.forEach((tile, each) => tile.classList.toggle('up', each === index));

  // One word in, every other word out, in the same moment: nothing waits for a frame the browser
  // may hold back (a window behind others, a busy page), so words never pile up in the tag.
  const say = (next: number): void => {
    const name = names[next];
    if (next === at || name === undefined) return;
    for (const gone of words.querySelectorAll('.word.after')) gone.remove();
    const leaving = [...words.querySelectorAll('.word')];
    const word = document.createElement('span');
    word.className = 'word before';
    word.textContent = name.word;
    words.append(word);
    // Reading its width lays the word out where it starts; dropping `before` then plays its entrance.
    swap.style.width = `${word.offsetWidth + parseFloat(getComputedStyle(swap).paddingLeft) * 2}px`;
    word.classList.remove('before');
    for (const old of leaving) old.classList.add('after');
    setTimeout(() => {
      for (const old of leaving) old.remove();
    }, 600);
    swap.dataset.app = name.app;
    if (name.app === '') delete body.dataset.card;
    else body.dataset.card = name.app;
    if (!narrow.matches) stand(next - 1);
    at = next;
  };

  // The deck: which card sits in the middle, from where it has scrolled (no layout read per frame).
  const middle = (): number => {
    const first = tiles[0];
    const second = tiles[1];
    if (first === undefined || second === undefined) return 0;
    const step = second.offsetLeft - first.offsetLeft;
    return Math.max(0, Math.min(tiles.length - 1, Math.round(deck.scrollLeft / step)));
  };
  let shown = -1;
  let settle = 0;
  // Where the browser says when a scroll has come to rest; elsewhere, a short pause stands for it.
  const rests = 'onscrollend' in deck;
  const settled = (): void => {
    if (narrow.matches) say(middle() + 1);
  };
  deck.addEventListener(
    'scroll',
    () => {
      if (!narrow.matches) return;
      const now = middle();
      if (now !== shown) stand((shown = now));
      if (!rests) {
        clearTimeout(settle);
        settle = setTimeout(settled, 140);
      }
    },
    { passive: true },
  );
  deck.addEventListener('scrollend', settled);
  for (const kind of ['pointerdown', 'touchstart', 'wheel'] as const) deck.addEventListener(kind, () => (touched = true), { passive: true, once: true });
  const deal = (): void => {
    if (!narrow.matches) {
      stand(at - 1);
      return;
    }
    shown = middle();
    stand(shown);
  };
  narrow.addEventListener('change', deal);
  deal();

  swap.style.width = `${swap.offsetWidth}px`;
  swap.classList.add('live');
  if (!still) {
    setInterval(() => {
      if (held || body.dataset.scene !== 'home' || document.hidden) return;
      if (!narrow.matches) {
        say((at + 1) % names.length);
        return;
      }
      if (touched) return;
      // The next card comes to the middle; its word follows once it has settled there.
      const next = tiles[(middle() + 1) % tiles.length];
      if (next !== undefined) deck.scrollTo({ left: next.offsetLeft - (deck.clientWidth - next.offsetWidth) / 2, behavior: 'smooth' });
    }, 2400);
  }
  tiles.forEach((tile, index) => {
    const take = (): void => {
      if (narrow.matches) return;
      held = true;
      say(index + 1);
    };
    const leave = (): void => {
      held = false;
    };
    tile.addEventListener('pointerenter', take);
    tile.addEventListener('focus', take);
    tile.addEventListener('pointerleave', leave);
    tile.addEventListener('blur', leave);
  });
}

// Day and night, kept on this device; the new theme opens from the button.
document.querySelector('.theme')?.addEventListener('click', event => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  const flip = (): void => {
    root.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // A private window keeps nothing: the theme lasts the visit.
    }
  };
  if (still || !('startViewTransition' in document) || !(event instanceof MouseEvent)) {
    flip();
    return;
  }
  const { clientX: x, clientY: y } = event;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  void document
    .startViewTransition(flip)
    .ready.then(() => root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] }, { duration: 650, easing: 'cubic-bezier(.2,0,0,1)', pseudoElement: '::view-transition-new(root)' }));
});

// The commands, copied as they are written; where the clipboard refuses, they are selected instead.
const copy = document.querySelector<HTMLButtonElement>('[data-copy]');
const label = copy?.querySelector('span');
const commands = document.querySelector<HTMLElement>('.slip pre');
const said = document.querySelector<HTMLElement>('.slip .said');
let back = 0;
// While a line runs past the slip's edge, the edge fades: there is more to the right.
const edge = (): void => {
  commands?.classList.toggle('runs-on', commands.scrollLeft + commands.clientWidth < commands.scrollWidth - 2);
};
commands?.addEventListener('scroll', edge, { passive: true });
addEventListener('resize', edge, { passive: true });
edge();
copy?.addEventListener('click', () => {
  if (label === null || label === undefined || commands === null) return;
  const was = copy.dataset.label ?? label.textContent ?? '';
  copy.dataset.label = was;
  const tell = (text: string, done: boolean): void => {
    label.textContent = done ? text : was;
    if (said !== null) said.textContent = text;
    copy.classList.toggle('done', done);
    clearTimeout(back);
    back = window.setTimeout(() => {
      label.textContent = was;
      copy.classList.remove('done');
      if (said !== null) said.textContent = '';
    }, 1800);
  };
  navigator.clipboard.writeText(commands.innerText).then(
    () => tell(copy.dataset.copied ?? was, true),
    () => {
      getSelection()?.selectAllChildren(commands);
      tell(copy.dataset.failed ?? was, false);
    },
  );
});
