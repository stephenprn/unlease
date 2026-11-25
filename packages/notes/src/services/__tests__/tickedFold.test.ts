import { describe, expect, it } from 'vitest';

import { FOLDED_KEPT, readFolded, withFolded } from '../tickedFold';

describe('the folded ticked groups', () => {
  it('reads ids only, each once, and nothing from what is not a list', () => {
    expect(readFolded(['a', 3, '', 'b', 'a'])).toEqual(['a', 'b']);
    expect(readFolded({ a: true })).toEqual([]);
    expect(readFolded(undefined)).toEqual([]);
  });

  it('folds a list last and opens it again', () => {
    expect(withFolded(['a', 'b'], 'a', true)).toEqual(['b', 'a']);
    expect(withFolded(['a', 'b'], 'a', false)).toEqual(['b']);
    expect(withFolded([], 'a', false)).toEqual([]);
  });

  it('forgets the oldest fold past the limit', () => {
    const many = Array.from({ length: FOLDED_KEPT }, (_, k) => `n${k}`);
    const folded = withFolded(many, 'new', true);
    expect(folded).toHaveLength(FOLDED_KEPT);
    expect(folded[0]).toBe('n1');
    expect(folded[folded.length - 1]).toBe('new');
  });
});
