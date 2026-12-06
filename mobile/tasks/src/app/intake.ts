/**
 * What another app hands Tasks (android/.../intake): text or a link shared, words selected. The new
 * task's form opens filled in (`sharedDraft`), and nothing is kept until the person saves it. It waits
 * for the first run to be done.
 */
import { onShare, takePendingShare, type Share } from '@platform/intake';

export interface SharedDraft {
  readonly title: string;
  readonly notes: string;
}

const LINK = /^https?:\/\/\S+$/i;
/** A title is one line, never a whole text. */
const TITLE_MAX = 200;

/**
 * A share as a new task: its first line the title, the rest its details. A link alone goes to the
 * details, under the title the sending app gave it (a page's), when it gave one.
 */
export function sharedDraft(text: string, subject: string): SharedDraft {
  const words = text.trim();
  const named = subject.trim();
  if (LINK.test(words)) return { title: named.slice(0, TITLE_MAX), notes: words };
  const lines = words.split(/\r?\n/);
  const first = lines.findIndex(line => line.trim() !== '');
  if (first < 0) return { title: named.slice(0, TITLE_MAX), notes: '' };
  const head = lines[first]!.trim();
  const rest = lines
    .slice(first + 1)
    .join('\n')
    .trim();
  // A first line longer than a title: the subject names it, or its start does, and the whole goes to the details.
  if (head.length > TITLE_MAX) return { title: (named || head).slice(0, TITLE_MAX), notes: words };
  return { title: head, notes: rest };
}

const handled = new Set<string>();

function receive(share: Share, open: (draft: SharedDraft) => void): void {
  if (handled.has(share.id)) return;
  handled.add(share.id);
  open(sharedDraft(share.text, share.subject));
}

/** From the root, once the first run is done: what opened the app, then what comes while it runs. */
export function listenForShares(open: (draft: SharedDraft) => void): () => void {
  takePendingShare()
    .then(share => (share ? receive(share, open) : undefined))
    .catch(() => undefined);
  return onShare(share => receive(share, open));
}
