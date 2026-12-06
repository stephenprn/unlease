/** The navigator, reachable from outside any screen. */
import { createNavigationContainerRef, StackActions } from '@react-navigation/native';

import type { RootStackParamList } from './types';

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export function navigate<K extends keyof RootStackParamList>(...args: undefined extends RootStackParamList[K] ? [screen: K, params?: RootStackParamList[K]] : [screen: K, params: RootStackParamList[K]]): void {
  if (!navigationRef.isReady()) return;
  // The overload spread keeps the params typed per screen.
  (navigationRef.navigate as (...a: unknown[]) => void)(...args);
}

/**
 * A screen opened anew on top once the navigator is ready (a share arriving as the app starts), even
 * over one of its kind (a shared task's form over another being written, which stays under it).
 */
export function pushWhenReady<K extends keyof RootStackParamList>(screen: K, params: RootStackParamList[K], tries = 30): void {
  if (navigationRef.isReady()) navigationRef.dispatch(StackActions.push(screen, params));
  else if (tries > 0) setTimeout(() => pushWhenReady(screen, params, tries - 1), 100);
}
