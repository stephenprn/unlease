/** Images as object URLs: a lazy one fetched only once its element nears the view, and a queue that never fetches what nothing shows any more. */
import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { freshLibrary } from '../../../../test/library';
import { setBlobSource, useBlobUrl } from '../images';

/** An IntersectionObserver the test drives: `show(element)` brings it near. */
class FakeObserver {
  static all: FakeObserver[] = [];
  readonly watched = new Set<Element>();
  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeObserver.all.push(this);
  }
  observe(element: Element): void {
    this.watched.add(element);
  }
  unobserve(element: Element): void {
    this.watched.delete(element);
  }
  disconnect(): void {
    this.watched.clear();
  }
  static show(element: Element): void {
    for (const observer of FakeObserver.all) {
      if (!observer.watched.has(element)) continue;
      observer.callback([{ target: element, isIntersecting: true } as IntersectionObserverEntry], observer as unknown as IntersectionObserver);
    }
  }
}

function Face({ id, lazy }: { id: string; lazy?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const url = useBlobUrl(id, 'display', true, lazy ? ref : undefined);
  return (
    <span ref={ref} data-testid={id}>
      {url ? 'shown' : 'waiting'}
    </span>
  );
}

const settle = () => act(async () => new Promise(resolve => setTimeout(resolve, 0)));

let fetched: string[];

beforeEach(async () => {
  await freshLibrary();
  fetched = [];
  FakeObserver.all = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  // jsdom has no object URLs.
  URL.createObjectURL ??= () => 'blob:test';
  URL.revokeObjectURL ??= () => {};
  setBlobSource(async id => {
    fetched.push(id);
    return new Blob(['x'], { type: 'image/png' });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useBlobUrl', () => {
  it('fetches a lazy image only once its element comes near the view, then shows it', async () => {
    const view = render(<Face id="far" lazy />);
    await settle();
    expect(fetched).toEqual([]);
    expect(view.getByTestId('far').textContent).toBe('waiting');
    act(() => FakeObserver.show(view.getByTestId('far')));
    await settle();
    expect(fetched).toEqual(['far']);
    expect(view.getByTestId('far').textContent).toBe('shown');
  });

  it('shows a lazy image this browser already holds at once', async () => {
    const first = render(<Face id="held" />);
    await settle();
    first.unmount();
    const view = render(<Face id="held" lazy />);
    expect(view.getByTestId('held').textContent).toBe('shown');
    expect(fetched).toEqual(['held']);
  });

  it('never fetches what nothing shows any more once its turn comes', async () => {
    const ids = Array.from({ length: 12 }, (_, index) => `photo-${index}`);
    const view = render(
      <>
        {ids.map(id => (
          <Face key={id} id={id} />
        ))}
      </>,
    );
    // Left before the queue reached them: the four already under way finish, the rest are not fetched.
    view.unmount();
    await settle();
    expect(fetched).toEqual(ids.slice(0, 4));
    render(<Face id="photo-11" />);
    await settle();
    expect(fetched).toEqual([...ids.slice(0, 4), 'photo-11']);
  });
});
