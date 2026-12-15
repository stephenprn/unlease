/**
 * The engine as the app follows it on start: the end it holds of this same rest is taken (its
 * notification moved it while the app was closed), never an end it kept of an earlier rest.
 */
import { followEngine, resetEngine } from '@app/engine';
import { useRestStore } from '@app/store/rest';

import { hold } from '../../../../shared/__mocks__/NativeSportEngine';

jest.mock('@shared/data/repositories/stateRepository', () => ({ readPreferences: () => ({}), writePreference: jest.fn() }));

const REST = { sessionId: 's1', key: 'k', index: 1, startedAt: 1_000, endsAt: 91_000 };

async function started(): Promise<void> {
  const stop = followEngine();
  await Promise.resolve();
  await Promise.resolve();
  stop();
}

describe('the engine, followed on start', () => {
  beforeEach(() => {
    resetEngine();
    useRestStore.setState({ rest: REST });
  });

  it('takes the end its notification gave this rest', async () => {
    hold({ sessionId: 's1', endsAt: 106_000, after: 'k:1' });
    await started();
    expect(useRestStore.getState().rest?.endsAt).toBe(106_000);
  });

  it('ends the rest its notification skipped', async () => {
    hold({ sessionId: 's1', endsAt: 0, after: 'k:1' });
    await started();
    expect(useRestStore.getState().rest).toBeNull();
  });

  it('keeps its own rest over an end the engine kept of the set before', async () => {
    hold({ sessionId: 's1', endsAt: 31_000, after: 'k:0' });
    await started();
    expect(useRestStore.getState().rest).toEqual(REST);
  });
});
