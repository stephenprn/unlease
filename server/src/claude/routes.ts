/**
 * `GET /api/usage`: what Claude has cost this month and in all, every app's calls together, for the
 * Administration; what the person asking cost this month (`mine`), and for an admin what each
 * person did (`people`, by account id: the apps name them from the directory).
 */
import type { Hono } from 'hono';
import type { Env } from '../apps/types';
import type { SettingsStore } from '../settings/store';
import { monthStart, type UsageStore } from './usage';

export function usageRoute(app: Hono<Env>, { usage, settings, now }: { readonly usage: UsageStore; readonly settings: SettingsStore; readonly now: () => number }): void {
  app.get('/api/usage', c => {
    const { model, budgetUsd } = settings.effective();
    const month = monthStart(now());
    const who = c.env?.who;
    const mine = usage.mine(month);
    // Who spent what is the admins' to see (and a server's without accounts, where there is no one to hide it from).
    const admin = !who || who.user.role === 'admin';
    return c.json({ monthToDate: usage.totals(month), total: usage.totals(0), model, budgetUsd, ...(mine ? { mine } : {}), ...(admin ? { people: usage.people(month) } : {}) });
  });
}
