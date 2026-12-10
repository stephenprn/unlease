/**
 * Where the website points: the project's own addresses (a fork points them at its own). The guide
 * and the releases are the suite's (`@unlease/core/apps`).
 */
export const SITE_URL = 'https://unlease.org';
export const DEMO_URL = 'https://demo.unlease.org';
export const REPOSITORY = 'https://github.com/stephenprn/unlease';
export const LICENSE_URL = `${REPOSITORY}/blob/main/LICENSE`;
export const DOCS_URL = `${REPOSITORY}/blob/main/docs/README.md`;
export const PRIVACY_URL = `${REPOSITORY}/blob/main/docs/PRIVACY.md`;
export const CHANGELOG_URL = `${REPOSITORY}/blob/main/CHANGELOG.md`;

/** Who made the suite: named in the footer and in what the page tells search engines. */
export const AUTHOR = { name: 'Stephen Perrin', url: 'https://stephenperrin.fr', github: 'https://github.com/stephenprn' } as const;

/** The picture a shared link shows, per language (taken by `scripts/site-screens.mjs`), and its size. */
export const CARD = { width: 1200, height: 630 } as const;
export const cardFile = (locale: string): string => `card-${locale}.jpg`;
/** The icon a phone keeps when the page is added to its home screen. */
export const TOUCH_ICON = 'touch-icon.png';
