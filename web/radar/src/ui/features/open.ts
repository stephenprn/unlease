/** Opening Radar's forms over the page they are opened from. */
import { getLocation, navigate } from '@shared/ui/router';
import { paths } from '../routes';

export const openNewSubject = (): void => navigate(paths.create, { background: getLocation().path });

export const openEditSubject = (id: string): void => navigate(paths.edit(id), { background: getLocation().path });
