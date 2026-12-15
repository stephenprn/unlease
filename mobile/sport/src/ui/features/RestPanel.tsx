/**
 * The rest between sets, above everything else of the session (the web's `RestPanel`): its countdown
 * large, a track that drains, « −15 s », « +15 s » and « Passer » as large buttons. Over, it lies on the
 * primary's wash and counts the time since, with « Série suivante ». The engine says its end (the
 * flash is `RestFlash`, over the whole app).
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tc } from '@unlease/core/i18n';
import { SHAPES } from '@unlease/design/shapes';
import { REST_NUDGE, restLeft, restProgress } from '@unlease/sport/services/rest';
import { formatClockTime } from '@unlease/sport/services/units';
import { quietEngine } from '@app/engine';
import { endRest, nudgeRest, useRestStore } from '@app/store/rest';
import { AppText, Button, Organic } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { useTick } from './useTick';

export function RestPanel({ sessionId }: { readonly sessionId: string }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const rest = useRestStore(s => s.rest);
  const mine = rest && rest.sessionId === sessionId ? rest : null;
  const now = useTick(250, mine !== null);
  if (!mine) return null;
  const over = now >= mine.endsAt;
  const left = restLeft(mine, now);
  const ink = over ? theme.color.onActionContainer : theme.color.ink;
  return (
    <Organic outline="panel" style={[styles.panel, over ? styles.over : null]} accessibilityRole="timer" accessibilityLabel={over ? t('Rest over') : t('Rest')}>
      <View style={styles.head}>
        <AppText variant="metaStrong" color={ink}>
          {over ? t('Rest over') : t('Rest')}
        </AppText>
        <AppText variant="display" color={ink} style={styles.figure} accessibilityLiveRegion={left <= 3 && left > 0 ? 'polite' : 'none'}>
          {over ? `+${formatClockTime(-left)}` : formatClockTime(left)}
        </AppText>
      </View>
      <View style={styles.track}>
        <View style={[styles.drain, { width: `${(1 - restProgress(mine, now)) * 100}%` }]} />
      </View>
      <View style={styles.actions}>
        {over ? null : (
          <>
            <Button kind="tonal" label={t('−{seconds} s', { seconds: REST_NUDGE })} onPress={() => nudgeRest(-REST_NUDGE)} style={styles.action} />
            <Button kind="tonal" label={t('+{seconds} s', { seconds: REST_NUDGE })} onPress={() => nudgeRest(REST_NUDGE)} style={styles.action} />
          </>
        )}
        <Button
          kind={over ? 'filled' : 'text'}
          icon={over ? 'go' : undefined}
          label={over ? t('Next set') : tc('rest', 'Skip')}
          onPress={() => {
            quietEngine();
            endRest(sessionId);
          }}
          style={styles.action}
        />
      </View>
    </Organic>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    panel: { marginHorizontal: 12, padding: 16, gap: 12, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline, boxShadow: theme.lift.card },
    over: { backgroundColor: theme.color.actionContainer, borderColor: 'transparent' },
    head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
    figure: { fontSize: 64, lineHeight: 70, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
    track: { height: 6, overflow: 'hidden', backgroundColor: theme.color.track, ...corners(SHAPES.track) },
    drain: { height: 6, backgroundColor: theme.color.leaf },
    actions: { flexDirection: 'row', gap: 8 },
    action: { flex: 1, minHeight: 52 },
  });
}
