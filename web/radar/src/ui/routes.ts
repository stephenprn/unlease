/**
 * Radar's places, all under `/radar`: the home (`/radar`, the subject with something new first), a
 * subject (`/radar/subject/<id>`), its form over it (`/radar/subject/<id>/edit`), a new subject's
 * (`/radar/new`), and the bin (`/radar/bin`). The Réglages are the shell's (`/radar/settings`).
 */
import { decodePart, type Route } from '@shared/ui/router';

declare module '@shared/ui/router' {
  interface Routes {
    readonly radar: object;
    readonly radarSubject: { readonly id: string };
    readonly radarEdit: { readonly id: string };
    readonly radarNew: object;
    readonly radarBin: object;
  }
}

export const RADAR_ROUTES = ['radar', 'radarSubject', 'radarEdit', 'radarNew', 'radarBin'] as const satisfies readonly Route['name'][];

export const HOME = '/radar';

export const paths = {
  home: HOME,
  subject: (id: string): string => `${HOME}/subject/${encodeURIComponent(id)}`,
  edit: (id: string): string => `${HOME}/subject/${encodeURIComponent(id)}/edit`,
  create: `${HOME}/new`,
  bin: `${HOME}/bin`,
} as const;

export function parseRadarRoute(path: string): Route | null {
  if (path === HOME) return { name: 'radar' };
  if (path === paths.create) return { name: 'radarNew' };
  if (path === paths.bin) return { name: 'radarBin' };
  const edit = /^\/radar\/subject\/([^/]+)\/edit$/.exec(path);
  if (edit) return { name: 'radarEdit', id: decodePart(edit[1]!) };
  const subject = /^\/radar\/subject\/([^/]+)$/.exec(path);
  if (subject) return { name: 'radarSubject', id: decodePart(subject[1]!) };
  return null;
}

export const isRadarPlace = (route: Route): boolean => route.name === 'radar' || route.name === 'radarSubject';
