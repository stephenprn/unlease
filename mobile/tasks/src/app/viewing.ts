/**
 * The lists someone shares with this person to view (`core/sync/sharing`): their tasks are read
 * here, never ticked, starred, planned, put off, edited or binned. The library's door refuses those
 * writes anyway (`writeLocal`); the screens ask here so they never offer them, and what writes
 * without a screen (a widget's tick, a notification's answer, the day settled) so it never tries.
 */
import { useViewedRoots, viewedRoots } from '@shared/app/store/sharesStore';
import { TASK_LIST_TYPE } from '@unlease/tasks/sync/types';

/** The ids of the lists shared to view, read now. */
export const viewedLists = (): ReadonlySet<string> => viewedRoots(TASK_LIST_TYPE);

/** The same in a component, followed as the shares change. */
export const useViewedLists = (): ReadonlySet<string> => useViewedRoots(TASK_LIST_TYPE);
