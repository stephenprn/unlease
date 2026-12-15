/**
 * The bar's names are never cut: in a slot too narrow for the longest at label's 14, the four take a
 * smaller size together (the web's bar counts the same in its stylesheet).
 */
import { TAB_NAME, tabNameSize } from '../TabBar';

describe('the tab bar’s names', () => {
  it('keep label’s size where the longest name fits its sheet', () => {
    // Four places on a phone 412 wide and more, three on any phone.
    expect(tabNameSize(412 / 4)).toBe(14);
    expect(tabNameSize(448 / 4)).toBe(14);
    expect(tabNameSize(360 / 3)).toBe(14);
  });

  it('shrink together on a narrower phone, never under 12', () => {
    expect(tabNameSize(390 / 4)).toBe(13.6);
    expect(tabNameSize(360 / 4)).toBe(12.3);
    expect(tabNameSize(320 / 4)).toBe(TAB_NAME.least);
  });

  it('wait for the bar’s width at label’s size', () => {
    expect(tabNameSize(0)).toBe(TAB_NAME.size);
  });
});
