/** « Autre activité » on the phone: what else one does than the weight room, each a tile with its cut-out on its stone, pressed whole to start it. */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { SHAPES } from '@unlease/design/shapes';
import { ACTIVITIES, WEIGHTS } from '@unlease/sport/data/catalogue';
import { AppText, EmblemStone, Sheet, SheetScroll, Tappable } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

export function ActivitySheet({ visible, onDismiss, onPick }: { visible: boolean; onDismiss: () => void; onPick: (activity: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title={t('Another activity')} tall>
      {() => (
        <SheetScroll contentContainerStyle={styles.grid}>
          {ACTIVITIES.filter(activity => activity.id !== WEIGHTS).map(activity => (
            <Tappable key={activity.id} onPress={() => onPick(activity.id)} style={styles.tile} accessibilityRole="button" accessibilityLabel={t(activity.name)}>
              <EmblemStone id={activity.id} emblem={activity.art} color={activity.color} size={30} width={56} height={56} />
              <AppText variant="label" style={styles.name} numberOfLines={2}>
                {t(activity.name)}
              </AppText>
            </Tappable>
          ))}
          <View style={styles.tile} />
        </SheetScroll>
      )}
    </Sheet>
  );
}

function makeStyles(_theme: Theme) {
  return StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: 24 },
    tile: { width: '33.33%', minHeight: 112, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 4, paddingVertical: 10, ...corners(SHAPES.card) },
    name: { textAlign: 'center' },
  });
}
