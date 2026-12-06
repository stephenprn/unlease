/** A day typed in a field, in the order this browser's region writes dates. */
export { readTypedDay, typedDayOf } from '@unlease/tasks/services/days';

/** Whether this browser's region writes a date month first (« 07/19/2026 »). */
export function monthFirst(): boolean {
  try {
    const parts = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date(2026, 6, 19));
    return parts.findIndex(part => part.type === 'month') < parts.findIndex(part => part.type === 'day');
  } catch {
    return false;
  }
}
