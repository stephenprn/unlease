import { NO_META, parseMetaSettings } from '@unlease/core/sync/settings';
import { metaLine } from '../admin';

const NOW = Date.UTC(2026, 11, 15, 12);
const DAY = 86_400_000;
const linked = { tokenHint: '…k3Xq', instagram: 'atelier', expiresAt: null, refusedAt: null };

describe('the Instagram and Facebook line', () => {
  it('says whether a token is set, its account and how long it holds', () => {
    expect(metaLine(NO_META, NOW)).toMatchObject({ tone: 'off', title: 'Instagram et Facebook non reliés' });
    expect(metaLine(linked, NOW)).toEqual({ tone: 'ok', title: 'Instagram et Facebook reliés', meta: '@atelier' });
    expect(metaLine({ ...linked, expiresAt: NOW + 60 * DAY }, NOW)).toMatchObject({ tone: 'ok', meta: expect.stringContaining('jeton valable jusqu’au') });
    expect(metaLine({ ...linked, expiresAt: NOW + 3 * DAY }, NOW)).toMatchObject({ tone: 'waiting', meta: expect.stringContaining('remplacez-le bientôt') });
    expect(metaLine({ ...linked, expiresAt: NOW - DAY }, NOW)).toMatchObject({ tone: 'danger', title: 'Le jeton de Meta a expiré' });
    expect(metaLine({ ...linked, refusedAt: NOW - DAY }, NOW)).toMatchObject({ tone: 'danger', title: 'Meta a refusé le jeton' });
  });

  it('reads an older server, which knows no token, as none', () => {
    expect(parseMetaSettings(undefined)).toEqual(NO_META);
    expect(parseMetaSettings({ tokenHint: '…k3Xq', instagram: 'atelier', expiresAt: 'soon', refusedAt: -1 })).toEqual(linked);
  });
});
