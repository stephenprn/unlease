/**
 * A button drawn by its glyph alone (`iconOnly`: play, pause, reset, a lap, stop): no words on its
 * face, its label still what TalkBack says, its glyph larger and solid where it has that form.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { GLYPHS } from '@unlease/design/glyphs';

import { Button } from '../Button';
import { ThemeProvider } from '../../theme/ThemeProvider';

const noop = (): void => {};

function draw(button: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<ThemeProvider>{button}</ThemeProvider>);
  });
  return tree;
}

/** What is drawn, as the native views: the glyph's canvas, its filled paths, the words. */
const host = (tree: ReactTestRenderer, test: (node: ReactTestInstance) => boolean): ReactTestInstance[] => tree.root.findAll(node => typeof node.type === 'string' && test(node));
const glyph = (tree: ReactTestRenderer): ReactTestInstance => host(tree, node => node.props.vbWidth === 24)[0]!;
const filled = (tree: ReactTestRenderer): string[] => host(tree, node => typeof node.props.d === 'string' && node.props.fill != null).map(node => node.props.d as string);
const words = (tree: ReactTestRenderer): string[] => host(tree, node => typeof node.props.children === 'string').map(node => node.props.children as string);
const button = (tree: ReactTestRenderer, label: string): ReactTestInstance[] => host(tree, node => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label);

describe('a button drawn by its glyph alone', () => {
  it('shows no words, keeps its label for TalkBack and draws its glyph solid', () => {
    const tree = draw(<Button iconOnly icon="pause" label="Pause" onPress={noop} />);
    expect(button(tree, 'Pause')).toHaveLength(1);
    expect(words(tree)).toEqual([]);
    expect(glyph(tree).props.bbWidth).toBe(24);
    expect(filled(tree)).toEqual([GLYPHS.pause.solid!.fill]);
  });

  it('takes the size it is given', () => {
    const tree = draw(<Button iconOnly iconSize={32} icon="go" label="Démarrer" onPress={noop} />);
    expect(glyph(tree).props.bbWidth).toBe(32);
  });

  it('keeps a glyph with no solid form as its line', () => {
    const tree = draw(<Button kind="tonal" iconOnly icon="restore" label="Réinitialiser" onPress={noop} />);
    expect(button(tree, 'Réinitialiser')).toHaveLength(1);
    expect(filled(tree)).toEqual([]);
  });

  it('keeps its words when it has no glyph to stand for them, and a worded button its line glyph', () => {
    expect(words(draw(<Button iconOnly label="Enregistrer" onPress={noop} />))).toEqual(['Enregistrer']);
    const worded = draw(<Button icon="stop" label="Arrêter" onPress={noop} />);
    expect(words(worded)).toEqual(['Arrêter']);
    expect(glyph(worded).props.bbWidth).toBe(18);
    expect(filled(worded)).toEqual([]);
  });

  it('has a solid form to draw for start, pause and stop, on the line form’s own shape', () => {
    for (const name of ['go', 'pause', 'stop'] as const) expect(GLYPHS[name].solid?.fill).toBe(GLYPHS[name].line.stroke);
  });
});
