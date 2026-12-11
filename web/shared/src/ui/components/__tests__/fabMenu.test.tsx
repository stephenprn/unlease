import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FabMenu } from '../FabMenu';
import { resetLayers } from '../layers';

describe('the capture pebble', () => {
  afterEach(() => resetLayers());

  it('makes its one thing at once', async () => {
    const user = userEvent.setup();
    const make = vi.fn();
    render(<FabMenu actions={[{ icon: 'plus', label: 'Nouvelle page', run: make }]} />);
    await user.click(screen.getByRole('button', { name: 'Nouvelle page' }));
    expect(make).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens its choices, the first nearest the thumb, and makes the one picked', async () => {
    const user = userEvent.setup();
    const note = vi.fn();
    const list = vi.fn();
    render(
      <FabMenu
        label="Créer"
        actions={[
          { icon: 'note', label: 'Note', run: note },
          { icon: 'checklist', label: 'Liste', run: list },
        ]}
      />,
    );
    const pebble = screen.getByRole('button', { name: 'Créer' });
    expect(pebble).toHaveAttribute('aria-expanded', 'false');
    await user.click(pebble);
    const items = screen.getAllByRole('menuitem');
    // Drawn from the top: the first choice is the last, over the pebble.
    expect(items.map(item => item.textContent)).toEqual(['Liste', 'Note']);
    await user.click(screen.getByRole('menuitem', { name: 'Liste' }));
    expect(list).toHaveBeenCalledOnce();
    expect(note).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('closes its choices on Escape and on the cross, making nothing', async () => {
    const user = userEvent.setup();
    const note = vi.fn();
    render(
      <FabMenu
        label="Créer"
        actions={[
          { icon: 'note', label: 'Note', run: note },
          { icon: 'link', label: 'Lien', run: note },
        ]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Créer' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Créer' }));
    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(note).not.toHaveBeenCalled();
  });

  it('steps aside while something else holds the foot', async () => {
    const { rerender } = render(<FabMenu actions={[{ icon: 'plus', label: 'Nouvelle note', run: () => {} }]} />);
    rerender(<FabMenu visible={false} actions={[{ icon: 'plus', label: 'Nouvelle note', run: () => {} }]} />);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Nouvelle note' })).not.toBeInTheDocument());
  });
});
