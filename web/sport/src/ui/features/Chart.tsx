/**
 * Progress drawn, the same layout as the phone's (`services/progress`'s `chartLayout`): a line through
 * each session's best, its points on it, three or four gridlines at round values with their figures,
 * the first and last days under it; the newest point ringed. Lines in the primary's ink, so a chart
 * reads as what is kept, never as an alarm. Weeks are bars, the current one in the primary.
 */
import { useId, useMemo } from 'react';

import { t } from '@unlease/core/i18n';
import { formatDay, formatIsoDay } from '@unlease/core/services/format';
import { chartLayout, type Point, type WeekTotal } from '@unlease/sport/services/progress';
import { formatLength } from '@unlease/sport/services/units';

import styles from '../sport.module.css';

const WIDTH = 640;
const HEIGHT = 220;
const PAD = { left: 52, right: 16, top: 16, bottom: 30 } as const;

export function LineChart({ points, format, label, now }: { readonly points: readonly Point[]; readonly format: (value: number) => string; readonly label: string; readonly now: number }) {
  const layout = useMemo(() => chartLayout(points), [points]);
  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (share: number): number => PAD.left + share * innerW;
  const y = (share: number): number => PAD.top + (1 - share) * innerH;
  const line = layout.points.map((p, index) => `${index === 0 ? 'M' : 'L'}${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`).join('');
  const last = layout.points[layout.points.length - 1];
  const first = points[0];
  const end = points[points.length - 1];
  return (
    <figure className={styles.chart}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label} className={styles.chartSvg}>
        {layout.ticks.map(tick => {
          const at = y(layout.high > layout.low ? (tick - layout.low) / (layout.high - layout.low) : 0.5);
          return (
            <g key={tick}>
              <line x1={PAD.left} x2={WIDTH - PAD.right} y1={at} y2={at} className={styles.chartGrid} />
              <text x={PAD.left - 8} y={at + 4} className={`${styles.chartTick} tabular`} textAnchor="end">
                {format(tick)}
              </text>
            </g>
          );
        })}
        {layout.points.length > 1 ? <path d={line} className={styles.chartLine} /> : null}
        {layout.points.map(p => (
          <circle key={p.point.sessionId} cx={x(p.x)} cy={y(p.y)} r={p === last ? 6 : 4} className={p === last ? styles.chartLast : styles.chartPoint}>
            <title>{`${formatDay(p.point.at, now)} · ${format(p.point.value)}`}</title>
          </circle>
        ))}
        {first && end ? (
          <>
            {/* One session alone stands in the middle: its day goes under it. */}
            <text x={end === first ? PAD.left + (WIDTH - PAD.left - PAD.right) / 2 : PAD.left} y={HEIGHT - 8} className={styles.chartTick} textAnchor={end === first ? 'middle' : 'start'}>
              {formatDay(first.at, now)}
            </text>
            {end !== first ? (
              <text x={WIDTH - PAD.right} y={HEIGHT - 8} className={styles.chartTick} textAnchor="end">
                {formatDay(end.at, now)}
              </text>
            ) : null}
          </>
        ) : null}
      </svg>
    </figure>
  );
}

/** The weeks' time in bars, oldest first, this week in the primary; a week without a session a hairline. */
export function WeekBars({ weeks }: { readonly weeks: readonly WeekTotal[] }) {
  const title = useId();
  const most = Math.max(1, ...weeks.map(week => week.seconds));
  const current = weeks[weeks.length - 1]?.week;
  return (
    <figure className={styles.weeks} aria-labelledby={title}>
      <h2 id={title} className={`${styles.sectionTitle} t-section`}>
        {t('Time spent each week')}
      </h2>
      <ol className={styles.weekBars}>
        {weeks.map(week => (
          <li key={week.week} className={styles.weekBar} data-current={week.week === current || undefined}>
            <span className={styles.weekFill} style={{ blockSize: `${Math.max(2, (week.seconds / most) * 100)}%` }} data-empty={week.seconds === 0 || undefined} />
            <span className="sr-only">{t('Week of {day}: {time}', { day: formatIsoDay(week.week), time: formatLength(week.seconds) })}</span>
          </li>
        ))}
      </ol>
      {weeks.length > 1 ? (
        <figcaption className={`${styles.weekDays} t-meta`} aria-hidden="true">
          <span>{formatIsoDay(weeks[0]!.week)}</span>
          <span>{t('This week')}</span>
        </figcaption>
      ) : null}
    </figure>
  );
}
