import { describe, expect, it } from 'vitest';

import { emojiKey, fold, loadEmojiCatalogue, sameEmoji, searchEmoji, typedEmoji } from '@shared/ui/components/emojiSearch';

describe('emoji search', () => {
  it('folds accents, case and ligatures', () => {
    expect(fold('Cœur  Brisé!')).toBe('coeur brise');
  });

  it('finds an emoji by its French or its English name', async () => {
    const catalogue = await loadEmojiCatalogue();
    const found = (query: string, languages: readonly ('fr' | 'en')[]) => searchEmoji(catalogue, query, languages).map(entry => entry.emoji);
    expect(found('coeur', ['fr']).slice(0, 3)).toContain('❤️');
    expect(found('pain', ['fr'])[0]).toBe('🍞');
    expect(found('bread', ['en'])[0]).toBe('🍞');
    expect(found('fusée', ['fr'])).toContain('🚀');
    expect(found('coeur rouge', ['fr'])).toContain('❤️');
  });

  it('reads only the languages chosen', async () => {
    const catalogue = await loadEmojiCatalogue();
    expect(searchEmoji(catalogue, 'bread', ['fr']).map(entry => entry.emoji)).not.toContain('🍞');
    expect(searchEmoji(catalogue, 'bread', ['fr', 'en']).map(entry => entry.emoji)).toContain('🍞');
  });

  it('takes a pasted emoji as it is', () => {
    expect(typedEmoji(' 👩🏽‍🍳 et le reste')).toBe('👩🏽‍🍳');
    expect(typedEmoji('soleil')).toBeNull();
  });

  it('takes an emoji with or without its variation selector for the same one', async () => {
    // A page's icon chosen from an older catalogue, or typed on a keyboard, may carry U+FE0F.
    expect(sameEmoji('👍\uFE0F', '👍')).toBe(true);
    expect(sameEmoji('❤️', '❤')).toBe(true);
    expect(sameEmoji('👍', '👎')).toBe(false);
    expect(sameEmoji('👍', null)).toBe(false);
    const catalogue = await loadEmojiCatalogue();
    const keys = new Set(catalogue.emojis.map(entry => emojiKey(entry.emoji)));
    expect(keys.size).toBe(catalogue.emojis.length);
  });
});
