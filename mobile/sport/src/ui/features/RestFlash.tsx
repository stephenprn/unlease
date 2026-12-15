/**
 * A rest's end flashing over the whole app while it is in front (the engine vibrates and plays the
 * sound): the primary's wash over everything, growing from a quarter to most of its strength over the
 * flash's seconds, as `alertAt` plans it; never catching a press. Reduce Motion: a still wash, no
 * pulse.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { alertAt, alertPlan } from '@unlease/sport/services/rest';
import { useLibraryStore } from '@app/store/libraryStore';
import { useRestStore } from '@app/store/rest';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

export function RestFlash() {
  const theme = useTheme();
  const rest = useRestStore(s => s.rest);
  const settings = useLibraryStore(s => s.settings);
  const [strength, setStrength] = useState(0);
  useEffect(() => {
    if (!rest || settings.flashFor === 0) return undefined;
    const plan = alertPlan(settings);
    let timer: ReturnType<typeof setTimeout> | null = null;
    let frame = 0;
    const run = (): void => {
      const elapsed = (Date.now() - rest.endsAt) / 1000;
      if (elapsed > plan.length) {
        setStrength(0);
        return;
      }
      setStrength(elapsed < 0 ? 0 : alertAt(plan, elapsed).flash);
      frame = requestAnimationFrame(run);
    };
    const wait = rest.endsAt - Date.now();
    // Its end long gone (the app opened later): nothing to flash.
    if (wait < -plan.length * 1000) return undefined;
    timer = setTimeout(run, Math.max(0, wait));
    return () => {
      if (timer) clearTimeout(timer);
      cancelAnimationFrame(frame);
      setStrength(0);
    };
  }, [rest, settings]);
  if (strength <= 0) return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.leaf, opacity: Math.min(0.8, 0.15 + strength * 0.65) }]} />;
}
