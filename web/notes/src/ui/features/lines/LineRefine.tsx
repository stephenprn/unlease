/**
 * A collection's layout, order and filter (`notes/services/lineView`), over its links: the layouts
 * as glyphs in a small segmented track at the list's start (one press, each named by its tooltip),
 * and two quiet buttons at the list's end, each saying what is applied and opening the app's menu, the choice ticked (the
 * search's refine buttons, in the matcha wash while set apart from the default). A filter that
 * keeps nothing, and an order by price with fewer than two prices, wait in the second ink.
 *
 * Beside them, what the page says when Claude could read some of its links now (« Tout lire »),
 * and when its filter keeps nothing (« Tout afficher »).
 */
import { useId, useRef, useState, type ReactNode } from 'react';

import { t } from '@unlease/core/i18n';
import type { GlyphName } from '@unlease/design/glyphs';
import { emptyFilterSentence, LINE_FILTER_NAMES, LINE_FILTERS, LINE_LAYOUT_HINTS, LINE_LAYOUT_NAMES, LINE_LAYOUTS, LINE_SORT_NAMES, LINE_SORTS, type LineFilter, type LineLayout, type LineView } from '@unlease/notes/services/lineView';

import { Button } from '@shared/ui/components/Button';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { Layer } from '@shared/ui/components/Layer';
import { settleIn } from '@shared/ui/components/EmptyLine';
import controls from '@shared/ui/components/controls.module.css';
import { Icon } from '@shared/ui/components/Icon';
import { Menu, type MenuItem } from '@shared/ui/components/Menu';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { Segmented } from '@shared/ui/components/Segmented';
import styles from './lines.module.css';

/** Each layout's glyph, in its switch (the same on the phone's sheet). */
export const LAYOUT_GLYPHS: Readonly<Record<LineLayout, GlyphName>> = { list: 'thumbRows', gallery: 'grid', mosaic: 'masonry', table: 'table' };

const tick = (chosen: boolean) => (chosen ? undefined : <span className={controls.menuBlank} aria-hidden="true" />);

/** A sheet of a collection's view, on a phone-sized window (the phone's `LineViewSheets`). */
export type LineViewSheet = 'layout' | 'filter' | 'sort';

/** `onSheet`: on a phone-sized window, the press opens that sheet (`LineViewSheets`) rather than the menu. */
function RefineButton({ icon, value, label, items, active, onSheet }: { icon: GlyphName; value: string; label: string; items: readonly MenuItem[]; active: boolean; onSheet?: () => void }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={anchor} type="button" className={`${styles.refineButton} t-label`} aria-haspopup={onSheet ? 'dialog' : 'menu'} aria-expanded={onSheet ? undefined : open} aria-label={label} data-active={active || undefined} onClick={() => (onSheet ? onSheet() : setOpen(true))}>
        <Icon name={icon} size={18} />
        <span className={styles.refineValue}>{value}</span>
        <Icon name="chevronDown" size={16} />
      </button>
      <Menu open={open} anchor={anchor} onDismiss={() => setOpen(false)} items={items} label={label} chosen={items.findIndex(item => item.mark === undefined)} />
    </>
  );
}

export interface LineRefineProps {
  readonly view: LineView;
  readonly counts: Readonly<Record<LineFilter, number>>;
  /** How many links have a price. */
  readonly priced: number;
  readonly onChange: (view: LineView) => void;
  /** On a phone-sized window, as on the phone: the layout is the head's button, the filter and the order open their sheets. */
  readonly onSheet?: (sheet: LineViewSheet) => void;
}

export function LineRefine({ view, counts, priced, onChange, onSheet }: LineRefineProps) {
  const filters: MenuItem[] = LINE_FILTERS.map(filter => ({
    label: `${LINE_FILTER_NAMES[filter]} · ${counts[filter]}`,
    icon: 'check',
    mark: tick(filter === view.filter),
    disabled: filter !== view.filter && counts[filter] === 0,
    onSelect: () => onChange({ ...view, filter }),
  }));
  const sorts: MenuItem[] = LINE_SORTS.map(sort => ({
    label: LINE_SORT_NAMES[sort],
    icon: 'check',
    mark: tick(sort === view.sort),
    // Two prices at least, or there is nothing to order by.
    disabled: sort !== view.sort && (sort === 'priceUp' || sort === 'priceDown') && priced < 2,
    onSelect: () => onChange({ ...view, sort }),
  }));
  return (
    <div className={styles.refine}>
      {onSheet ? null : (
        <>
          <Segmented
            compact
            options={LINE_LAYOUTS.map(layout => ({ value: layout, label: LINE_LAYOUT_NAMES[layout], icon: LAYOUT_GLYPHS[layout] }))}
            value={view.layout}
            onChange={layout => onChange({ ...view, layout })}
            label={t('Show as')}
          />
          <span className={styles.refineFill} />
        </>
      )}
      <div className={styles.refineEnd}>
        <RefineButton icon="eye" value={LINE_FILTER_NAMES[view.filter]} label={t('Links shown: {filter}', { filter: LINE_FILTER_NAMES[view.filter] })} items={filters} active={view.filter !== 'all'} onSheet={onSheet ? () => onSheet('filter') : undefined} />
        <RefineButton icon="sort" value={LINE_SORT_NAMES[view.sort]} label={t('Order: {order}', { order: LINE_SORT_NAMES[view.sort] })} items={sorts} active={view.sort !== 'own'} onSheet={onSheet ? () => onSheet('sort') : undefined} />
      </div>
    </div>
  );
}

/** A choice in a sheet: the suite's list row (56, its words 16 in), its count and its tick at the end; one with nothing to show waits in the second ink. A layout's leads with its glyph and says under its name what it is for. */
function ChoiceRow({ title, hint, icon, count, chosen, disabled, onSelect }: { title: string; hint?: string; icon?: GlyphName; count?: number; chosen: boolean; disabled: boolean; onSelect: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={chosen} disabled={disabled} className={styles.choiceRow} data-autofocus={chosen || undefined} onClick={onSelect}>
      {icon ? <Icon name={icon} size={24} className={styles.choiceGlyph} /> : null}
      <span className={styles.choiceText}>
        <span className="t-body">{title}</span>
        {hint ? <span className="t-meta">{hint}</span> : null}
      </span>
      {count !== undefined ? <span className="t-meta tabular">{count}</span> : null}
      <span className={styles.choiceTick}>{chosen ? <Icon name="check" size={20} /> : null}</span>
    </button>
  );
}

function ChoiceSheet({ open, title, onDismiss, children }: { open: boolean; title: string; onDismiss: () => void; children: ReactNode }) {
  const titleId = useId();
  return (
    <Layer open={open} onDismiss={onDismiss} labelledBy={titleId}>
      <DialogFrame kind="list" title={title} titleId={titleId} onClose={onDismiss}>
        <div role="radiogroup" aria-labelledby={titleId} className={styles.choices}>
          {children}
        </div>
      </DialogFrame>
    </Layer>
  );
}

export interface LineViewSheetsProps {
  readonly open: LineViewSheet | null;
  readonly view: LineView;
  readonly counts: Readonly<Record<LineFilter, number>>;
  /** How many links have a price. */
  readonly priced: number;
  readonly onChange: (view: LineView) => void;
  readonly onDismiss: () => void;
}

/** The phone's sheets of a collection's view, on a phone-sized window: the layouts named with what each is for, the filters with their counts, the orders; a press applies and closes. */
export function LineViewSheets({ open, view, counts, priced, onChange, onDismiss }: LineViewSheetsProps) {
  const choose = (next: LineView): void => {
    onChange(next);
    onDismiss();
  };
  return (
    <>
      <ChoiceSheet open={open === 'layout'} title={t('Show as')} onDismiss={onDismiss}>
        {LINE_LAYOUTS.map(layout => (
          <ChoiceRow key={layout} icon={LAYOUT_GLYPHS[layout]} title={LINE_LAYOUT_NAMES[layout]} hint={LINE_LAYOUT_HINTS[layout]} chosen={layout === view.layout} disabled={false} onSelect={() => choose({ ...view, layout })} />
        ))}
      </ChoiceSheet>
      <ChoiceSheet open={open === 'filter'} title={t('Show')} onDismiss={onDismiss}>
        {LINE_FILTERS.map(filter => (
          <ChoiceRow
            key={filter}
            title={LINE_FILTER_NAMES[filter]}
            count={counts[filter]}
            chosen={filter === view.filter}
            disabled={filter !== view.filter && counts[filter] === 0}
            onSelect={() => choose({ ...view, filter })}
          />
        ))}
      </ChoiceSheet>
      <ChoiceSheet open={open === 'sort'} title={t('Sort')} onDismiss={onDismiss}>
        {LINE_SORTS.map(sort => (
          <ChoiceRow
            key={sort}
            title={LINE_SORT_NAMES[sort]}
            chosen={sort === view.sort}
            // Two prices at least, or there is nothing to order by.
            disabled={sort !== view.sort && (sort === 'priceUp' || sort === 'priceDown') && priced < 2}
            onSelect={() => choose({ ...view, sort })}
          />
        ))}
      </ChoiceSheet>
    </>
  );
}

/** Links Claude could read now, here: what it would cost, and one press to send them all. */
export function ReadAllBanner({ text, action, onRead }: { text: string; action: string; onRead: () => void }) {
  return (
    <OutlinedBox kind="panel" edge={false} className={styles.readAll} role="status">
      <Icon name="sparkle" size={20} className={styles.readAllMark} />
      <span className={`${styles.readAllText} t-meta`}>{text}</span>
      <Button kind="tonal" small onClick={onRead}>
        {action}
      </Button>
    </OutlinedBox>
  );
}

/** The filter keeps none of the collection's links: what it looked for, and the way back to all. It settles in as the empty collection's sheet does, afresh for another filter. */
export function FilteredEmpty({ filter, collection, onClear }: { filter: LineFilter; collection: string; onClear: () => void }) {
  const sentence = emptyFilterSentence(filter, collection);
  return (
    <OutlinedBox key={sentence} kind="panel" className={`${styles.empty} ${styles.filteredEmpty} ${settleIn} t-body`} role="status">
      <span>{sentence}</span>
      <Button kind="text" small onClick={onClear}>
        {t('Show all')}
      </Button>
    </OutlinedBox>
  );
}
