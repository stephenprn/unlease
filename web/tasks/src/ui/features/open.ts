/**
 * Opening Tasks' overlays over the page they were opened from: a task, a new one, the day's planner
 * and its review. Opened from another overlay, they lie over the same page.
 */
import { getLocation, navigate } from '@shared/ui/router';
import { paths } from '../routes';

/** The page under whatever is open: an overlay's own page, else the address. */
export const pageHere = (): string => {
  const here = getLocation();
  return here.state.background ?? `${here.path}${here.search}`;
};

export const openTask = (id: string): void => navigate(paths.task(id), { background: pageHere() });

/** A new task in the list shown (`list=<id>`), planned for today from the day (`today=1`). */
export const openNewTask = (options: { readonly listId?: string | null; readonly today?: boolean } = {}): void => {
  const query = [options.listId ? `list=${encodeURIComponent(options.listId)}` : '', options.today ? 'today=1' : ''].filter(Boolean).join('&');
  navigate(`${paths.create}${query ? `?${query}` : ''}`, { background: pageHere() });
};

export const openPlanner = (): void => navigate(paths.plan, { background: pageHere() });

export const openReview = (day?: string | null): void => navigate(paths.review(day), { background: pageHere() });
