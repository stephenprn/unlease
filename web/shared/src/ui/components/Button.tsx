/**
 * Material's buttons in the station's colours. `href` makes it a link that
 * looks like a button (opening a link's page), everything else is a button. A control everyone reads
 * from its glyph alone (play, pause, reset, a lap, stop) drops its words (`iconOnly`), as on the
 * phone: the glyph larger and in its solid form where it has one, its words kept for screen readers
 * and as its tooltip (`data-tip`, as an icon button's).
 */
import { memo, type ReactNode } from 'react';

import type { GlyphName } from '@unlease/design/glyphs';

import styles from './controls.module.css';
import { Icon } from './Icon';

export type ButtonKind = 'filled' | 'tonal' | 'text' | 'danger' | 'dangerText' | 'outlined';

export interface ButtonProps {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly kind?: ButtonKind;
  readonly icon?: GlyphName;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly small?: boolean;
  readonly stretch?: boolean;
  /** The glyph alone, its words only heard (and shown as the tooltip): for what the world reads at a glance. */
  readonly iconOnly?: boolean;
  /** The glyph's size alone (24 by default; 32 on a large button). */
  readonly iconSize?: number;
  readonly type?: 'button' | 'submit';
  readonly href?: string;
  readonly className?: string;
  readonly title?: string;
  /** The language its words are in, when not the page's (a language named in itself). */
  readonly lang?: string;
}

function ButtonComponent({ children, onClick, kind = 'filled', icon, disabled, busy, small, stretch, iconOnly, iconSize = 24, type = 'button', href, className, title, lang }: ButtonProps) {
  const bare = !!iconOnly && !!icon;
  const classes = [styles.button, styles[kind], small ? styles.small : '', stretch ? styles.stretch : '', bare ? styles.bare : '', className ?? ''].filter(Boolean).join(' ');
  // The glyph alone: its words still name it, to a screen reader and under the pointer (the app's own tooltip).
  const tip = bare && !title && typeof children === 'string' ? children : undefined;
  const content = (
    <>
      {busy ? <span className={styles.spinner} aria-hidden="true" /> : icon ? <Icon name={icon} size={bare ? iconSize : 18} /> : null}
      {bare ? <span className="sr-only">{children}</span> : children}
    </>
  );
  if (href) {
    return (
      <a className={classes} href={href} target="_blank" rel="noopener noreferrer" title={title} data-tip={tip} lang={lang}>
        {content}
      </a>
    );
  }
  // Busy, it keeps the focus (a disabled button would drop it to the page's top): it only ignores presses.
  return (
    <button
      type={type}
      className={classes}
      onClick={busy ? event => event.preventDefault() : onClick}
      disabled={disabled}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      title={title}
      data-tip={tip}
      lang={lang}
    >
      {content}
    </button>
  );
}

export const Button = memo(ButtonComponent);

export function Spinner({ className }: { className?: string }) {
  return <span className={[styles.spinner, className ?? ''].join(' ')} aria-hidden="true" />;
}
