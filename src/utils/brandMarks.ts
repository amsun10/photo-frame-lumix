import type { BrandLogoId } from '../types';

export type ConcreteBrand = Exclude<BrandLogoId, 'auto' | 'custom' | 'none'>;

/** Official LUMIX vector wordmark path (500×114 viewBox; ink bounds x:10..490, y:10.4..103.7).
 *  Trademark of Panasonic Holdings Corporation; used strictly for EXIF camera identification. */
const LUMIX_WORDMARK_PATH =
  'm 285.4,103.6 28.8,-43.6 -0.1,8.6 0,34.9 17.2,0 0,-70.6 -17.1,0 -37.8,56.8 -37,-56.8 -17.1,0 0,70.6 17.2,0 0,-34.9 -0.1,-8.6 28.8,43.6 z M 10,10.4 10,99.1 c 0,3.1 2.1,4.6 4.8,4.6 l 80.9,0 0,-12.5 -63.3,0 c -1.7,0 -2.4,-1.1 -2.4,-3.2 l 0,-77.6 z m 179.4,93.3 c 4.7,0 5.9,-1.8 8.3,-4.8 2.4,-3 5.9,-11.3 5.9,-20.8 l 0,-45 -17.2,0 0,41.9 c 0,5.8 0,11.6 -2.2,13.8 -2.2,2.2 -5.4,2.7 -10.7,2.7 l -35.6,0 c -5.4,0 -8.5,-0.4 -10.7,-2.7 -2.2,-2.2 -2.2,-8 -2.2,-13.8 l 0,-41.9 -17.2,0 0,45 c 0,9.5 3.6,17.8 5.9,20.8 2.4,3 3.5,4.8 8.3,4.8 z m 182.3,0 -17.2,0 0,-70.6 17.2,0 z M 490,103.5 447.7,67 l 39.4,-33.9 -21.8,0 -28.6,24.5 -28.4,-24.6 -21.9,0 39.6,34.1 -42.4,36.7 21.8,0 31.5,-27.3 31.4,27.2 z';
const LUMIX_INK_MIN_X = 10;
const LUMIX_INK_W = 480;
const LUMIX_INK_H = 93.3;
const LUMIX_INK_MID_Y = 57.05;
const LUMIX_SCALE_BOOST = 1.06;

let cachedLumixPath2D: Path2D | null = null;
function getLumixPath2D(): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  if (!cachedLumixPath2D) cachedLumixPath2D = new Path2D(LUMIX_WORDMARK_PATH);
  return cachedLumixPath2D;
}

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
      ctx.font = `italic 600 ${Math.round(height * 0.44)}px "Cormorant Garamond", "Georgia", serif`;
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
      // Official LUMIX vector wordmark rendered cleanly with Path2D for infinite DPI sharpness
      const targetH = height * LUMIX_SCALE_BOOST;
      const scale = targetH / LUMIX_INK_H;
      drawnW = LUMIX_INK_W * scale;
      const startX = align === 'center' ? x - drawnW / 2 : x;
      const path = getLumixPath2D();
      if (path) {
        ctx.save();
        ctx.translate(startX - LUMIX_INK_MIN_X * scale, centerY - LUMIX_INK_MID_Y * scale);
        ctx.scale(scale, scale);
        ctx.fillStyle = primaryColor;
        ctx.fill(path);
        ctx.restore();
      } else {
        const fs = Math.round(height * 0.92);
        const font = `800 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`;
        drawnW = renderWordmark('LUMIX', font, fs * 0.22);
      }
      break;
    }
    case 'panasonic': {
      const fs = Math.round(height * 0.86);
      const font = `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`;
      drawnW = renderWordmark('Panasonic', font, fs * 0.03);
      break;
    }
    case 'leica': {
      drawnW = renderWordmark('Leica', '', 0, { badgeStyle: 'circle' });
      break;
    }
    case 'sony': {
      const fs = Math.round(height * 0.92);
      const font = `600 ${fs}px "Cormorant Garamond", "Georgia", serif`;
      drawnW = renderWordmark('SONY', font, fs * 0.22);
      break;
    }
    case 'canon': {
      const fs = Math.round(height * 0.96);
      const font = `700 ${fs}px "Cormorant Garamond", "Georgia", serif`;
      drawnW = renderWordmark('Canon', font, fs * 0.03, {
        withDot: false,
      });
      if (showAccent) {
        const startX = align === 'center' ? x - drawnW / 2 : x;
        ctx.fillStyle = accentColor;
        ctx.fillRect(startX, centerY + height * 0.48, drawnW, Math.max(1.2, height * 0.075));
      }
      break;
    }
    case 'nikon': {
      const fs = Math.round(height * 0.86);
      const font = `italic 700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`;
      drawnW = renderWordmark('Nikon', font, fs * 0.05, {
        badgeStyle: showAccent ? 'box' : 'none',
      });
      break;
    }
    case 'fujifilm': {
      const fs = Math.round(height * 0.80);
      const font = `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`;
      drawnW = renderWordmark('FUJIFILM', font, fs * 0.14);
      break;
    }
    case 'om': {
      const fs = Math.round(height * 0.78);
      const font = `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`;
      drawnW = renderWordmark('OM SYSTEM', font, fs * 0.15);
      break;
    }
    case 'olympus': {
      const fs = Math.round(height * 0.80);
      const font = `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`;
      drawnW = renderWordmark('OLYMPUS', font, fs * 0.16);
      break;
    }
    case 'hasselblad': {
      const fs = Math.round(height * 0.72);
      const font = `500 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`;
      drawnW = renderWordmark('HASSELBLAD', font, fs * 0.28);
      break;
    }
    case 'ricoh': {
      const fs = Math.round(height * 0.82);
      const font = `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`;
      drawnW = renderWordmark('RICOH', font, fs * 0.18, {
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
      const targetH = height * LUMIX_SCALE_BOOST;
      w = (LUMIX_INK_W / LUMIX_INK_H) * targetH;
      break;
    }
    case 'panasonic': {
      const fs = Math.round(height * 0.86);
      w = measureTracked('Panasonic', `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`, fs * 0.03);
      break;
    }
    case 'leica':
      w = height * 1.12;
      break;
    case 'sony': {
      const fs = Math.round(height * 0.92);
      w = measureTracked('SONY', `600 ${fs}px "Cormorant Garamond", "Georgia", serif`, fs * 0.22);
      break;
    }
    case 'canon': {
      const fs = Math.round(height * 0.96);
      w = measureTracked('Canon', `700 ${fs}px "Cormorant Garamond", "Georgia", serif`, fs * 0.03);
      break;
    }
    case 'nikon': {
      const fs = Math.round(height * 0.86);
      w = measureTracked('Nikon', `italic 700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`, fs * 0.05) + (showAccent ? height * 0.68 : 0);
      break;
    }
    case 'fujifilm': {
      const fs = Math.round(height * 0.80);
      w = measureTracked('FUJIFILM', `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`, fs * 0.14);
      break;
    }
    case 'om': {
      const fs = Math.round(height * 0.78);
      w = measureTracked('OM SYSTEM', `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`, fs * 0.15);
      break;
    }
    case 'olympus': {
      const fs = Math.round(height * 0.80);
      w = measureTracked('OLYMPUS', `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`, fs * 0.16);
      break;
    }
    case 'hasselblad': {
      const fs = Math.round(height * 0.72);
      w = measureTracked('HASSELBLAD', `500 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`, fs * 0.28);
      break;
    }
    case 'ricoh': {
      const fs = Math.round(height * 0.82);
      w = measureTracked('RICOH', `700 ${fs}px "Inter", "Helvetica Neue", Arial, sans-serif`, fs * 0.18) + (showAccent ? height * 0.64 : 0);
      break;
    }
  }
  ctx.restore();
  return w;
}
