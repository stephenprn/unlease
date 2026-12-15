/**
 * A briefing on the phone, as the web's: when it was written (« Nouveau », « Important »), the news in
 * one sentence, its points each followed by its sources' numbers (a press opens that page), the dates
 * to come with « Ajouter à l'agenda » (Agenda's form, filled), and the sources numbered as cited.
 */
import React, { memo } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { formatIsoDay } from '@unlease/core/services/format';
import type { Briefing } from '@unlease/radar/models/briefing';
import { agendaQuery } from '@unlease/radar/services/agenda';
import { briefingWhen, comingDay } from '@unlease/radar/services/days';
import { citedOrder, foreignTag, sourceName } from '@unlease/radar/services/sources';
import { newEventPlace, openInApp } from '@shared/app/openApp';
import { selectServerRuns, useSettingsStore } from '@shared/app/store/settingsStore';
import { AppText, Icon, Organic, Tappable } from '@shared/ui/components';
import { SHAPES } from '@unlease/design/shapes';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

export interface BriefingViewProps {
  readonly briefing: Briefing;
  readonly subjectTitle: string;
  readonly timeZone: string;
  readonly now: number;
  readonly fresh: boolean;
  /** The latest, its headline as a title; an earlier one, in body strong. */
  readonly latest: boolean;
}

const open = (url: string): void => void Linking.openURL(url).catch(() => undefined);

function BriefingViewComponent({ briefing, subjectTitle, timeZone, now, fresh, latest }: BriefingViewProps) {
  // Only while the server runs Agenda, as on the web.
  const agenda = useSettingsStore(selectServerRuns('calendar'));
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const order = citedOrder(briefing);
  const number = (at: number): number => order.indexOf(at) + 1;
  const first = briefing.sources[order[0] ?? 0] ?? null;
  return (
    <View style={styles.briefing}>
      <View style={styles.when}>
        <AppText variant="meta" color={theme.color.inkMuted}>
          {briefing.since !== null ? `${briefingWhen(briefing.at, now)} · ${t('since {when}', { when: briefingWhen(briefing.since, now) })}` : briefingWhen(briefing.at, now)}
        </AppText>
        {fresh ? (
          <AppText variant="labelSmall" style={[styles.tag, { backgroundColor: theme.color.actionContainer }]} color={theme.color.onActionContainer}>
            {t('New')}
          </AppText>
        ) : null}
        {briefing.important ? (
          <AppText variant="labelSmall" style={[styles.tag, styles.important]}>
            {t('Important')}
          </AppText>
        ) : null}
      </View>
      <AppText variant={latest ? 'title' : 'bodyStrong'} accessibilityRole="header">
        {briefing.headline}
      </AppText>
      <View style={styles.points}>
        {briefing.points.map((point, index) => (
          <View key={index} style={styles.point}>
            <AppText variant="body" color={theme.color.inkMuted} style={styles.bullet}>
              •
            </AppText>
            <View style={styles.pointBody}>
              <AppText variant="body">{point.text}</AppText>
              <View style={styles.cites}>
                {point.sources.map(at => {
                  const source = briefing.sources[at];
                  if (!source) return null;
                  return (
                    <Tappable key={at} style={styles.cite} hitSlop={12} onPress={() => open(source.url)} accessibilityRole="link" accessibilityLabel={t('Source {number}: {site}', { number: number(at), site: sourceName(source) })}>
                      <AppText variant="labelSmall" color={theme.color.onActionContainer} style={styles.citeText}>
                        {String(number(at))}
                      </AppText>
                    </Tappable>
                  );
                })}
              </View>
            </View>
          </View>
        ))}
      </View>
      {briefing.dates.length > 0 ? (
        <View style={styles.part}>
          <AppText variant="section" accessibilityRole="header">
            {t('Dates to come')}
          </AppText>
          {briefing.dates.map((date, index) => (
            <Organic key={index} style={styles.date}>
              <Icon name="calendar" size={20} color={theme.color.inkMuted} />
              <View style={styles.grow}>
                <AppText variant="metaStrong">{comingDay(date.day, date.time)}</AppText>
                <AppText variant="body">{date.title}</AppText>
              </View>
              {agenda ? (
                <Tappable style={styles.add} onPress={() => void openInApp('calendar', newEventPlace(agendaQuery(date, subjectTitle, first, timeZone)))} accessibilityRole="button">
                  <AppText variant="label" color={theme.color.link}>
                    {t('Add to Agenda')}
                  </AppText>
                </Tappable>
              ) : null}
            </Organic>
          ))}
        </View>
      ) : null}
      {briefing.sources.length > 0 ? (
        <View style={styles.part}>
          <AppText variant="section" accessibilityRole="header">
            {t('Sources')}
          </AppText>
          {order.map(at => {
            const source = briefing.sources[at]!;
            const foreign = foreignTag(source, briefing);
            return (
              <Tappable key={at} outline="row" style={styles.source} onPress={() => open(source.url)} accessibilityRole="link">
                <Organic style={[styles.cite, styles.number]}>
                  <AppText variant="labelSmall" color={theme.color.onActionContainer} style={styles.citeText}>
                    {String(number(at))}
                  </AppText>
                </Organic>
                <View style={styles.grow}>
                  <View style={styles.sourceHead}>
                    <AppText variant="metaStrong">{sourceName(source)}</AppText>
                    {foreign ? (
                      <AppText variant="labelSmall" color={theme.color.inkMuted} style={styles.lang} accessibilityLabel={t('In another language')}>
                        {foreign}
                      </AppText>
                    ) : null}
                    {source.day ? (
                      <AppText variant="meta" color={theme.color.inkMuted}>
                        {formatIsoDay(source.day)}
                      </AppText>
                    ) : null}
                  </View>
                  <AppText variant="meta" color={theme.color.inkMuted} numberOfLines={2}>
                    {source.title}
                  </AppText>
                </View>
                <Icon name="external" size={16} color={theme.color.inkMuted} />
              </Tappable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export const BriefingView = memo(BriefingViewComponent);

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    briefing: { gap: 10 },
    when: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    tag: { paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden', ...corners(SHAPES.small) },
    important: { backgroundColor: theme.line.yellow.tint, color: theme.color.ink },
    points: { gap: 8 },
    point: { flexDirection: 'row', gap: 8 },
    bullet: { width: 10 },
    pointBody: { flex: 1, gap: 4 },
    cites: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    cite: { minWidth: 24, height: 24, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.actionContainer, ...corners(SHAPES.detail) },
    citeText: { fontVariant: ['tabular-nums'] },
    number: { minWidth: 20, height: 20, paddingHorizontal: 4, marginTop: 1 },
    part: { gap: 6, marginTop: 10 },
    date: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingLeft: 12, paddingRight: 4, backgroundColor: theme.color.paperHigh, ...corners(SHAPES.tab) },
    grow: { flex: 1, minWidth: 0 },
    add: { minHeight: 48, paddingHorizontal: 12, justifyContent: 'center', ...corners(SHAPES.button) },
    source: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8, paddingHorizontal: 8, marginHorizontal: -8 },
    sourceHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 },
    lang: { paddingHorizontal: 5, backgroundColor: theme.color.paperHigh, overflow: 'hidden', ...corners(SHAPES.detail) },
  });
