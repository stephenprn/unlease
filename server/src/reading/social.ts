/**
 * A post read through a network's own API rather than its page (Meta's Graph API for Instagram and
 * Facebook, `meta.ts`): what Claude reads beside the page, and the pictures kept first.
 */
import type { PageInfo } from './html';

export interface SocialPost {
  readonly network: 'Instagram' | 'Facebook';
  /** The account's handle (`bluebottle`) or the Page's name. */
  readonly author: string | null;
  /** The account's display name, when it differs from its handle. */
  readonly authorName: string | null;
  readonly followers: number | null;
  /** A video's title (Facebook's). */
  readonly title: string | null;
  /** The caption or the post's text, whole. */
  readonly text: string | null;
  /** What its pictures show, as their author described them (Instagram's alt text). */
  readonly altText: string | null;
  /** ISO 8601, as the API gives it. */
  readonly publishedAt: string | null;
  /** `reel`, `video`, `photo`, `carousel of 4`, `post`. */
  readonly kind: string | null;
  readonly likes: number | null;
  readonly comments: number | null;
  readonly views: number | null;
  /** The post's own address, canonical. */
  readonly permalink: string | null;
  /** Its pictures (a video's cover), best first. */
  readonly images: readonly string[];
}

/** What a source is given: the address asked for, where its redirects ended, and the page when one was read (its tags may name the author). */
export interface SocialInput {
  readonly url: string;
  readonly finalUrl: string;
  readonly page: PageInfo | null;
}

/** Reads a post through an API, or answers null at once for an address that is none of its network's. Never throws. */
export interface SocialSource {
  read(input: SocialInput, signal: AbortSignal): Promise<SocialPost | null>;
}
