/**
 * Radar's places as the shell draws them, and its frame: the navigation (the subjects followed, each
 * marked while it holds something unread; the bin at its foot; Réglages and the Administration are
 * the shell's), « Suivre un sujet » beside the search and as the pebble at the foot of a phone-sized
 * window, a subject's form over the page it was opened from, the tab's title.
 */
import { useMemo, useState, type AnimationEvent } from 'react';

import { t } from '@unlease/core/i18n';
import { subjectStates } from '@unlease/radar/services/subjects';

import { useMinute } from '@shared/app/hooks/useMinute';
import { Icon } from '@shared/ui/components/Icon';
import { useLeaving, usePresence } from '@shared/ui/components/presence';
import { NavAction, NavGlyph, NavRow } from '@shared/ui/navigation/NavParts';
import shell from '@shared/ui/navigation/shell.module.css';
import { goBack, parseRoute, type Arrival, type Route } from '@shared/ui/router';
import { briefingList, subjectList, useRadarStore } from '../app/store/library';
import { openNewSubject } from './features/open';
import { SubjectMark } from './features/SubjectMark';
import { SubjectEditor } from './features/SubjectEditor';
import { HOME, isRadarPlace, paths } from './routes';
import { BinScreen } from './screens/BinScreen';
import { SubjectScreen } from './screens/SubjectScreen';
import styles from './radar.module.css';

export function RadarScreen({ route }: { route: Route }) {
  switch (route.name) {
    case 'radarBin':
      return <BinScreen />;
    case 'radarSubject':
      return <SubjectScreen id={route.id} />;
    case 'radar':
      return <SubjectScreen id={null} />;
    default:
      return null;
  }
}

/** A subject's form lies over the page it was opened from, else over the subject (or the home). */
export function radarPageUnder(route: Route, background: string | undefined): Route | null {
  if (route.name !== 'radarEdit' && route.name !== 'radarNew') return null;
  if (background) return parseRoute(new URL(background, location.origin).pathname);
  return route.name === 'radarEdit' ? { name: 'radarSubject', id: route.id } : { name: 'radar' };
}

export function radarPathOf(route: Route): string {
  switch (route.name) {
    case 'radarSubject':
      return paths.subject(route.id);
    case 'radarEdit':
      return paths.edit(route.id);
    case 'radarNew':
      return paths.create;
    case 'radarBin':
      return paths.bin;
    default:
      return HOME;
  }
}

export { isRadarPlace };

/** The tab names the subject on screen, or the form over it. */
export function useRadarTitle(page: Route, overlay: Route): string | null {
  const subject = useRadarStore(state => (page.name === 'radarSubject' ? state.subjects[page.id] : undefined));
  if (overlay.name === 'radarNew') return t('Follow a subject');
  if (page.name === 'radarBin') return t('Bin');
  return subject?.title ?? null;
}

export function radarStillThere(route: Route): boolean {
  if (route.name !== 'radarSubject' && route.name !== 'radarEdit') return true;
  const subject = useRadarStore.getState().subjects[route.id];
  return subject !== undefined && subject.deletedAt === null && subject.trashedAt === null;
}

export function RadarNav({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  const now = useMinute();
  const subjects = useRadarStore(state => state.subjects);
  const briefings = useRadarStore(state => state.briefings);
  const settings = useRadarStore(state => state.settings);
  const states = useMemo(() => subjectStates(Object.values(subjects), Object.values(briefings), settings, now), [subjects, briefings, settings, now]);
  const shownId = useShownSubjectId(route);
  return (
    <>
      {states.map(({ subject, unread, resting }) => (
        <NavRow
          key={subject.id}
          to={paths.subject(subject.id)}
          label={subject.title}
          leading={<SubjectMark subject={subject} recede={resting} />}
          trailing={
            unread || resting ? (
              <span className={styles.navState}>
                {resting ? <Icon name={subject.paused ? 'pause' : 'flag'} size={18} /> : null}
                {unread ? <span className={styles.navDot} role="img" aria-label={t('New')} /> : null}
              </span>
            ) : undefined
          }
          current={shownId === subject.id}
          onNavigate={onNavigate}
        />
      ))}
      <NavAction
        label={t('Follow a subject')}
        icon="plus"
        onClick={() => {
          openNewSubject();
          onNavigate();
        }}
      />
    </>
  );
}

/** The subject the home shows: the address's, else the first in the chips' order. */
export function useShownSubjectId(route: Route): string | null {
  const now = useMinute();
  const first = useRadarStore(state => subjectStates(subjectList(state), briefingList(state), state.settings, now)[0]?.subject.id ?? null);
  if (route.name === 'radarSubject' || route.name === 'radarEdit') return route.id;
  return route.name === 'radar' ? first : null;
}

export function RadarNavFoot({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  return <NavRow to={paths.bin} label={t('Bin')} leading={<NavGlyph name="trash" />} current={route.name === 'radarBin'} onNavigate={onNavigate} />;
}

export function RadarHeaderActions({ route }: { route: Route }) {
  if (!isRadarPlace(route)) return null;
  const label = t('Follow a subject');
  return (
    <button type="button" className={`${shell.classify} paper`} onClick={openNewSubject} aria-label={label} data-tip={label}>
      <Icon name="plus" size={20} />
      <span className={shell.classifyLabel}>{label}</span>
    </button>
  );
}

const BAR_EXIT_MS = 200;

export function RadarBottomBar({ route, enter }: { route: Route; enter: Arrival | null }) {
  const { present, closing, done } = usePresence(isRadarPlace(route), BAR_EXIT_MS);
  const [arrival] = useState(enter);
  if (!present) return null;
  const gone = (event: AnimationEvent<HTMLDivElement>): void => {
    if (closing && event.target === event.currentTarget) done();
  };
  return (
    <div className={`${shell.bottomBar} paper`} data-enter={(!closing && arrival) || undefined} data-closing={closing || undefined} inert={closing} onAnimationEnd={gone}>
      <div className={shell.bottomActions} />
      <button type="button" className={shell.fab} data-pebble-under={0} aria-label={t('Follow a subject')} onClick={openNewSubject}>
        <Icon name="plus" size={26} />
      </button>
    </div>
  );
}

const EXIT_MS = 340;
const NEW = '\u0000new';

export function RadarOverlays({ route, pagePath }: { route: Route; pagePath: string }) {
  const edited = useLeaving(route.name === 'radarEdit' ? route.id : route.name === 'radarNew' ? NEW : null, EXIT_MS);
  const close = (): void => goBack(pagePath);
  return edited.value !== null ? <SubjectEditor key={edited.value} id={edited.value === NEW ? null : edited.value} closing={edited.leaving} under={pagePath} onClose={close} /> : null;
}
