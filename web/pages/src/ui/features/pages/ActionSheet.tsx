/**
 * Under a finger on a phone-sized window, what the pointer's menus offer rises as the phone's list
 * sheet (its `Sheet` of `ListRow`s): a title, then a row each, its glyph at 24, its name, what it
 * does in meta when it says, a destructive one in danger ink. Sections head their rows as the
 * phone's « Ajouter un bloc » does. A press closes the sheet first, then acts.
 */
import { Fragment, useId, type ReactNode } from 'react';

import type { GlyphName } from '@unlease/design/glyphs';

import { DialogFrame } from '@shared/ui/components/Dialog';
import { Icon } from '@shared/ui/components/Icon';
import { Layer } from '@shared/ui/components/Layer';
import lineStyles from '@notes/ui/features/lines/lines.module.css';
import styles from './pages.module.css';

export interface SheetRow {
  readonly key: string;
  readonly label: string;
  readonly icon: GlyphName;
  readonly onSelect: () => void;
  readonly hint?: string;
  /** Its section's head, shown over the first row of each. */
  readonly section?: string;
  readonly danger?: boolean;
}

/** `onPicked`: a row pressed, instead of `onDismiss` (the scrim, Back, Échap), when the two differ. */
export function ActionSheet({ open, onDismiss, onPicked, title, rows }: { open: boolean; onDismiss: () => void; onPicked?: () => void; title: string; rows: readonly SheetRow[] }): ReactNode {
  const titleId = useId();
  return (
    <Layer open={open} onDismiss={onDismiss} kind="bottom" labelledBy={titleId}>
      <DialogFrame kind="list" title={title} titleId={titleId}>
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {row.section && row.section !== rows[index - 1]?.section ? <h3 className={`${styles.sheetSection} t-section`}>{row.section}</h3> : null}
            <button
              type="button"
              className={`${lineStyles.moveRow} ${styles.sheetRow}`}
              data-danger={row.danger || undefined}
              onClick={() => {
                (onPicked ?? onDismiss)();
                row.onSelect();
              }}
            >
              <span className={lineStyles.moveMark}>
                <Icon name={row.icon} size={24} />
              </span>
              <span className={lineStyles.moveText}>
                <span className="t-body">{row.label}</span>
                {row.hint ? <span className={`${lineStyles.moveHint} t-meta`}>{row.hint}</span> : null}
              </span>
            </button>
          </Fragment>
        ))}
      </DialogFrame>
    </Layer>
  );
}
