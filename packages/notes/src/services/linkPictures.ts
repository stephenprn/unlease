/**
 * A link's pictures in the order they show: the one the person made the main one (`cover`) first,
 * then the others as the server kept them. `imageIds` stays the server's (its reading and its sorting
 * of look-alikes rewrite it), so the choice is a field of its own: when a reading again no longer
 * keeps that picture, the first kept leads again, and nothing is left pointing at it.
 */
import type { LinkItem } from '../models/entities';

type Pictures = Pick<LinkItem, 'imageIds' | 'cover'>;

/** The main picture's blob id, when it is still among those kept; else null (the first leads). */
export const chosenCover = (link: Pictures | undefined | null): string | null => (link?.cover && link.imageIds.includes(link.cover) ? link.cover : null);

/** Every kept picture, the main one first. */
export function linkPictures(link: Pictures | undefined | null): readonly string[] {
  if (!link) return [];
  const cover = chosenCover(link);
  return cover ? [cover, ...link.imageIds.filter(id => id !== cover)] : link.imageIds;
}

/** The picture a list, a card or a widget shows for a link: the main one, else the first kept; null without any. */
export const mainPicture = (link: Pictures | undefined | null): string | null => linkPictures(link)[0] ?? null;

/** Whether a link has a main picture to choose: two kept or more. */
export const coverChoosable = (link: Pictures | undefined | null): boolean => (link?.imageIds.length ?? 0) >= 2;

