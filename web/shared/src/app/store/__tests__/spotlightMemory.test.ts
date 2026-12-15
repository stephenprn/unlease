import { describe, expect, it } from 'vitest';

import { forgetSpotlightMemory, loadSpotlightMemory, recordPick, recordVisit, useSpotlightMemory } from '../spotlight';

describe('what the spotlight remembers', () => {
  it('is forgotten whole when the browser changes person, kept storage included', () => {
    recordVisit('note:01a27912-946b-740b-b01d-f9171eb533db');
    recordPick('code portail', 'note:01a27912-946b-740b-b01d-f9171eb533db');
    expect(useSpotlightMemory.getState().recent).toHaveLength(1);
    forgetSpotlightMemory();
    expect(useSpotlightMemory.getState()).toEqual({ recent: [], picks: [] });
    // Read again from storage (a page loaded again): nothing comes back.
    loadSpotlightMemory();
    expect(useSpotlightMemory.getState()).toEqual({ recent: [], picks: [] });
  });
});
