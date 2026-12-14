/**
 * Pages' protected section (`core/services/lock`), as Carnet's: a protected page (its own `locked`)
 * and everything under it shows nowhere else, not in the tree, the home, the recent pages, search,
 * the spotlight, a picker of pages or « Déplacer vers »; in the section and the bin only once the
 * lock is open. A mention of it, or a sub-page block left in an open page, reads « Page protégée ».
 * Protecting a page leaves its `parentId` alone: unprotected, it is back where it was.
 *
 * In the section, the protected pages nothing above them protects are its roots, by title; what they
 * hold is under them, as in the tree.
 */
import type { LockState } from '@unlease/core/services/lock';

import type { Block } from '../models/blocks';
import { isInBin, type BlockMap } from './blocks';
import { isLockedPage, lockingPage } from './pagesAsk';

export { isLockedPage, lockingPage };

/** Whether a page may show outside the protected section: nothing it is or sits under is protected. */
export const shownOutsideLock = (blocks: BlockMap, pageId: string): boolean => !isLockedPage(blocks, pageId);

/** A page protected by its own `locked`, live and out of the bin. */
const ownProtected = (blocks: BlockMap, block: Block): boolean => block.kind === 'page' && block.locked === true && block.deletedAt === null && !isInBin(blocks, block.id);

/** Whether any live page is protected (its sub-pages aside). */
export function hasProtectedPages(blocks: BlockMap): boolean {
  for (const block of Object.values(blocks)) if (ownProtected(blocks, block)) return true;
  return false;
}

/** Whether Pages' protected section shows: turned on, or a page is protected (one protected before the section existed is never stranded). */
export const pagesSectionShown = (lock: Pick<LockState, 'pagesSection'>, blocks: BlockMap): boolean => lock.pagesSection || hasProtectedPages(blocks);

/** The section's roots: the live protected pages no page above them protects, by title (`untitled` for one without). */
export function protectedRoots(blocks: BlockMap, untitled = ''): string[] {
  const title = (block: Block): string => block.text.trim() || untitled;
  return Object.values(blocks)
    .filter(block => ownProtected(blocks, block) && (block.parentId === null || !isLockedPage(blocks, block.parentId)))
    .sort((a, b) => title(a).localeCompare(title(b), undefined, { sensitivity: 'base' }) || (a.id < b.id ? -1 : 1))
    .map(block => block.id);
}

/** The protected pages' ids, sub-pages too, live or in the bin: those « Désactiver la section » unprotects (their own flag only). */
export const protectedPageIds = (blocks: BlockMap): string[] =>
  Object.values(blocks)
    .filter(block => block.kind === 'page' && block.locked === true && block.deletedAt === null)
    .map(block => block.id);

/**
 * The pages above a page as its breadcrumb shows them: in the section, from its root down (the
 * topmost protected page of its chain; what sits above that one is outside, and is not shown from in
 * here); else every one. `above` is the page's ancestors, the top-level one first (`ancestorPages`).
 */
export function trailInSection(blocks: BlockMap, pageId: string, above: readonly Block[]): readonly Block[] {
  if (!isLockedPage(blocks, pageId)) return above;
  const from = above.findIndex(page => page.locked === true);
  return from === -1 ? [] : above.slice(from);
}
