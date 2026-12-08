import { describe, expect, it } from 'vitest';
import {
  RestrictedItemError,
  assertNotRestrictedItem,
  checkRestrictedItem,
} from './restricted-items.js';

describe('restricted-items server blocklist', () => {
  it('blocks tobacco, alcohol, medicines, and restricted categories', () => {
    expect(checkRestrictedItem({ name: 'Gold Flake Kings 10s' }).restricted).toBe(true);
    expect(checkRestrictedItem({ name: 'Marlboro Advance Cigarette' }).restricted).toBe(true);
    expect(checkRestrictedItem({ name: 'Kingfisher Beer 650ml' }).restricted).toBe(true);
    expect(checkRestrictedItem({ name: 'Dolo 650 Paracetamol' }).restricted).toBe(true);
    expect(checkRestrictedItem({ name: 'Custom Item', categorySlug: 'tobacco' }).restricted).toBe(
      true,
    );
    expect(() => assertNotRestrictedItem({ name: 'Nicotine Vape Pod' })).toThrow(
      RestrictedItemError,
    );
  });

  it('allows normal kirana groceries and household staples', () => {
    expect(checkRestrictedItem({ name: 'Tata Salt 1 kg', categorySlug: 'staples' }).restricted).toBe(
      false,
    );
    expect(checkRestrictedItem({ name: 'Nandini GoodLife Milk 500 ml' }).restricted).toBe(false);
    expect(checkRestrictedItem({ name: 'Sona Masoori Rice 5 kg' }).restricted).toBe(false);
    expect(checkRestrictedItem({ name: 'Ginger Beer Non-Alcoholic' }).restricted).toBe(true); // conservative keyword safety
    expect(checkRestrictedItem({ name: 'Ginger Ale 300 ml' }).restricted).toBe(false);
    expect(checkRestrictedItem({ name: 'Toor Dal 1 kg' }).restricted).toBe(false);
  });
});
