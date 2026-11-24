/**
 * Subscriptions read again when asked: « Tout relire » in « Autres agendas » (offered from two of
 * them) says what failed, and a pull of Agenda's views reads them quietly, a failure said on a slip
 * that leads to them.
 */
import { Linking } from 'react-native';
import { act } from 'react-test-renderer';

import { readFeedsAgain } from '@app/feedReading';
import { writeLocal } from '@app/store/libraryStore';
import { setServer } from '@shared/app/store/settingsStore';
import { useUiStore } from '@shared/app/store/uiStore';
import { navigationRef } from '@ui/navigation/navigationRef';

import { __reset as resetIntake } from '../../../../../shared/__mocks__/NativeIntake';
import { __reset as resetSuite } from '../../../../../shared/__mocks__/NativeSuiteLink';
import { boot, fakeFetch, pressableWithText, settle, textOf, unmountAll } from './harness';

jest.useFakeTimers();

const feed = (id: string, position: string) => ({ type: 'calendarFeed' as const, id, patch: { kind: 'ics', name: id, url: `https://example.org/${id}.ics`, account: '', color: 'sage', hidden: false, position, refreshedAt: null, error: '', createdAt: 1, deletedAt: null } });

describe('Agenda, its subscriptions read again', () => {
  let outcome = { read: 1, failed: 1 };
  let asked = 0;

  beforeEach(() => {
    resetIntake();
    resetSuite();
    asked = 0;
    global.fetch = jest.fn((input: string, init?: { body?: unknown }) => {
      if (new URL(input).pathname === '/api/calendar/feeds/refresh') {
        asked += 1;
        return Promise.resolve(new Response(JSON.stringify(outcome), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return fakeFetch(input, init);
    }) as unknown as typeof fetch;
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
    jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(false);
  });

  afterAll(unmountAll);

  it('reads them all from « Autres agendas » and says what failed', async () => {
    const tree = await boot({ onboarded: true, prepare: () => writeLocal([feed('club', 'a1'), feed('work', 'a2')]) });
    await act(async () => setServer({ url: 'https://suite.test', token: 'jeton' }));
    await act(async () => navigationRef.navigate('Feeds'));
    await settle();
    expect(textOf(tree)).toContain('Tout relire');
    outcome = { read: 1, failed: 1 };
    await act(async () => {
      pressableWithText(tree, 'Tout relire').props.onPress();
    });
    await settle();
    expect(asked).toBe(1);
    expect(useUiStore.getState().snack).toMatchObject({ tone: 'warning' });
    expect(useUiStore.getState().snack!.message.replace(/ /g, ' ')).toBe('1 agenda n’a pas pu être lu');

    // A pull: quiet when all went well, a failure leading to the subscriptions.
    await act(async () => useUiStore.setState({ snack: null }));
    outcome = { read: 2, failed: 0 };
    await act(async () => readFeedsAgain({ quiet: true }));
    expect(asked).toBe(2);
    expect(useUiStore.getState().snack).toBeNull();
    outcome = { read: 1, failed: 1 };
    const see = jest.fn();
    await act(async () => readFeedsAgain({ quiet: true, see }));
    await act(async () => useUiStore.getState().snack!.action!.run());
    expect(see).toHaveBeenCalled();
    await act(async () => setServer(null));
  });
});
