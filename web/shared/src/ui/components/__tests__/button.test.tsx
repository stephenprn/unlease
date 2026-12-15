import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { GLYPHS } from '@unlease/design/glyphs';

import { Button } from '../Button';

describe('a button drawn by its glyph alone', () => {
  it('keeps its words as its name and its tooltip, never on its face', () => {
    render(
      <Button icon="pause" iconOnly>
        Pause
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Pause' });
    // The words are there for a screen reader only; the app's own tooltip says them under the pointer.
    expect(button.querySelector('.sr-only')).toHaveTextContent('Pause');
    expect(button).toHaveAttribute('data-tip', 'Pause');
    expect(button).not.toHaveAttribute('title');
    // The glyph at the size of a face, not of a word's companion.
    expect(button.querySelector('svg')).toHaveAttribute('width', '24');
  });

  it('takes the size it is given, and a title of its own in place of the tooltip', () => {
    render(
      <Button icon="go" iconOnly iconSize={32} title="Démarrer le chronomètre">
        Démarrer
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Démarrer' });
    expect(button.querySelector('svg')).toHaveAttribute('width', '32');
    expect(button).toHaveAttribute('title', 'Démarrer le chronomètre');
    expect(button).not.toHaveAttribute('data-tip');
  });

  it('keeps its words on its face when it has no glyph to stand for them', () => {
    render(<Button iconOnly>Enregistrer</Button>);
    const button = screen.getByRole('button', { name: 'Enregistrer' });
    expect(button.querySelector('.sr-only')).toBeNull();
    expect(button).not.toHaveAttribute('data-tip');
  });

  it('has a solid form to draw for start, pause and stop, on the line form’s own shape', () => {
    for (const name of ['go', 'pause', 'stop'] as const) {
      const glyph = GLYPHS[name];
      expect(glyph.solid).not.toBeNull();
      // The same edge, filled: the two forms are one size.
      expect(glyph.solid!.fill).toBe(glyph.line.stroke);
      expect(glyph.solid!.stroke).toBe(glyph.line.stroke);
    }
  });
});
