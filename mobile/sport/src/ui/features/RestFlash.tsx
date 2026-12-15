/**
 * A rest's end flashing over the whole app while it is in front (the engine vibrates and plays the
 * sound): the primary's wash over everything, growing from a quarter to most of its strength over the
 * flash's seconds, as `alertAt` plans it; never catching a press. Réglages' « Essayer » plays it now
 * (`flashNow`), as the engine plays the rest of the steps. Reduce Motion: a still wash, no pulse.
 */
import React, { useEffect, useState } from 'react';
import { create } from 'zustand';
import { StyleSheet, View } from 'react-native';

import { alertAt, alertPlan } from '@unlease/sport/services/rest';
import { useLibraryStore } from '@app/store/libraryStore';
import { useRestStore } from '@app/store/rest';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

/** When « Essayer » was pressed last: its flash, over everything. */
const useTrial = create<{ readonly at: number }>(() => ({ at: 0 }));

/** The flash a rest's end begins with, played now (Réglages' « Essayer »). */
export const flashNow = (): void => useTrial.setState({ at: Date.now() });

export function RestFlash() {
  const theme = useTheme();
  const rest = useRestStore(s => s.rest);
  const trial = useTrial(s => s.at);
  // The later of a rest's end and a trial: either flashes from its moment.
  const endsAt = Math.max(rest?.endsAt ?? 0, trial);
  const settings = useLibraryStore(s => s.settings);
  const [strength, setStrength] = useState(0);
  useEffect(() => {
    if (endsAt === 0 || settings.flashFor === 0) return undefined;
    const plan = alertPlan(settings);
    let timer: ReturnType<typeof setTimeout> | null = null;
    let frame = 0;
    const run = (): void => {
      const elapsed = (Date.now() - endsAt) / 1000;
      if (elapsed > plan.length) {
        setStrength(0);
        return;
      }
      setStrength(elapsed < 0 ? 0 : alertAt(plan, elapsed).flash);
      frame = requestAnimationFrame(run);
    };
    const wait = endsAt - Date.now();
    // Its end long gone (the app opened later): nothing to flash.
    if (wait < -plan.length * 1000) return undefined;
    timer = setTimeout(run, Math.max(0, wait));
    return () => {
      if (timer) clearTimeout(timer);
      cancelAnimationFrame(frame);
      setStrength(0);
    };
  }, [endsAt, settings]);
  if (strength <= 0) return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.leaf, opacity: Math.min(0.8, 0.15 + strength * 0.65) }]} />;
}
