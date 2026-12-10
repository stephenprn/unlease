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

// The pieces travel with the scroll and the pointer, the near ones more than the far ones; the opening
// leaves by the scroll too (`--t`), the first app's ink opening from its card.
const scene = document.querySelector<HTMLElement>('.stage .scene');
const opening = document.querySelector<HTMLElement>('.opening');
const ground = document.querySelector<HTMLElement>('.ground');
const firstCard = document.querySelector<HTMLElement>('.tile');
if (!still) root.classList.add('pin');
let asked = false;
let pointerX = 0;
let pointerY = 0;

function drift(): void {
  asked = false;
  root.classList.toggle('scrolled', scrollY > 8);
  if (still) return;
  if (opening !== null && ground !== null && firstCard !== null) {
    // Pinned, the opening leaves over the height it outlasts the window by; unpinned, over most of a window.
    const pinned = opening.offsetHeight - innerHeight;
    const left = Math.max(0, Math.min(1, scrollY / (pinned > 80 ? pinned : innerHeight * 0.7)));
    opening.style.setProperty('--t', left.toFixed(4));
    ground.style.setProperty('--t', left.toFixed(4));
    if (left < 1) {
      const card = firstCard.getBoundingClientRect();
      ground.style.setProperty('--fx', `${Math.round(card.left + card.width / 2)}px`);
      ground.style.setProperty('--fy', `${Math.round(Math.min(innerHeight, card.top + card.height / 3))}px`);
    }
    // The ink stays until its own section's ground has taken over, and never shows further down the page.
    body.toggleAttribute('data-flood', left > 0 && scrollY < opening.offsetHeight + innerHeight * 0.4);
  }
  if (scene === null) return;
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
// it, and the suite's sign takes its ink.
const swap = document.querySelector<HTMLElement>('.swap');
const words = document.querySelector<HTMLElement>('.words');
const tiles = [...document.querySelectorAll<HTMLElement>('.tile')];

if (swap !== null && words !== null) {
  const whole = words.textContent ?? '';
  const names = [{ word: whole, app: '' }, ...tiles.map(tile => ({ word: tile.dataset.word ?? '', app: tile.dataset.app ?? '' }))];
  let at = 0;
  let held = false;

  const say = (next: number): void => {
    const name = names[next];
    if (next === at || name === undefined) return;
    const old = words.querySelector('.word:not(.after)');
    const word = document.createElement('span');
    word.className = 'word before';
    word.textContent = name.word;
    words.append(word);
    swap.style.width = `${word.offsetWidth + parseFloat(getComputedStyle(swap).paddingLeft) * 2}px`;
    swap.dataset.app = name.app;
    if (name.app === '') delete body.dataset.card;
    else body.dataset.card = name.app;
    requestAnimationFrame(() => {
      word.classList.remove('before');
      old?.classList.add('after');
    });
    setTimeout(() => old?.remove(), 600);
    tiles.forEach((tile, index) => tile.classList.toggle('up', index === next - 1));
    at = next;
  };

  swap.style.width = `${swap.offsetWidth}px`;
  swap.classList.add('live');
  if (!still) {
    setInterval(() => {
      if (!held && body.dataset.scene === 'home' && !document.hidden) say((at + 1) % names.length);
    }, 2100);
  }
  tiles.forEach((tile, index) => {
    const take = (): void => {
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

const copy = document.querySelector<HTMLButtonElement>('[data-copy]');
copy?.addEventListener('click', () => {
  const said = copy.textContent;
  void navigator.clipboard.writeText(document.querySelector<HTMLElement>('.slip pre')?.innerText ?? '').then(() => {
    copy.textContent = copy.dataset.copied ?? said;
    setTimeout(() => {
      copy.textContent = said;
    }, 1600);
  });
});
