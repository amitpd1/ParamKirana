import { THEME_PALETTE_KEYS } from '@paramkirana/shared';
import { describe, expect, it } from 'vitest';
import {
  buildStoreThemeStyle,
  getContrastRatio,
  getStoreThemeCssVariables,
  resolveThemePalette,
} from './theme';

describe('store theme palette resolver', () => {
  it('resolves every curated palette key accurately', () => {
    for (const key of THEME_PALETTE_KEYS) {
      const palette = resolveThemePalette(key);
      expect(palette.key).toBe(key);
      expect(palette.primaryHex).toMatch(/^#[0-9A-F]{6}$/i);
      expect(palette.surfaceHex).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('falls back to emerald for unknown, empty, or unsafe palette inputs', () => {
    expect(resolveThemePalette(undefined).key).toBe('emerald');
    expect(resolveThemePalette(null).key).toBe('emerald');
    expect(resolveThemePalette('').key).toBe('emerald');
    expect(resolveThemePalette('#ff0000; background:url(x)').key).toBe('emerald');
    expect(resolveThemePalette('__proto__').key).toBe('emerald');
  });

  it('emits CSS custom properties for store shell styling', () => {
    const vars = getStoreThemeCssVariables('saffron');
    expect(vars['--pk-primary']).toBe('#B45309');
    expect(vars['--pk-primary-foreground']).toBe('#FFFFFF');
    expect(vars['--pk-surface']).toBe('#FFFBEB');
    expect(vars['--pk-accent']).toBe('#92400E');
    expect(vars['--pk-primary-rgb']).toBe('180 83 9');

    const style = buildStoreThemeStyle('indigo') as Record<string, string>;
    expect(style['--pk-primary']).toBe('#3730A3');
  });

  it('maintains WCAG AA (>= 4.5:1) text contrast for every curated palette', () => {
    for (const key of THEME_PALETTE_KEYS) {
      const vars = getStoreThemeCssVariables(key);
      expect(
        getContrastRatio(vars['--pk-primary'], vars['--pk-primary-foreground']),
        `${key} primary vs foreground contrast`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        getContrastRatio(vars['--pk-accent'], vars['--pk-primary-foreground']),
        `${key} accent vs foreground contrast`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        getContrastRatio(vars['--pk-text'], vars['--pk-surface']),
        `${key} text vs surface contrast`,
      ).toBeGreaterThanOrEqual(7);

      expect(
        getContrastRatio(vars['--pk-text-muted'], vars['--pk-surface']),
        `${key} muted text vs surface contrast`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        getContrastRatio(vars['--pk-primary'], vars['--pk-surface']),
        `${key} primary vs surface contrast`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
