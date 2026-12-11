/**
 * A locked place asks the fingerprint as it is come to, where this phone keeps it, but not right
 * after the person locked it themselves (« Verrouiller »): that would undo what they just did. The
 * lock shutting by itself (the app away a minute) still asks at once.
 */
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { closeLock, lockByHand, receiveLock, startLock } from '../../../../app/lock';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { LockPanel } from '../LockPanel';

const mockReadStamp = jest.fn(async () => '');
jest.mock('../../../../../specs/NativeSuiteLock', () => ({
  __esModule: true,
  default: {
    randomBytes: () => '',
    pbkdf2: async () => '',
    biometrics: () => 'ready',
    hasStamp: () => true,
    keepStamp: async () => true,
    readStamp: () => mockReadStamp(),
    forgetStamp: () => {},
    setSecure: () => {},
  },
}));

// Focused as soon as drawn, as the screen showing it is.
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

// A check as the lock's record holds it (16 bytes of salt, 32 of hash, base64url).
const CHECK = JSON.stringify({ v: 1, salt: 'AAAAAAAAAAAAAAAAAAAAAA', iterations: 1000, hash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' });

function show(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <GestureHandlerRootView>
        <SafeAreaProvider>
          <ThemeProvider>
            <LockPanel ghosts="notes" what="Your protected notes" />
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>,
    );
  });
  return tree;
}

beforeAll(() => {
  receiveLock({ check: CHECK, setAt: 1, section: true });
  startLock();
});

beforeEach(() => mockReadStamp.mockClear());

describe('the fingerprint asked by a locked place', () => {
  it('is asked at once when the lock shut by itself', () => {
    closeLock();
    const tree = show();
    expect(mockReadStamp).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('is not asked when the person just locked the place', () => {
    lockByHand();
    const tree = show();
    expect(mockReadStamp).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('is asked again the next time a locked place is come to', () => {
    lockByHand();
    const first = show();
    act(() => first.unmount());
    const tree = show();
    expect(mockReadStamp).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});
