import { NO_LOCK, readLockFields } from '@unlease/core/services/lock';

import type { Block, BlockKind } from '../../models/blocks';
import { blockFields, blockFromRecord } from '../../sync/entities';
import { ancestorPages, type BlockMap } from '../blocks';
import { hasProtectedPages, pagesSectionShown, protectedPageIds, protectedRoots, shownOutsideLock, trailInSection } from '../protectedPages';

function block(id: string, kind: BlockKind, parentId: string | null, extra: Partial<Block> = {}): Block {
  return blockFromRecord({ type: 'block', id, fields: blockFields({ parentId, position: 'a0', kind, createdAt: 0, ...extra }), clocks: {} });
}

const map = (list: readonly Block[]): BlockMap => Object.fromEntries(list.map(entry => [entry.id, entry]));

/** Maison > Banque (protected) > Codes > Wifi (protected again); Journal (protected, top level); Zèbre (protected, untitled-first check); a protected page in the bin. */
function shelf(): BlockMap {
  return map([
    block('maison', 'page', null, { text: 'Maison' }),
    block('banque', 'page', 'maison', { text: 'Banque', locked: true }),
    block('codes', 'page', 'banque', { text: 'Codes' }),
    block('wifi', 'page', 'codes', { text: 'Wifi', locked: true }),
    block('journal', 'page', null, { text: 'journal intime', locked: true }),
    block('note', 'text', 'journal', { text: 'Cher journal' }),
    block('alpha', 'page', 'maison', { text: '', locked: true }),
    block('jete', 'page', null, { text: 'Jeté', locked: true, trashedAt: 4 }),
    block('efface', 'page', null, { text: 'Effacé', locked: true, deletedAt: 9 }),
  ]);
}

describe('Pages’ protected section', () => {
  it('keeps a protected page and what it holds out of every other place', () => {
    const blocks = shelf();
    expect(shownOutsideLock(blocks, 'maison')).toBe(true);
    expect(shownOutsideLock(blocks, 'banque')).toBe(false);
    expect(shownOutsideLock(blocks, 'codes')).toBe(false);
    expect(shownOutsideLock(blocks, 'wifi')).toBe(false);
  });

  it('lists as its roots the live protected pages nothing above protects, by title', () => {
    expect(protectedRoots(shelf(), 'Sans titre')).toEqual(['banque', 'journal', 'alpha']);
    // Without a word for the untitled, an empty title comes first.
    expect(protectedRoots(shelf())).toEqual(['alpha', 'banque', 'journal']);
  });

  it('shows while turned on, or while any live page is protected', () => {
    expect(hasProtectedPages(shelf())).toBe(true);
    const open = map([block('maison', 'page', null, { text: 'Maison' }), block('jete', 'page', null, { locked: true, trashedAt: 1 })]);
    expect(hasProtectedPages(open)).toBe(false);
    expect(pagesSectionShown(NO_LOCK, open)).toBe(false);
    expect(pagesSectionShown({ pagesSection: true }, open)).toBe(true);
    expect(pagesSectionShown(NO_LOCK, shelf())).toBe(true);
  });

  it('unprotects every protected page, in the bin too, never one deleted for good', () => {
    expect(protectedPageIds(shelf()).sort()).toEqual(['alpha', 'banque', 'jete', 'journal', 'wifi']);
  });

  it('starts a breadcrumb in the section at the page whose lock holds it', () => {
    const blocks = shelf();
    const trail = (id: string) => trailInSection(blocks, id, ancestorPages(blocks, id)).map(page => page.id);
    expect(trail('maison')).toEqual([]);
    expect(trail('banque')).toEqual([]);
    expect(trail('codes')).toEqual(['banque']);
    // Protected again under a protected page: the trail still starts at the section's root.
    expect(trail('wifi')).toEqual(['banque', 'codes']);
  });

  it('reads the lock record’s pages flag, false on an older record', () => {
    expect(readLockFields({ check: '', setAt: 0, section: true }).pagesSection).toBe(false);
    expect(readLockFields({ pagesSection: true }).pagesSection).toBe(true);
  });
});
