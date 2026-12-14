import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createSHA256, pbkdf2 } from 'hash-wasm';

import { fromBase64Url, toBase64Url } from '@unlease/core/services/bytes';
import { LOCK_ID, LOCK_TYPE, makeLockCheck } from '@unlease/core/services/lock';

import { freshLibrary } from '@test/library';
import { closeLock, isLockOpen, lockState, openLock } from '@shared/app/lock';
import { setQuery } from '@shared/app/store/search';
import { getRecord, writeLocal } from '@shared/app/store/records';
import { searchPages } from '../../app/hooks/usePageSearch';
import { childPagesOf, livePageIds, targetTitle, trashedPageIds } from '../../app/hooks/usePages';
import { pagesLibrary } from '../../app/store/blocks';
import { createPage, insertBlock, setPageLocked, trashPage } from '../../app/store/pages';
import { PagesSettingsSection } from '../features/settings/PagesSettings';
import { PageView } from '../features/pages/PageView';
import { PagesNavFoot } from '../PagesShell';
import { ProtectedScreen } from '../screens/ProtectedScreen';

const state = () => pagesLibrary();

/** A cheap check (the real one costs a second), read back by the app's own PBKDF2. */
async function setPassword(password: string): Promise<void> {
  const check = await makeLockCheck(
    {
      random: length => new Uint8Array(length).fill(7),
      pbkdf2: async (secret, salt, iterations) =>
        toBase64Url(await pbkdf2({ password: secret, salt: fromBase64Url(salt)!, iterations, hashLength: 32, hashFunction: createSHA256(), outputType: 'binary' })),
    },
    password,
    1000,
  );
  writeLocal([{ type: LOCK_TYPE, id: LOCK_ID, patch: { check, setAt: 1 } }]);
}

/** Maison (open) holding Banque (protected), which holds Codes; Journal, protected at the top. */
function shelf(): { maison: string; banque: string; codes: string; journal: string } {
  const maison = createPage({ title: 'Maison' });
  const banque = createPage({ title: 'Banque', parentId: maison });
  const codes = createPage({ title: 'Codes', parentId: banque });
  insertBlock(codes, codes, 0, { kind: 'text', text: 'Digicode 4512' });
  const journal = createPage({ title: 'Journal intime', locked: true });
  setPageLocked(banque, true);
  return { maison, banque, codes, journal };
}

describe('Pages’ protected section', () => {
  beforeEach(async () => {
    await freshLibrary();
    closeLock();
  });

  afterEach(() => {
    closeLock();
    setQuery('');
  });

  it('keeps its pages out of the tree, the home’s count, search, mentions and the bin while shut', () => {
    const { maison, banque, codes, journal } = shelf();
    expect(childPagesOf(state(), null)).toEqual([maison]);
    expect(childPagesOf(state(), maison)).toEqual([]);
    // Inside the section, a protected page's sub-pages are there.
    expect(childPagesOf(state(), banque)).toEqual([codes]);
    expect(livePageIds(state())).toEqual([maison]);
    expect(searchPages(state(), 'codes')).toEqual([]);
    expect(searchPages(state(), 'digicode')).toEqual([]);
    expect(searchPages(state(), 'digicode', 'protected', false)).toEqual([]);
    expect(searchPages(state(), 'digicode', 'protected', true).map(hit => hit.pageId)).toEqual([codes]);
    expect(targetTitle(state(), { type: 'page', id: codes })).toBe('Page protégée');
    trashPage(journal);
    expect(trashedPageIds(state(), false)).toEqual([]);
    expect(trashedPageIds(state(), true)).toEqual([journal]);
  });

  it('is born protected from the section, and goes back where it was once unprotected', () => {
    const { maison, banque } = shelf();
    setPageLocked(banque, false);
    expect(state().blocks[banque]!.parentId).toBe(maison);
    expect(childPagesOf(state(), maison)).toEqual([banque]);
  });

  it('shows the lock while shut, then its roots by title, and its row at the navigation’s foot', async () => {
    const user = userEvent.setup();
    shelf();
    await setPassword('ouvre-toi');
    const nav = render(<PagesNavFoot route={{ name: 'pagesProtected' }} onNavigate={() => {}} />);
    expect(screen.getByRole('link', { name: 'Protégées' })).toHaveAttribute('aria-current', 'page');
    nav.unmount();
    render(<ProtectedScreen />);
    expect(screen.queryByText('Banque')).toBeNull();
    expect(screen.getByText('Vos pages protégées s’ouvrent avec le mot de passe.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Mot de passe'), 'ouvre-toi');
    await user.click(screen.getByRole('button', { name: 'Déverrouiller' }));
    await waitFor(() => expect(screen.getByText('Banque')).toBeInTheDocument());
    const rows = screen.getAllByRole('link').map(link => link.textContent ?? '');
    expect(rows.findIndex(text => text.includes('Banque'))).toBeLessThan(rows.findIndex(text => text.includes('Journal intime')));
    expect(screen.queryByText('Maison')).toBeNull();
    expect(isLockOpen()).toBe(true);
  });

  it('draws a protected sub-page as « Page protégée » in an open page', async () => {
    const { maison } = shelf();
    render(<PageView id={maison} />);
    const link = screen.getByRole('link', { name: 'Page protégée' });
    expect(link).toBeInTheDocument();
    expect(screen.queryByText('Banque')).toBeNull();
  });

  it('turned off, asks the password and lets every page out in the same batch', async () => {
    const user = userEvent.setup();
    const { maison, banque, journal } = shelf();
    await setPassword('ouvre-toi');
    render(<PagesSettingsSection />);
    const toggle = screen.getByRole('switch', { name: 'Section protégée' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await user.click(toggle);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Mot de passe'), 'ouvre-toi');
    await user.click(within(dialog).getByRole('button', { name: 'Désactiver' }));
    await waitFor(() => expect(state().blocks[banque]!.locked).toBe(false));
    expect(state().blocks[journal]!.locked).toBe(false);
    expect(lockState().pagesSection).toBe(false);
    expect(childPagesOf(state(), maison)).toEqual([banque]);
    expect(getRecord(LOCK_TYPE, LOCK_ID)?.clocks.pagesSection).toBe(getRecord('block', banque)?.clocks.locked);
  });

  it('turned on with no page, shows in the navigation', async () => {
    const user = userEvent.setup();
    await setPassword('ouvre-toi');
    await openLock('ouvre-toi');
    render(<PagesSettingsSection />);
    await user.click(screen.getByRole('switch', { name: 'Section protégée' }));
    expect(lockState().pagesSection).toBe(true);
    render(<PagesNavFoot route={{ name: 'pages' }} onNavigate={() => {}} />);
    expect(screen.getByRole('link', { name: 'Protégées' })).toBeInTheDocument();
  });
});
