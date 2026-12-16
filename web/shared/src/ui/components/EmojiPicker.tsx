/**
 * An emoji picked for something (a page's or a callout's icon in Pages, a subject in Radar): found
 * by its name (in French or in English, as Réglages says), picked from the everyday ones or from the
 * whole catalogue by group, or pasted in (any emoji the system draws). What allows it can go
 * without, under the words its app gives (`noneLabel`).
 */
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

import { pebbleTurn } from '@unlease/design/pebbles';
import { t } from '@unlease/core/i18n';

import { selectLanguages, useSettingsStore } from '../../app/store/settings';
import { useMedia } from '../useMedia';
import { EmptyLine } from './EmptyLine';
import { Icon } from './Icon';
import { Popover } from './Popover';
import { useScrollEdgesOn } from './scrollEdges';
import { EVERYDAY_EMOJI, emojiKey, emojiName, emojiNameLanguage, loadEmojiCatalogue, sameEmoji, searchEmoji, typedEmoji, type EmojiCatalogue } from './emojiSearch';
import styles from './emoji.module.css';

/** A fine pointer: the field takes the focus as the picker opens (a finger would get a keyboard over it). */
export const FINE = '(pointer: fine)';

export interface EmojiButtonProps {
  readonly value: string | null;
  /** What the button shows instead of the emoji (« Ajouter une icône »). */
  readonly children?: ReactNode;
  readonly label: string;
  readonly onChange: (icon: string | null) => void;
  readonly disabled?: boolean;
  readonly allowNone?: boolean;
  /** The words of the way to go without (« Retirer l’icône » by default). */
  readonly noneLabel?: string;
  readonly className?: string;
}

function EmojiChoice({ emoji, name, current, turn, onPick }: { emoji: string; name: string; current: boolean; turn: number; onPick: (emoji: string) => void }) {
  return (
    <button type="button" className={styles.emojiChoice} data-pebble-under={pebbleTurn(turn)} aria-label={name} data-tip={name} aria-pressed={current} onClick={() => onPick(emoji)}>
      {emoji}
    </button>
  );
}

/** The picker's content: its search, the emojis, and « Retirer l’icône » (or `noneLabel`) when `allowNone`. */
export function EmojiPanel({ value, allowNone, noneLabel, field, scroll, onPick }: { value: string | null; allowNone: boolean; noneLabel?: string; field: RefObject<HTMLInputElement | null>; scroll: RefObject<HTMLDivElement | null>; onPick: (icon: string | null) => void }) {
  const languages = useSettingsStore(selectLanguages);
  const [query, setQuery] = useState('');
  const [catalogue, setCatalogue] = useState<EmojiCatalogue | null>(null);
  const [failed, setFailed] = useState(false);
  // The search over the grid meets it with a hairline once it runs on under it; the grid past the popover's foot fades there.
  useScrollEdgesOn(scroll, [], { top: true, fade: 'bottom' });

  useEffect(() => {
    let live = true;
    loadEmojiCatalogue().then(
      loaded => live && setCatalogue(loaded),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  const byEmoji = useMemo(() => new Map(catalogue?.emojis.map(emoji => [emojiKey(emoji.emoji), emoji]) ?? []), [catalogue]);
  const pasted = typedEmoji(query);
  const searching = query.trim().length > 0 && !pasted;
  const results = useMemo(() => (catalogue && searching ? searchEmoji(catalogue, query, languages) : []), [catalogue, searching, query, languages]);
  const name = (emoji: string): string => {
    const known = byEmoji.get(emojiKey(emoji));
    return known ? emojiName(known, languages) : emoji;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const first = pasted ?? results[0]?.emoji;
    if (first) onPick(first);
  };

  return (
    <div className={styles.emojiPanel}>
      <label className={styles.emojiSearch}>
        <Icon name="search" size={18} />
        <input
          ref={field}
          type="search"
          className={styles.emojiField}
          value={query}
          placeholder={languages.length > 1 ? t('Search: sun, soleil…') : languages[0] === 'en' ? t('Search: sun, heart…') : t('Search: soleil, cœur…')}
          aria-label={t('Search for an emoji by name, or paste one')}
          autoComplete="off"
          spellCheck={false}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </label>
      <div ref={scroll} data-scroller="" className={styles.emojiScroll} tabIndex={-1}>
        {pasted ? (
          <div className={styles.emojiGrid}>
            <EmojiChoice emoji={pasted} name={name(pasted)} current={sameEmoji(pasted, value)} turn={0} onPick={onPick} />
          </div>
        ) : searching ? (
          results.length > 0 ? (
            <div className={styles.emojiGrid} role="group" aria-label={t('Emoji for “{query}”', { query: query.trim() })}>
              {results.map((emoji, index) => (
                <EmojiChoice key={emoji.emoji} emoji={emoji.emoji} name={emojiName(emoji, languages)} current={sameEmoji(emoji.emoji, value)} turn={index} onPick={onPick} />
              ))}
            </div>
          ) : (
            <EmptyLine
              align="center"
              className={styles.emojiNothing}
              role="status"
              // Naming what is typed, it settles in once, not at every letter.
              replayKey={catalogue ? 'none' : undefined}
              text={catalogue ? t('No emoji for “{query}”.', { query: query.trim() }) : failed ? t('The emoji list couldn’t load. Paste one, or try again online.') : t('Loading…')}
            />
          )
        ) : (
          <>
            <section className={styles.emojiGroup} aria-label={t('Frequently used')}>
              <h3 className={`${styles.emojiGroupName} t-label-small`}>{t('Frequently used')}</h3>
              <div className={styles.emojiGrid}>
                {EVERYDAY_EMOJI.map((emoji, index) => (
                  <EmojiChoice key={emoji} emoji={emoji} name={name(emoji)} current={sameEmoji(emoji, value)} turn={index} onPick={onPick} />
                ))}
              </div>
            </section>
            {catalogue?.groups.map((group, groupIndex) => {
              const title = emojiNameLanguage(languages) === 'en' ? group.en : group.fr;
              return (
                <section key={group.key} className={styles.emojiGroup} aria-label={title}>
                  <h3 className={`${styles.emojiGroupName} t-label-small`}>{title}</h3>
                  <div className={styles.emojiGrid}>
                    {catalogue.emojis
                      .filter(emoji => emoji.group === groupIndex)
                      .map((emoji, index) => (
                        <EmojiChoice key={emoji.emoji} emoji={emoji.emoji} name={emojiName(emoji, languages)} current={sameEmoji(emoji.emoji, value)} turn={index} onPick={onPick} />
                      ))}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </div>
      {allowNone && value ? (
        <button type="button" className={styles.emojiNone} onClick={() => onPick(null)}>
          {noneLabel ?? t('Remove icon')}
        </button>
      ) : null}
    </div>
  );
}

function EmojiButtonComponent({ value, children, label, onChange, disabled, allowNone = true, noneLabel, className }: EmojiButtonProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const fine = useMedia(FINE);
  const pick = (icon: string | null): void => {
    setOpen(false);
    onChange(icon);
  };
  return (
    <>
      <button ref={button} type="button" className={[children ? '' : styles.emojiButton, className ?? ''].join(' ')} aria-label={label} aria-haspopup="dialog" aria-expanded={open} data-tip={disabled ? undefined : label} disabled={disabled} onClick={() => setOpen(true)}>
        {children ?? <span className={styles.emoji}>{value}</span>}
      </button>
      <Popover open={open} anchor={button} onDismiss={() => setOpen(false)} label={label} width={348} align="start" initialFocus={fine ? field : scroll}>
        <EmojiPanel value={value} allowNone={allowNone} noneLabel={noneLabel} field={field} scroll={scroll} onPick={pick} />
      </Popover>
    </>
  );
}

export const EmojiButton = memo(EmojiButtonComponent);
