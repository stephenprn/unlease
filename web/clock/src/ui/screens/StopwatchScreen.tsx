/**
 * « Chronomètre » on the web (the phone's `StopwatchTab`): the time large (minutes and seconds, the
 * hundredths at half that in the second ink, all in tabular figures so nothing shifts as they turn),
 * the lap under way under it; two large buttons drawn by their glyphs alone, as on the phone (the
 * lap's flag running or reset paused, and play or pause, each named under the pointer); then the laps, newest first, each its own time and the
 * whole time at its end, the fastest and the slowest named once there are three. Space starts and
 * pauses it, L takes a lap (`stopwatchKey`). This browser keeps it: it counts on across a reload.
 */
import { useMemo, useState } from 'react';

import { getLocale, t, tc } from '@unlease/core/i18n';
import { currentLap, elapsed, isReset, isRunning, lapRows, type LapRow } from '@unlease/clock/models/stopwatch';
import { stopwatchClock, stopwatchParts, stopwatchSentence } from '@unlease/clock/services/timers';

import { Button } from '@shared/ui/components/Button';
import { useStuckFootEdge } from '@shared/ui/components/scrollEdges';
import { isEditable } from '@shared/ui/dom';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { useFrameTime } from '../../app/hooks/useTick';
import { lapStopwatch, pauseStopwatch, resetStopwatch, startStopwatch, useToolsStore } from '../../app/store/tools';
import styles from '../clock.module.css';
import { RollingFigure } from '../features/stopwatch/RollingFigure';
import { StopwatchDial } from '../features/stopwatch/StopwatchDial';
import tools from '../features/tools.module.css';

/** The stopwatch's keys, on its page with no field or control in hand: Space starts or pauses it, L takes a lap. True when taken. */
export function stopwatchKey(event: KeyboardEvent): boolean {
  const target = event.target;
  // A control in hand answers Space itself (a button presses).
  if (isEditable(target) || (target instanceof HTMLElement && target.closest('button, a, [role="button"], [role="switch"], [role="slider"]'))) return false;
  const watch = useToolsStore.getState().stopwatch;
  if (event.key === ' ') {
    if (isRunning(watch)) pauseStopwatch();
    else startStopwatch();
    return true;
  }
  if (event.key.toLowerCase() === 'l' && isRunning(watch)) {
    lapStopwatch();
    return true;
  }
  return false;
}

function LapLine({ row, fresh, longest }: { row: LapRow; fresh: boolean; longest: number }) {
  const tag = row.fastest ? t('Fastest') : row.slowest ? t('Slowest') : '';
  return (
    <li className={tools.lap} data-fresh={fresh || undefined}>
      <span className={tools.lapName}>
        <span className="t-label">{t('Lap {number}', { number: row.number })}</span>
        {/* Its length against the longest lap: the laps compared at a glance. */}
        <span className={tools.lapBar} data-tag={row.fastest ? 'fastest' : row.slowest ? 'slowest' : undefined} style={{ ['--share' as string]: `${Math.max(4, Math.round((row.lap / Math.max(1, longest)) * 100))}%` }} aria-hidden="true" />
        {tag ? (
          <span className={`${tools.lapTag} t-meta-strong`} data-tag={row.fastest ? 'fastest' : 'slowest'}>
            {tag}
          </span>
        ) : null}
      </span>
      <span className={tools.lapTime}>{stopwatchClock(row.lap)}</span>
      <span className={`${tools.lapSplit} t-meta`}>{stopwatchClock(row.split)}</span>
    </li>
  );
}

export function StopwatchScreen() {
  const watch = useToolsStore(s => s.stopwatch);
  const running = isRunning(watch);
  const reset = isReset(watch);
  const now = useFrameTime(running);
  const total = elapsed(watch, now);
  const [main, hundredths] = stopwatchParts(total);
  const rows = useMemo(() => lapRows(watch), [watch]);
  const lap = currentLap(watch, now);
  const longest = useMemo(() => rows.reduce((most, row) => Math.max(most, row.lap), 0), [rows]);
  // The laps there as the page opened stay still; one taken here slides in.
  const [seen] = useState(watch.laps.length);
  // Play alone at zero; started, it narrows to its half as the lap's flag settles in beside it. The
  // second button's glyph (the lap running, reset paused) is kept as it fades away.
  const two = running || !reset;
  const [secondKind, setSecondKind] = useState<'lap' | 'reset'>(running || reset ? 'lap' : 'reset');
  const wanted = running ? 'lap' : 'reset';
  if (two && wanted !== secondKind) setSecondKind(wanted);
  // A phone-sized window lays it out as the phone: the bezel alone at the screen's heart, the laps under
  // it once there are some, the two buttons pinned over the tab bar (a hairline while laps run under them).
  const narrow = useMedia(NARROW);
  const footEdge = useStuckFootEdge();

  const laps =
    rows.length > 0 ? (
      <ol className={tools.laps} aria-label={t('Laps')}>
        {rows.map(row => (
          <LapLine key={row.number} row={row} fresh={row.number > seen} longest={longest} />
        ))}
      </ol>
    ) : null;

  return (
    <div className={`${styles.screen} ${tools.watchScreen}`} data-laps={rows.length > 0 || undefined}>
      <h1 className="sr-only">{t('Stopwatch')}</h1>
      <div className={tools.face} role="timer" aria-label={reset ? t('Stopwatch at zero') : stopwatchSentence(total)}>
        <StopwatchDial watch={watch} now={now}>
        <p className={tools.figure} aria-hidden="true" data-held={(!running && !reset) || undefined} data-long={main.length > 5 || undefined}>
          <span className={tools.figureMain}>
            <RollingFigure text={main} />
          </span>
          <span className={tools.figureHundredths}>{`${getLocale() === 'fr' ? ',' : '.'}${hundredths}`}</span>
        </p>
        <p className={`${tools.lapNow} t-body-strong`} aria-hidden="true">
          {watch.laps.length > 0 ? `${t('Lap {number}', { number: watch.laps.length + 1 })} · ${stopwatchClock(lap)}` : '\u00A0'}
        </p>
        </StopwatchDial>
      </div>

      {narrow ? laps : null}

      <div ref={narrow ? footEdge : undefined} className={tools.watchActions} data-two={two || undefined}>
        <div className={tools.watchSecond} inert={!two || undefined} aria-hidden={!two || undefined}>
          {secondKind === 'lap' ? (
            <Button kind="tonal" icon="flag" iconOnly iconSize={32} stretch onClick={() => lapStopwatch()}>
              {t('Lap')}
            </Button>
          ) : (
            <Button kind="tonal" icon="restore" iconOnly iconSize={32} stretch onClick={resetStopwatch}>
              {t('Reset')}
            </Button>
          )}
        </div>
        <div className={tools.watchFirst}>
          {running ? (
            <Button icon="pause" iconOnly iconSize={32} stretch onClick={() => pauseStopwatch()}>
              {t('Pause')}
            </Button>
          ) : (
            <Button icon="go" iconOnly iconSize={32} stretch onClick={() => startStopwatch()}>
              {reset ? tc('timer', 'Start') : t('Resume')}
            </Button>
          )}
        </div>
      </div>

      {narrow ? null : laps}
    </div>
  );
}
