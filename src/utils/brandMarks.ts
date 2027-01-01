import type { BrandLogoId } from '../types';

export type ConcreteBrand = Exclude<BrandLogoId, 'auto' | 'custom' | 'none'>;

export const BRAND_OPTIONS: Array<{ id: BrandLogoId; label: string }> = [
  { id: 'auto', label: '自动识别' },
  { id: 'lumix', label: 'LUMIX' },
  { id: 'panasonic', label: 'Panasonic' },
  { id: 'leica', label: 'LEICA' },
  { id: 'sony', label: 'SONY' },
  { id: 'canon', label: 'Canon' },
  { id: 'nikon', label: 'Nikon' },
  { id: 'fujifilm', label: 'FUJIFILM' },
  { id: 'om', label: 'OM SYSTEM' },
  { id: 'olympus', label: 'OLYMPUS' },
  { id: 'hasselblad', label: 'HASSELBLAD' },
  { id: 'ricoh', label: 'RICOH' },
  { id: 'custom', label: '自定义 Logo / 文字' },
  { id: 'none', label: '不显示徽标' },
];

export interface BrandMarkOptions {
  brand: ConcreteBrand;
  primaryColor: string;
  accentColor: string;
  showAccent: boolean;
  height: number;
  x: number;
  /** Vertical center Y coordinate */
  centerY: number;
  align?: 'left' | 'center';
}

/**
 * Draw crisp minimalist vector/typographic brand badges onto Canvas 2D.
 * Works identically at preview scale, 300 DPI, and 600 DPI with zero external images.
 * Returns the rendered width in pixels.
 */
export function drawBrandMark(
  ctx: CanvasRenderingContext2D,
  opts: BrandMarkOptions
): number {
  const { brand, primaryColor, accentColor, showAccent, height, x, centerY, align = 'left' } = opts;

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // Helper to measure and align left/center cleanly
  const renderWordmark = (
    text: string,
    fontSpec: string,
    letterSpacingPx: number,
    options?: {
      withDot?: boolean;
      dotColor?: string;
      dotSide?: 'left' | 'right';
      badgeStyle?: 'none' | 'box' | 'circle';
    }
  ): number => {
    ctx.font = fontSpec;
    const chars = Array.from(text);
    const charWidths = chars.map((ch) => ctx.measureText(ch).width);
    const textWidth =
      charWidths.reduce((a, b) => a + b, 0) +
      Math.max(0, chars.length - 1) * letterSpacingPx;

    const withDot = Boolean(options?.withDot && showAccent);
    const dotR = height * 0.17;
    const dotGap = height * 0.30;
    const dotTotal = withDot ? dotR * 2 + dotGap : 0;

    if (options?.badgeStyle === 'circle') {
      // Classic Leica-inspired minimal red circle badge
      const radius = height * 0.56;
      const startX = align === 'center' ? x - radius : x;
      const cx = startX + radius;
      ctx.beginPath();
      ctx.arc(cx, centerY, radius, 0, Math.PI * 2);
      ctx.fillStyle = showAccent ? accentColor : primaryColor;
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `italic 700 ${Math.round(height * 0.36)}px "Georgia", "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Leica', cx, centerY + height * 0.02);
      return radius * 2;
    }

    if (options?.badgeStyle === 'box') {
      const padX = height * 0.34;
      const boxW = textWidth + padX * 2;
      const boxH = height * 0.96;
      const startX = align === 'center' ? x - boxW / 2 : x;
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = Math.max(1.2, height * 0.075);
      ctx.strokeRect(startX, centerY - boxH / 2, boxW, boxH);
      let cursor = startX + padX;
      ctx.fillStyle = primaryColor;
      chars.forEach((ch, idx) => {
        ctx.fillText(ch, cursor, centerY + height * 0.03);
        cursor += charWidths[idx] + letterSpacingPx;
      });
      return boxW;
    }

    const totalW = textWidth + dotTotal;
    let cursor = align === 'center' ? x - totalW / 2 : x;

    if (withDot && options?.dotSide === 'left') {
      ctx.beginPath();
      ctx.arc(cursor + dotR, centerY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = options.dotColor ?? accentColor;
      ctx.fill();
      cursor += dotTotal;
    }

    ctx.fillStyle = primaryColor;
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, cursor, centerY + height * 0.04);
      cursor += charWidths[idx] + letterSpacingPx;
    });

    if (withDot && options?.dotSide !== 'left') {
      const dotX = cursor - letterSpacingPx + dotGap + dotR;
      ctx.beginPath();
      ctx.arc(dotX, centerY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = options?.dotColor ?? accentColor;
      ctx.fill();
    }

    return totalW;
  };

  let drawnW = 0;

  switch (brand) {
    case 'lumix': {
      // Custom crisp geometric LUMIX wordmark with iconic L-bar accent
      const fs = Math.round(height * 0.96);
      const font = `800 ${fs}px "SF Pro Display", "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
      drawnW = renderWordmark('LUMIX', font, fs * 0.14, {
        withDot: false,
      });
      if (showAccent) {
        const startX = align === 'center' ? x - drawnW / 2 : x;
        const barW = drawnW * 0.28;
        const barH = Math.max(1.5, height * 0.11);
        ctx.fillStyle = accentColor;
        ctx.fillRect(startX, centerY + height * 0.56, barW, barH);
      }
      break;
    }
    case 'panasonic': {
      const fs = Math.round(height * 0.88);
      const font = `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`;
      drawnW = renderWordmark('Panasonic', font, fs * 0.02);
      break;
    }
    case 'leica': {
      drawnW = renderWordmark('Leica', '', 0, { badgeStyle: 'circle' });
      break;
    }
    case 'sony': {
      const fs = Math.round(height * 0.86);
      const font = `600 ${fs}px "Georgia", "Times New Roman", serif`;
      drawnW = renderWordmark('SONY', font, fs * 0.18);
      break;
    }
    case 'canon': {
      const fs = Math.round(height * 0.94);
      const font = `700 ${fs}px "Georgia", "Times New Roman", serif`;
      drawnW = renderWordmark('Canon', font, fs * 0.02, {
        withDot: false,
      });
      if (showAccent) {
        const startX = align === 'center' ? x - drawnW / 2 : x;
        ctx.fillStyle = accentColor;
        ctx.fillRect(startX, centerY + height * 0.54, drawnW, Math.max(1.4, height * 0.09));
      }
      break;
    }
    case 'nikon': {
      const fs = Math.round(height * 0.90);
      const font = `italic 800 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`;
      drawnW = renderWordmark('Nikon', font, fs * 0.04, {
        badgeStyle: showAccent ? 'box' : 'none',
      });
      break;
    }
    case 'fujifilm': {
      const fs = Math.round(height * 0.82);
      const font = `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`;
      drawnW = renderWordmark('FUJIFILM', font, fs * 0.10);
      break;
    }
    case 'om': {
      const fs = Math.round(height * 0.80);
      const font = `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`;
      drawnW = renderWordmark('OM SYSTEM', font, fs * 0.12);
      break;
    }
    case 'olympus': {
      const fs = Math.round(height * 0.82);
      const font = `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`;
      drawnW = renderWordmark('OLYMPUS', font, fs * 0.12);
      break;
    }
    case 'hasselblad': {
      const fs = Math.round(height * 0.74);
      const font = `500 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`;
      drawnW = renderWordmark('HASSELBLAD', font, fs * 0.24);
      break;
    }
    case 'ricoh': {
      const fs = Math.round(height * 0.84);
      const font = `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`;
      drawnW = renderWordmark('RICOH', font, fs * 0.15, {
        withDot: true,
        dotSide: 'left',
      });
      break;
    }
  }

  ctx.restore();
  return drawnW;
}

/** Measure exact rendered pixel width of a brand mark without drawing it. */
export function measureBrandMarkWidth(
  ctx: CanvasRenderingContext2D,
  brand: ConcreteBrand,
  height: number,
  showAccent: boolean
): number {
  ctx.save();
  const measureTracked = (text: string, fontSpec: string, letterSpacingPx: number): number => {
    ctx.font = fontSpec;
    const chars = Array.from(text);
    const total = chars.reduce((acc, ch) => acc + ctx.measureText(ch).width, 0);
    return total + Math.max(0, chars.length - 1) * letterSpacingPx;
  };
  let w = 0;
  switch (brand) {
    case 'lumix': {
      const fs = Math.round(height * 0.96);
      w = measureTracked('LUMIX', `800 ${fs}px "SF Pro Display", "Segoe UI", "Helvetica Neue", Arial, sans-serif`, fs * 0.14);
      break;
    }
    case 'panasonic': {
      const fs = Math.round(height * 0.88);
      w = measureTracked('Panasonic', `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`, fs * 0.02);
      break;
    }
    case 'leica':
      w = height * 1.12;
      break;
    case 'sony': {
      const fs = Math.round(height * 0.86);
      w = measureTracked('SONY', `600 ${fs}px "Georgia", "Times New Roman", serif`, fs * 0.18);
      break;
    }
    case 'canon': {
      const fs = Math.round(height * 0.94);
      w = measureTracked('Canon', `700 ${fs}px "Georgia", "Times New Roman", serif`, fs * 0.02);
      break;
    }
    case 'nikon': {
      const fs = Math.round(height * 0.90);
      w = measureTracked('Nikon', `italic 800 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`, fs * 0.04) + (showAccent ? height * 0.68 : 0);
      break;
    }
    case 'fujifilm': {
      const fs = Math.round(height * 0.82);
      w = measureTracked('FUJIFILM', `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`, fs * 0.10);
      break;
    }
    case 'om': {
      const fs = Math.round(height * 0.80);
      w = measureTracked('OM SYSTEM', `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`, fs * 0.12);
      break;
    }
    case 'olympus': {
      const fs = Math.round(height * 0.82);
      w = measureTracked('OLYMPUS', `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`, fs * 0.12);
      break;
    }
    case 'hasselblad': {
      const fs = Math.round(height * 0.74);
      w = measureTracked('HASSELBLAD', `500 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`, fs * 0.24);
      break;
    }
    case 'ricoh': {
      const fs = Math.round(height * 0.84);
      w = measureTracked('RICOH', `700 ${fs}px "SF Pro Display", "Segoe UI", Arial, sans-serif`, fs * 0.15) + (showAccent ? height * 0.64 : 0);
      break;
    }
  }
  ctx.restore();
  return w;
}
