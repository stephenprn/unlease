/**
 * How a mention looks in a page: a page wears its emoji, a collection its cut-out, a note, a link
 * or a contact its glyph, beside the name it has now (a rename shows at once). A mention whose subject is
 * gone says so, muted.
 */
import { collectionEmblem } from '@unlease/notes/models/collections';
import { localized, t, tx } from '@unlease/core/i18n';
import type { BlockTarget, TargetType } from '@unlease/pages/models/blocks';
import { isRefType } from '@unlease/core/refs';
import { asLineColor } from '@unlease/design/colors';
import { parseRich } from '@unlease/core/services/richText';

import { targetTitle } from '../../../app/hooks/usePages';
import { HOME, paths } from '../../routes';
import { suitePlace } from '@shared/app/suitePlaces';
import { paths as notesPaths } from '@notes/ui/routes';
import { paths as contactsPaths } from '@contacts/ui/routes';
import { resolveContact } from '@unlease/contacts/services/duplicates';
import { KIND_ICONS } from '@notes/ui/features/links/kindIcon';
import type { MentionLook } from './richDom';
import { type PagesLibrary } from '../../../app/store/blocks';

const GONE: Readonly<Record<TargetType, string>> = localized({ note: tx('Note deleted'), link: tx('Link deleted'), page: tx('Deleted page'), contact: tx('Contact deleted'), event: tx('Event deleted'), task: tx('Task deleted') });

export function lookOf(s: PagesLibrary, target: BlockTarget): MentionLook {
  const title = targetTitle(s, target);
  // A type a newer client added: another app's, which this build cannot show.
  const gone = isRefType(target.type) ? GONE[target.type] : t('Not available here');
  const base = { title: title ?? gone, gone: title === null, emoji: null, emblem: null };
  switch (target.type) {
    case 'page':
      return { ...base, emoji: title === null ? null : (s.blocks[target.id]?.icon ?? null), glyph: 'page' };
    case 'note': {
      const note = s.notes[target.id];
      if (note?.kind === 'links') return { ...base, title: title ?? t('Collection deleted'), emblem: { shape: collectionEmblem(note.id, note.emblem), color: asLineColor(note.color) ?? 'grey' }, glyph: 'collections' };
      return { ...base, glyph: note?.kind === 'checklist' ? 'checklist' : 'note' };
    }
    case 'link': {
      const link = s.links[target.id];
      return { ...base, glyph: link ? KIND_ICONS[link.kind] : 'link' };
    }
    case 'contact':
      return { ...base, glyph: 'person' };
    case 'event':
      return { ...base, glyph: 'calendar' };
    default:
      return { ...base, glyph: 'link' };
  }
}

const NO_TARGETS: readonly BlockTarget[] = [];

/** What a text mentions, in order: read once per text, not at every change of the libraries. */
export function mentionTargets(markup: string): readonly BlockTarget[] {
  if (!markup.includes('{@')) return NO_TARGETS;
  const targets: BlockTarget[] = [];
  for (const run of parseRich(markup)) if (run.kind === 'mention') targets.push(run.target);
  return targets.length > 0 ? targets : NO_TARGETS;
}

/** What the mentions of a text (`mentionTargets`) look like, as one string: a block draws its text again when it changes. */
export function mentionsKey(s: PagesLibrary, targets: readonly BlockTarget[]): string {
  let key = '';
  for (const target of targets) {
    const look = lookOf(s, target);
    key += `${target.id}|${look.title}|${look.emoji ?? ''}|${look.emblem?.shape ?? ''}${look.emblem?.color ?? ''}|${look.gone ? 1 : 0};`;
  }
  return key;
}

/** Where a mention opens: a page in place, a note, a collection, a link, a contact (in Contacts' web app) or an event (in Agenda's) in a new tab. */
export function targetPath(s: PagesLibrary, target: BlockTarget): string {
  if (target.type === 'page') return paths.page(target.id);
  if (target.type === 'event') return suitePlace('event', target.id) ?? HOME;
  if (target.type === 'link') return notesPaths.link(target.id);
  // A contact merged into another opens the one kept.
  if (target.type === 'contact') return contactsPaths.contact(resolveContact(s.contacts, target.id)?.id ?? target.id);
  return s.notes[target.id]?.kind === 'links' ? notesPaths.line(target.id) : notesPaths.note(target.id);
}
