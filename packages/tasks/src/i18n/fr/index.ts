/**
 * Tasks' French: its models and services, the screens both clients share, its phone's and its web's
 * own. One part per area; `tools/i18n/check.mjs` lists what is missing.
 */
import type { Dictionary } from '@unlease/core/i18n';
import { FR_PHONE } from './phone';
import { FR_SCREENS } from './screens';
import { FR_SHARED } from './shared';
import { FR_WEB } from './web';

export const TASKS_FRENCH: Dictionary = {
  ...FR_SHARED,
  ...FR_SCREENS,
  ...FR_WEB,
  ...FR_PHONE,
};
