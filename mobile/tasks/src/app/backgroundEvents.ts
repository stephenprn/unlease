/** A task's « Fait » or « Demain » pressed while the app is closed, in Notifee's headless JS context. */
import type { Event } from '@notifee/react-native';

import { readEvent } from '@platform/notifications';

import { bootstrap } from './bootstrap';
import { answerNotice } from './notices';

export async function handleBackgroundEvent(event: Event): Promise<void> {
  const read = readEvent(event);
  if (!read || (read.kind !== 'done' && read.kind !== 'tomorrow')) return;
  if (!bootstrap().ok) return;
  await answerNotice(read);
}
