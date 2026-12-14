import { describe, expect, it } from 'vitest';

import { isValidField } from '@unlease/core/sync/schema';

import '../../sync/types';
import { linkFromRecord } from '../../sync/entities';
import { chosenCover, coverChoosable, linkPictures, mainPicture } from '../linkPictures';

describe("a link's main picture", () => {
  it('leads with the first kept while none is chosen', () => {
    const link = { imageIds: ['a', 'b', 'c'], cover: null };
    expect(linkPictures(link)).toEqual(['a', 'b', 'c']);
    expect(mainPicture(link)).toBe('a');
    expect(chosenCover(link)).toBeNull();
  });

  it('puts the chosen one first, the others in the order kept', () => {
    const link = { imageIds: ['a', 'b', 'c'], cover: 'c' };
    expect(linkPictures(link)).toEqual(['c', 'a', 'b']);
    expect(mainPicture(link)).toBe('c');
    expect(chosenCover(link)).toBe('c');
  });

  it('falls back to the first kept once a reading again no longer keeps the chosen one', () => {
    const link = { imageIds: ['x', 'y'], cover: 'c' };
    expect(linkPictures(link)).toEqual(['x', 'y']);
    expect(mainPicture(link)).toBe('x');
    expect(chosenCover(link)).toBeNull();
  });

  it('has nothing to show without pictures, and a choice only from two', () => {
    expect(mainPicture({ imageIds: [], cover: null })).toBeNull();
    expect(mainPicture(undefined)).toBeNull();
    expect(linkPictures(null)).toEqual([]);
    expect(coverChoosable({ imageIds: ['a'] })).toBe(false);
    expect(coverChoosable({ imageIds: ['a', 'b'] })).toBe(true);
  });

  it('is a synced field of the link, read leniently', () => {
    expect(isValidField('link', 'cover', 'b')).toBe(true);
    expect(isValidField('link', 'cover', null)).toBe(true);
    expect(isValidField('link', 'cover', 3)).toBe(false);
    const record = (cover: unknown) => ({ type: 'link', id: 'l1', fields: { noteId: 'n', url: 'https://example.org', imageIds: ['a', 'b'], cover }, clocks: {} }) as never;
    expect(linkFromRecord(record('b')).cover).toBe('b');
    expect(linkFromRecord(record(3)).cover).toBeNull();
    expect(linkFromRecord(record(undefined)).cover).toBeNull();
  });
});
