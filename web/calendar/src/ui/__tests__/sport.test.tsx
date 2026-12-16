/**
 * Sport's sessions in Agenda: a layer off until turned on, listed only while the server runs Sport,
 * each session from its start to its end, opening its details with the way to Sport.
 */
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { instantToDay } from '@unlease/calendar/services/time';
import { SESSION_TYPE } from '@unlease/sport/models/session';
import { sessionFields } from '@unlease/sport/sync/entities';

import { freshLibrary } from '@test/library';
import { writeLocal } from '@shared/app/store/records';
import { setOnboarded, setServer, setServerApps } from '@shared/app/store/settings';
import { App } from '@shared/ui/App';
import { initHistory } from '@shared/ui/router';
import { usePrefsStore } from '../../app/store/prefs';

function open(path: string): void {
  history.replaceState(null, '', path);
  initHistory();
}

function aSession(start: number): void {
  writeLocal([
    {
      type: SESSION_TYPE,
      id: 's1',
      patch: sessionFields({ title: '', activity: 'running', routineId: null, startedAt: start, endedAt: start + 45 * 60_000, exercises: [], metrics: { distance: 5000 }, effort: null, note: '', strava: null, createdAt: start, trashedAt: null, deletedAt: null }),
    },
  ]);
}

describe('Sport in Agenda', () => {
  beforeEach(async () => {
    await freshLibrary();
    setOnboarded();
  });

  it('lists the layer only while the server runs Sport, off until turned on, then lays the session on its day', async () => {
    const start = new Date();
    start.setHours(7, 0, 0, 0);
    aSession(start.getTime());
    setServer({ url: 'https://unlease.example.org', token: 'jeton' });
    setServerApps(['calendar', 'tasks']);
    open(`/agenda/schedule/${instantToDay(start.getTime())}`);
    const { unmount } = render(<App />);
    await screen.findAllByRole('checkbox', { name: /Anniversaires/ });
    expect(screen.queryByRole('checkbox', { name: /Séances de sport/ })).not.toBeInTheDocument();
    unmount();

    setServerApps(['calendar', 'sport']);
    render(<App />);
    const toggle = (await screen.findAllByRole('checkbox', { name: /Séances de sport/ }))[0]!;
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('Course à pied')).not.toBeInTheDocument();
    usePrefsStore.setState({ sport: true });
    const main = screen.getByRole('main');
    expect(await within(main).findByText('Course à pied')).toBeInTheDocument();
  });
});
