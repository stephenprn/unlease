/**
 * Progress drawn on the phone, the same layout as the web's (`chartLayout`): a line through each
 * session's best in the primary's ink, its points on it, round gridlines with their figures, the
 * first and last days under it, the newest point filled. The weeks as bars, this week in the primary.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { t } from '@unlease/core/i18n';
import { formatDay, formatIsoDay } from '@unlease/core/services/format';
import { SHAPES } from '@unlease/design/shapes';
import { chartLayout, type Point, type WeekTotal } from '@unlease/sport/services/progress';
import { formatLength } from '@unlease/sport/services/units';
import { AppText } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

const HEIGHT = 200;
const PAD = { left: 48, right: 12, top: 12, bottom: 26 } as const;

export function LineChart({ points, format, label, now }: { points: readonly Point[]; format: (value: number) => string; label: string; now: number }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const layout = useMemo(() => chartLayout(points), [points]);
  const onLayout = (event: LayoutChangeEvent): void => setWidth(event.nativeEvent.layout.width);
  const innerW = Math.max(1, width - PAD.left - PAD.right);
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (share: number): number => PAD.left + share * innerW;
  const y = (share: number): number => PAD.top + (1 - share) * innerH;
  const line = layout.points.map((p, index) => `${index === 0 ? 'M' : 'L'}${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`).join('');
  const last = layout.points[layout.points.length - 1];
  const first = points[0];
  const end = points[points.length - 1];
  return (
    <View onLayout={onLayout} accessibilityRole="image" accessibilityLabel={label} style={{ height: HEIGHT }}>
      {width > 0 ? (
        <Svg width={width} height={HEIGHT}>
          {layout.ticks.map(tick => {
            const at = y(layout.high > layout.low ? (tick - layout.low) / (layout.high - layout.low) : 0.5);
            return (
              <React.Fragment key={tick}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={at} y2={at} stroke={theme.color.hairline} strokeWidth={1} />
                <SvgText x={PAD.left - 6} y={at + 4} fontSize={11} fill={theme.color.inkMuted} textAnchor="end" fontFamily="Signika-Regular">
                  {format(tick)}
                </SvgText>
              </React.Fragment>
            );
          })}
          {layout.points.length > 1 ? <Path d={line} fill="none" stroke={theme.color.leaf} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" /> : null}
          {layout.points.map(p => (
            <Circle key={p.point.sessionId} cx={x(p.x)} cy={y(p.y)} r={p === last ? 6 : 4} fill={p === last ? theme.color.leaf : theme.color.paper} stroke={p === last ? theme.color.paper : theme.color.leaf} strokeWidth={2} />
          ))}
          {first ? (
            // One session alone stands in the middle: its day goes under it.
            <SvgText x={end === first ? x(0.5) : PAD.left} y={HEIGHT - 6} fontSize={11} fill={theme.color.inkMuted} textAnchor={end === first ? 'middle' : 'start'} fontFamily="Signika-Regular">
              {formatDay(first.at, now)}
            </SvgText>
          ) : null}
          {end && end !== first ? (
            <SvgText x={width - PAD.right} y={HEIGHT - 6} fontSize={11} fill={theme.color.inkMuted} textAnchor="end" fontFamily="Signika-Regular">
              {formatDay(end.at, now)}
            </SvgText>
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}

export function WeekBars({ weeks }: { weeks: readonly WeekTotal[] }) {
  const styles = useThemedStyles(makeStyles);
  const most = Math.max(1, ...weeks.map(week => week.seconds));
  const current = weeks[weeks.length - 1]?.week;
  return (
    <View style={styles.weeks}>
      <AppText variant="section">{t('Time spent each week')}</AppText>
      <View style={styles.bars}>
        {weeks.map(week => (
          <View key={week.week} style={styles.bar} accessibilityLabel={t('Week of {day}: {time}', { day: formatIsoDay(week.week), time: formatLength(week.seconds) })}>
            {week.seconds > 0 ? <View style={[styles.fill, week.week === current ? styles.fillNow : null, { height: `${Math.max(4, (week.seconds / most) * 100)}%` }]} /> : null}
          </View>
        ))}
      </View>
      {weeks.length > 1 ? (
        <View style={styles.days}>
          <AppText variant="meta">{formatIsoDay(weeks[0]!.week)}</AppText>
          <AppText variant="meta">{t('This week')}</AppText>
        </View>
      ) : null}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    // On the column of the week's heads under it.
    weeks: { marginHorizontal: 24, gap: 6 },
    bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 88, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.color.hairline },
    bar: { flex: 1, height: '100%', justifyContent: 'flex-end' },
    fill: { backgroundColor: theme.color.inkFaint, ...corners(SHAPES.small), borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
    fillNow: { backgroundColor: theme.color.leaf },
    days: { flexDirection: 'row', justifyContent: 'space-between' },
  });
}
