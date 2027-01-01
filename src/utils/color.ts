export function parseHexColor(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.trim().replace(/^#/, '');
  let full = cleaned;
  if (cleaned.length === 3) {
    full = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { r: 255, g: 255, b: 255 };
  }
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

/** WCAG relative luminance in [0, 1] */
export function getLuminance(hex: string): number {
  const { r, g, b } = parseHexColor(hex);
  const srgb = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

export interface InkPalette {
  isDarkBg: boolean;
  primary: string;
  secondary: string;
  muted: string;
  divider: string;
  hairline: string;
}

export function resolveInkPalette(
  bgColor: string,
  textTone: 'auto' | 'dark' | 'light'
): InkPalette {
  const lum = getLuminance(bgColor);
  const isDarkBg =
    textTone === 'light' ? true : textTone === 'dark' ? false : lum < 0.42;

  if (isDarkBg) {
    return {
      isDarkBg: true,
      primary: 'rgba(246, 245, 242, 0.94)',
      secondary: 'rgba(220, 222, 228, 0.72)',
      muted: 'rgba(195, 198, 206, 0.56)',
      divider: 'rgba(255, 255, 255, 0.20)',
      hairline: 'rgba(255, 255, 255, 0.16)',
    };
  }

  return {
    isDarkBg: false,
    primary: 'rgba(22, 23, 27, 0.92)',
    secondary: 'rgba(56, 60, 68, 0.70)',
    muted: 'rgba(96, 102, 112, 0.58)',
    divider: 'rgba(22, 23, 27, 0.18)',
    hairline: 'rgba(22, 23, 27, 0.14)',
  };
}
