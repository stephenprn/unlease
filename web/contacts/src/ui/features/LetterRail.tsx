/**
 * The list's fast scroller on a phone-sized window, as the phone's (`LetterRail`, Google's): the
 * letters down the right edge, the one whose people are at the list's top lit as the page scrolls
 * (the one whose band is held under the header). A finger on it (or dragged along it) lands that
 * letter's people under the header, the letter shown large beside the finger while it moves; the
 * strip sinks into a well under the finger so it reads as held. Where the finger is counts along the
 * strip itself, whatever letter it is over. The arrow keys step from letter to letter.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

import { t } from '@unlease/core/i18n';

import styles from '../contacts.module.css';

/** The strip's padding above its first letter and under its last (the phone's). */
const PAD = 6;

/** The header's height, as the shell keeps it on the root (`--header-height`). */
function headerHeight(): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 0;
}

/** The letters' bands of the list, in its order. */
function bands(root: HTMLElement | null): HTMLElement[] {
  return root ? [...root.querySelectorAll<HTMLElement>('[data-letter]')] : [];
}

/** The letter whose band is held under the header: the last whose group has reached it. */
function topLetter(root: HTMLElement | null): string | null {
  const line = headerHeight() + 1;
  let found: string | null = null;
  for (const group of bands(root)) {
    if (group.getBoundingClientRect().top > line) break;
    found = group.dataset.letter ?? null;
  }
  return found;
}

export function LetterRail({ letters, list }: { letters: readonly string[]; list: RefObject<HTMLElement | null> }) {
  const track = useRef<HTMLDivElement>(null);
  const last = useRef(-1);
  const [held, setHeld] = useState<string | null>(null);
  const [finger, setFinger] = useState(0);
  const [current, setCurrent] = useState<string | null>(null);
  // The letter picked stays lit until the page is moved by other means (at the list's end, its people cannot reach the top).
  const [picked, setPicked] = useState<string | null>(null);

  // The letter at the list's top, followed as the page scrolls.
  useEffect(() => {
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      setCurrent(topLetter(list.current));
    };
    const schedule = (): void => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [list, letters]);

  // A finger or a wheel moving the page lets the picked letter go.
  useEffect(() => {
    if (picked === null) return;
    const loose = (): void => setPicked(null);
    window.addEventListener('wheel', loose, { passive: true });
    window.addEventListener('touchmove', loose, { passive: true });
    return () => {
      window.removeEventListener('wheel', loose);
      window.removeEventListener('touchmove', loose);
    };
  }, [picked]);

  /** That letter's people at the list's top, their band held under the header. */
  const land = (index: number): void => {
    const group = bands(list.current)[index];
    const letter = letters[index];
    if (!group || !letter) return;
    setPicked(letter);
    window.scrollTo({ top: Math.max(0, window.scrollY + group.getBoundingClientRect().top - headerHeight()), behavior: 'instant' });
  };

  const pick = (y: number): void => {
    const box = track.current?.getBoundingClientRect();
    if (!box || letters.length === 0) return;
    const along = Math.max(0, Math.min(box.height, y - box.top));
    setFinger(along);
    const span = Math.max(1, box.height - 2 * PAD);
    const index = Math.max(0, Math.min(letters.length - 1, Math.floor(((along - PAD) / span) * letters.length)));
    if (index === last.current) return;
    last.current = index;
    setHeld(letters[index]!);
    land(index);
  };
  const release = (): void => {
    last.current = -1;
    setHeld(null);
  };

  if (letters.length < 2) return null;
  const lit = held ?? picked ?? current;
  const at = lit ? letters.indexOf(lit) : -1;
  return (
    <div className={styles.rail}>
      <div
        ref={track}
        className={styles.railTrack}
        data-held={held !== null || undefined}
        role="slider"
        tabIndex={0}
        aria-label={t('Jump to a letter')}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={letters.length - 1}
        aria-valuenow={Math.max(0, at)}
        aria-valuetext={lit ?? undefined}
        onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          pick(event.clientY);
        }}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) pick(event.clientY);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={event => {
          const by = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
          if (by === 0) return;
          event.preventDefault();
          land(Math.max(0, Math.min(letters.length - 1, (at < 0 ? -1 : at) + by)));
        }}
      >
        {letters.map(letter => (
          <span key={letter} className={`${styles.railLetter} t-label-small`} data-lit={letter === lit || undefined} aria-hidden="true">
            {letter}
          </span>
        ))}
        {held ? (
          <span className={styles.railBubbleSlot} style={{ transform: `translateY(${finger - 32}px)` }} aria-hidden="true">
            <span className={`${styles.railBubble} t-display`}>{held}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}
