import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { briefingFields } from '@unlease/radar/sync/entities';
import { BRIEFING_TYPE } from '@unlease/radar/sync/types';

import { freshLibrary } from '@test/library';
import { getRecord, mergeRemote } from '@shared/app/store/records';
import { setQuery } from '@shared/app/store/search';
import { setOnboarded } from '@shared/app/store/settings';
import { App } from '@shared/ui/App';
import { getLocation, initHistory } from '@shared/ui/router';
import { createSubject } from '../../app/store/actions';
import { useRadarStore } from '../../app/store/library';

function open(path: string): void {
  history.replaceState(null, '', path);
  initHistory();
}

/** A briefing as the server writes one, under a clock of its own. */
function serverBriefing(id: string, subjectId: string, at: number): void {
  const fields = briefingFields({
    subjectId,
    at,
    since: null,
    lang: 'fr',
    headline: 'Le tirage des barrages est fait.',
    points: [
      { text: 'L’Italie jouera le pays de Galles.', sources: [1, 0] },
      { text: 'La billetterie rouvre bientôt.', sources: [0] },
    ],
    sources: [
      { url: 'https://news.example.org/a', title: 'Barrages : le tirage', site: 'Harbor Sport', lang: 'fr', day: '2026-11-29' },
      { url: 'https://calcio.example.it/b', title: 'Spareggi, il sorteggio', site: 'Il Pallone', lang: 'it', day: null },
    ],
    dates: [{ day: '2027-03-26', time: '20:45', title: 'Pays de Galles – Italie' }],
    important: true,
    deletedAt: null,
  });
  mergeRemote([{ type: BRIEFING_TYPE, id, fields, clocks: Object.fromEntries(Object.keys(fields).map(key => [key, `${String(at).padStart(13, '0')}-0000-server`])) }]);
}

describe('Radar’s web app', () => {
  beforeEach(async () => {
    await freshLibrary();
    setOnboarded();
  });

  afterEach(() => {
    setQuery('');
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('says what goes here while nothing is followed, and follows a subject from its form, asking the server to search it once it has a key', async () => {
    const user = userEvent.setup();
    open('/radar');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Aucun sujet suivi' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Suivre un sujet' })[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Suivre un sujet' });
    // Sent empty: says what is missing, writes nothing.
    await user.click(within(dialog).getByRole('button', { name: 'Suivre' }));
    expect(await within(dialog).findByText('Tapez ce que vous voulez suivre.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Sujet' }), 'Euro 2026');
    await user.click(within(dialog).getByRole('button', { name: 'Suivre' }));
    const subject = Object.values(useRadarStore.getState().subjects)[0]!;
    expect(subject).toMatchObject({ title: 'Euro 2026', every: 'day', notify: true, lang: 'fr' });
    expect(subject.refreshAsked).not.toBeNull();
    await waitFor(() => expect(getLocation().path).toBe(`/radar/subject/${subject.id}`));
    expect(await screen.findByRole('heading', { level: 1, name: 'Euro 2026' })).toBeInTheDocument();
    // No server with Claude's key here: the notice says it waits for one, and no subject claims to be read.
    expect(screen.getByText(/dès qu.une clé sera ajoutée/)).toBeInTheDocument();
    expect(screen.queryByText(/Claude lit l’actualité de ce sujet/)).not.toBeInTheDocument();
  });

  it('shows the latest briefing with its numbered sources and dates, marks it new, then counts it read', async () => {
    const id = createSubject({ title: 'Euro 2026', every: 'day', notifyAt: null, notify: true, endsOn: null });
    serverBriefing('b1', id, Date.now() + 1000);
    open(`/radar/subject/${id}`);
    render(<App />);
    const sheet = (await screen.findByRole('heading', { level: 2, name: 'Le tirage des barrages est fait.' })).closest('article')!;
    expect(within(sheet).getByText('Nouveau')).toBeInTheDocument();
    expect(within(sheet).getByText('Important')).toBeInTheDocument();
    // Numbered in the order the points first cite them: the Italian page first.
    expect(within(sheet).getByRole('link', { name: 'Source 1 : Il Pallone' })).toHaveAttribute('href', 'https://calcio.example.it/b');
    const sources = within(within(sheet).getByRole('region', { name: 'Sources' })).getAllByRole('link');
    expect(sources.map(link => link.getAttribute('href'))).toEqual(['https://calcio.example.it/b', 'https://news.example.org/a']);
    expect(within(sheet).getByText('IT')).toBeInTheDocument();
    expect(within(sheet).getByRole('link', { name: 'Ajouter à l’agenda' }).getAttribute('href')).toContain('/agenda/new?title=Pays%20de%20Galles');
    await waitFor(() => expect(getRecord('subject', id)?.fields.readAt).not.toBeNull(), { timeout: 3000 });
  });

  it('finds a subject by the words of its briefings', async () => {
    const id = createSubject({ title: 'Euro 2026', every: 'day', notifyAt: null, notify: true, endsOn: null });
    createSubject({ title: 'Mistral AI', every: 'week', notifyAt: null, notify: true, endsOn: null });
    serverBriefing('b1', id, Date.now() + 1000);
    open('/radar');
    render(<App />);
    act(() => setQuery('galles'));
    const results = await screen.findByRole('region', { name: 'Résultats de la recherche' });
    expect(within(results).getAllByRole('link').map(link => link.textContent)).toEqual([expect.stringContaining('Euro 2026')]);
  });
});
