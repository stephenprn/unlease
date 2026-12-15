/**
 * The rest between sets, above everything else of the session: its countdown large (tabular), a
 * track that drains, « −15 s », « +15 s » and « Passer » as large buttons. At its end the page says it
 * as the settings ask (`app/alert`): the screen flashes, growing, in the primary's wash over the
 * whole window; the phone vibrates; a sound swells. « Série suivante » ends it. Once the alert has
 * played, the panel stays, counting the time since the rest ended, until the next set is ticked.
 */
import { useEffect, useRef, useState } from 'react';

import { t, tc } from '@unlease/core/i18n';
import { REST_NUDGE, restLeft, restProgress } from '@unlease/sport/services/rest';
import { formatClockTime } from '@unlease/sport/services/units';

import { OutlinedBox } from '@shared/ui/components/Outline';
import { Button } from '@shared/ui/components/Button';
import { useTick } from '../../app/useTick';
import { runAlert, unlockSound } from '../../app/alert';
import { useSportStore } from '../../app/store/library';
import { endRest, nudgeRest, useRestStore } from '../../app/store/rest';
import styles from '../sport.module.css';

/** The flash over the window: its strength set each frame by the alert, nothing once over. */
function Flash({ strength }: { readonly strength: number }) {
  if (strength <= 0) return null;
  return <div className={styles.flash} style={{ opacity: Math.min(0.85, 0.15 + strength * 0.7) }} aria-hidden="true" />;
}

export function RestPanel({ sessionId }: { readonly sessionId: string }) {
  const rest = useRestStore(state => state.rest);
  const settings = useSportStore(state => state.settings);
  const mine = rest && rest.sessionId === sessionId ? rest : null;
  const now = useTick(250, mine !== null);
  const [flash, setFlash] = useState(0);
  const alerted = useRef<number | null>(null);
  const over = mine !== null && now >= mine.endsAt;

  // Its end said once per rest (a rest given more time is a new end), only in a tab that is shown.
  useEffect(() => {
    if (!mine || !over || alerted.current === mine.endsAt) return undefined;
    if (document.visibilityState !== 'visible' || now - mine.endsAt > 30_000) return undefined;
    alerted.current = mine.endsAt;
    const run = runAlert(mine.endsAt, settings, setFlash);
    return () => run.stop();
  }, [mine, over, now, settings]);

  if (!mine) return null;
  const left = restLeft(mine, now);
  return (
    <>
      <Flash strength={flash} />
      <OutlinedBox kind="panel" lift="card" className={`${styles.rest} paper`} data-over={over || undefined} role="timer" aria-label={over ? t('Rest over') : t('Rest')}>
        <div className={styles.restHead}>
          <span className={`${styles.restLabel} t-meta-strong`}>{over ? t('Rest over') : t('Rest')}</span>
          <span className={`${styles.restFigure} tabular`} aria-live={left <= 3 && left > 0 ? 'polite' : 'off'}>
            {over ? `+${formatClockTime(-left)}` : formatClockTime(left)}
          </span>
        </div>
        <div className={styles.restTrack} aria-hidden="true">
          <span className={styles.restDrain} style={{ inlineSize: `${(1 - restProgress(mine, now)) * 100}%` }} />
        </div>
        <div className={styles.restActions}>
          {over ? null : (
            <>
              <Button kind="tonal" onClick={() => nudgeRest(-REST_NUDGE)} className={styles.bigButton}>
                {t('−{seconds} s', { seconds: REST_NUDGE })}
              </Button>
              <Button kind="tonal" onClick={() => nudgeRest(REST_NUDGE)} className={styles.bigButton}>
                {t('+{seconds} s', { seconds: REST_NUDGE })}
              </Button>
            </>
          )}
          <Button
            kind={over ? 'filled' : 'text'}
            icon={over ? 'go' : undefined}
            onClick={() => {
              unlockSound();
              endRest(sessionId);
            }}
            className={styles.bigButton}
          >
            {over ? t('Next set') : tc('rest', 'Skip')}
          </Button>
        </div>
      </OutlinedBox>
    </>
  );
}
