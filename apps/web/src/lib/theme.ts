import type { CSSProperties } from 'react';
import {
  STORE_THEME_PALETTES,
  type StoreThemePalette,
  type ThemePaletteKey,
  resolveThemePalette,
} from '@paramkirana/shared';

export { STORE_THEME_PALETTES, resolveThemePalette };
export type { StoreThemePalette, ThemePaletteKey };

export interface StoreThemeCssVariables {
  '--pk-primary': string;
  '--pk-primary-foreground': string;
  '--pk-surface': string;
  '--pk-accent': string;
  '--pk-border': string;
  '--pk-text': string;
  '--pk-text-muted': string;
  '--pk-primary-rgb': string;
}

const PALETTE_BORDER_HEX: Readonly<Record<ThemePaletteKey, string>> = {
  emerald: '#A7F3D0',
  saffron: '#FDE68A',
  indigo: '#C7D2FE',
  terracotta: '#FED7AA',
  slate: '#CBD5E1',
};

const SAFE_TEXT_HEX = '#0F172A';
const SAFE_TEXT_MUTED_HEX = '#475569';

function parseHexColor(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    throw new RangeError(`Expected 6-digit hex color, received: ${hex}`);
  }
  return [
    Number.parseInt(cleaned.slice(0, 2), 16),
    Number.parseInt(cleaned.slice(2, 4), 16),
    Number.parseInt(cleaned.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const channels = parseHexColor(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  const [r, g, b] = channels as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes WCAG 2.1 contrast ratio between two 6-digit hex colors (range 1 to 21).
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Builds safe CSS custom properties from a store's curated `themePaletteKey`.
 * Unknown or invalid keys always fall back to the high-contrast `emerald` palette.
 */
export function getStoreThemeCssVariables(paletteKey?: string | null): StoreThemeCssVariables {
  const palette = resolveThemePalette(paletteKey);
  const [r, g, b] = parseHexColor(palette.primaryHex);

  return {
    '--pk-primary': palette.primaryHex,
    '--pk-primary-foreground': palette.primaryForegroundHex,
    '--pk-surface': palette.surfaceHex,
    '--pk-accent': palette.accentHex,
    '--pk-border': PALETTE_BORDER_HEX[palette.key],
    '--pk-text': SAFE_TEXT_HEX,
    '--pk-text-muted': SAFE_TEXT_MUTED_HEX,
    '--pk-primary-rgb': `${r} ${g} ${b}`,
  };
}

export function buildStoreThemeStyle(paletteKey?: string | null): CSSProperties {
  return getStoreThemeCssVariables(paletteKey) as unknown as CSSProperties;
}
