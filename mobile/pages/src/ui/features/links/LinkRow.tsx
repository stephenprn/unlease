/** A link of Carnet's in a page (an embedded collection, a bookmark): Carnet's row as drawn (`LinkRowView`), on Pages' library and its writes. */
import React, { memo } from 'react';

import { reanalyzeLink, setLinkDone } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useViewedRoots } from '@shared/app/store/sharesStore';
import { LinkRowView } from '@carnet/ui/features/links/LinkRowView';

function LinkRowComponent({ id, onOpen }: { id: string; onOpen: (id: string) => void }) {
  const link = useLibraryStore(s => s.links[id]);
  // A link of a collection someone shares to view: read, opened, never stamped or read again from here (as Carnet's own row).
  const readOnly = useViewedRoots('note').has(link?.noteId ?? '');
  return <LinkRowView id={id} link={link} onOpen={onOpen} onSetDone={setLinkDone} onRetry={reanalyzeLink} readOnly={readOnly} />;
}

export const LinkRow = memo(LinkRowComponent);
