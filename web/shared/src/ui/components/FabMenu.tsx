/**
 * A phone-sized window's capture pebble, as the phone's `FabMenu`: floating at the window's foot on
 * the right over what scrolls (no bar under it), 16 in from the edge and the foot (over a tab bar
 * when the app pins one, `--tab-bar-room`). With one thing to make (a page, a contact) a press makes
 * it; with more (Carnet's note, list, drawing, photo, link; Agenda's event, quick add, the day's
 * note) it opens them as a short stack of paper sheets above it, the first nearest the thumb, while
 * its plus turns into a cross and the page dims (Material 3's FAB menu). A choice, a press outside,
 * Escape, Back or the cross closes it. From 720px the header's actions make things instead: it is
 * not drawn.
 */
import { useState, type AnimationEvent, type CSSProperties } from 'react';

import { t } from '@unlease/core/i18n';
import type { GlyphName } from '@unlease/design/glyphs';

import styles from './fabMenu.module.css';
import { Icon } from './Icon';
import { Layer } from './Layer';
import { usePresence } from './presence';

export interface FabAction {
  readonly icon: GlyphName;
  readonly label: string;
  readonly run: () => void;
}

export interface FabMenuProps {
  /** What the pebble makes, or opens: the first is the main one (nearest the thumb). One alone, and a press makes it. */
  readonly actions: readonly FabAction[];
  /** The pebble's name while it opens a menu (« Créer »). */
  readonly label?: string;
  /** False while something else holds the window's foot (notes being picked): the pebble steps aside. */
  readonly visible?: boolean;
}

const namesOf = (actions: readonly FabAction[]): string => actions.map(action => action.label).join('\n');

/** Its step aside (`--duration-short`), with room to spare for the fallback that lets it go. */
const EXIT_MS = 200;

export function FabMenu({ actions, label, visible = true }: FabMenuProps) {
  const shown = visible && actions.length > 0;
  const { present, closing, done } = usePresence(shown, EXIT_MS);
  const [open, setOpen] = useState(false);
  // The last actions shown: the pebble keeps its name while it steps aside.
  const [kept, setKept] = useState(actions);
  if (shown && namesOf(actions) !== namesOf(kept)) setKept(actions);
  if (!shown && open) setOpen(false);
  const list = shown ? actions : kept;
  const menu = list.length > 1;
  const main = list[0];
  if (!present || !main) return null;
  const gone = (event: AnimationEvent<HTMLButtonElement>): void => {
    if (closing && event.target === event.currentTarget) done();
  };
  const pick = (action: FabAction): void => {
    setOpen(false);
    action.run();
  };
  return (
    <>
      <button
        type="button"
        className={styles.fab}
        data-pebble-under={0}
        data-closing={closing || undefined}
        inert={closing}
        aria-label={menu ? (label ?? main.label) : main.label}
        aria-haspopup={menu ? 'menu' : undefined}
        aria-expanded={menu ? open : undefined}
        onClick={() => (menu ? setOpen(true) : main.run())}
        onAnimationEnd={gone}
      >
        <Icon name="plus" size={28} />
      </button>
      {menu ? (
        <Layer open={open} onDismiss={() => setOpen(false)} kind="bare" bare>
          <div className={styles.stack} data-layer-panel="">
            <div className={styles.items} role="menu" aria-label={label ?? main.label}>
              {[...list].reverse().map((action, at) => (
                <button key={action.label} type="button" role="menuitem" className={`${styles.item} paper`} style={{ '--order': list.length - 1 - at } as CSSProperties} onClick={() => pick(action)}>
                  <Icon name={action.icon} size={22} />
                  <span className="t-body-strong">{action.label}</span>
                </button>
              ))}
            </div>
            {/* The pebble again, over the dim: its plus turned into the cross. */}
            <button type="button" className={`${styles.fab} ${styles.cross}`} data-pebble-under={0} aria-label={t('Close')} onClick={() => setOpen(false)}>
              <Icon name="plus" size={28} />
            </button>
          </div>
        </Layer>
      ) : null}
    </>
  );
}
