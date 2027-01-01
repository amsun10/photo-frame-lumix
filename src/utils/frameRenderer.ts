import { FONT_STACKS } from '../constants/papers';
import type { ComputedFrameLayout, FontStyleId, FrameSettings, PhotoItem } from '../types';
import { drawBrandMark, measureBrandMarkWidth, type ConcreteBrand } from './brandMarks';
import { resolveInkPalette } from './color';
import { formatAperture, formatFocalLength, formatIso, formatShutter } from './exifParser';
import { applyPhotoFilterToCanvas, hasActiveFilter } from './filterEngine';

const logoImageCache = new Map<string, HTMLImageElement>();

export function preloadCustomLogo(dataUrl: string | null): Promise<HTMLImageElement | null> {
  if (!dataUrl) return Promise.resolve(null);
  const cached = logoImageCache.get(dataUrl);
  if (cached && cached.complete) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      logoImageCache.set(dataUrl, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function getCachedCustomLogo(dataUrl: string | null): HTMLImageElement | null {
  if (!dataUrl) return null;
  const img = logoImageCache.get(dataUrl);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export function resolveEffectiveSettings(
  globalSettings: FrameSettings,
  photo: PhotoItem
): FrameSettings {
  return {
    ...globalSettings,
    ...photo.override,
  };
}

export interface ResolvedCaption {
  brand: ConcreteBrand | 'custom' | 'none';
  customBrandLabel: string;
  model: string;
  lens: string;
  paramsList: string[];
  paramsInline: string;
  date: string;
  title: string;
}

export async function ensureFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.allSettled([
      document.fonts.load('600 24px "Inter"'),
      document.fonts.load('800 24px "Inter"'),
      document.fonts.load('600 24px "Barlow Condensed"'),
      document.fonts.load('600 24px "Cormorant Garamond"'),
      document.fonts.load('500 24px "IBM Plex Mono"'),
    ]);
    await document.fonts.ready;
  } catch {
    // Fallback cleanly if font API is restricted
  }
}

interface TypoProfile {
  primaryFont: string;
  secondaryFont: string;
  metaFont: string;
  modelWeight: number;
  paramsWeight: number;
  sizeBoost: number;
  modelTrack: number;
  lensTrack: number;
  paramsTrack: number;
  dateTrack: number;
}

function getTypoProfile(style: FontStyleId): TypoProfile {
  switch (style) {
    case 'condensed':
      return {
        primaryFont: FONT_STACKS.condensed,
        secondaryFont: FONT_STACKS.sans,
        metaFont: FONT_STACKS.condensed,
        modelWeight: 600,
        paramsWeight: 600,
        sizeBoost: 1.16,
        modelTrack: 0.045,
        lensTrack: 0.015,
        paramsTrack: 0.035,
        dateTrack: 0.08,
      };
    case 'serif':
      return {
        primaryFont: FONT_STACKS.serif,
        secondaryFont: FONT_STACKS.sans,
        metaFont: FONT_STACKS.sans,
        modelWeight: 600,
        paramsWeight: 500,
        sizeBoost: 1.18,
        modelTrack: 0.025,
        lensTrack: 0.02,
        paramsTrack: 0.02,
        dateTrack: 0.09,
      };
    case 'mono':
      return {
        primaryFont: FONT_STACKS.mono,
        secondaryFont: FONT_STACKS.mono,
        metaFont: FONT_STACKS.mono,
        modelWeight: 600,
        paramsWeight: 500,
        sizeBoost: 0.92,
        modelTrack: 0.01,
        lensTrack: 0.0,
        paramsTrack: 0.015,
        dateTrack: 0.06,
      };
    default:
      return {
        primaryFont: FONT_STACKS.sans,
        secondaryFont: FONT_STACKS.sans,
        metaFont: FONT_STACKS.sans,
        modelWeight: 600,
        paramsWeight: 600,
        sizeBoost: 0.96,
        modelTrack: 0.035,
        lensTrack: 0.022,
        paramsTrack: 0.02,
        dateTrack: 0.09,
      };
  }
}

function measureTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  trackingPx: number
): number {
  if (!text) return 0;
  if (Math.abs(trackingPx) < 0.05) return ctx.measureText(text).width;
  const chars = Array.from(text);
  const sum = chars.reduce((acc, ch) => acc + ctx.measureText(ch).width, 0);
  return sum + Math.max(0, chars.length - 1) * trackingPx;
}

function fillTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  trackingPx: number,
  align: 'left' | 'center' | 'right' = 'left'
): number {
  if (!text) return 0;
  const totalW = measureTrackedText(ctx, text, trackingPx);
  if (Math.abs(trackingPx) < 0.05) {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    return totalW;
  }
  const chars = Array.from(text);
  let cursor = align === 'center' ? x - totalW / 2 : align === 'right' ? x - totalW : x;
  ctx.textAlign = 'left';
  chars.forEach((ch) => {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + trackingPx;
  });
  return totalW;
}

function dedupeBrandFromModel(model: string, brand: ConcreteBrand | 'custom' | 'none', isManualOverride: boolean): string {
  if (!model || isManualOverride || brand === 'none' || brand === 'custom') return model;
  if (brand === 'lumix') {
    const trimmed = model.replace(/^LUMIX\s+/i, '').trim();
    return trimmed || model;
  }
  if (brand === 'leica') {
    return model.replace(/^LEICA\s+/i, '').trim() || model;
  }
  if (brand === 'hasselblad') {
    return model.replace(/^HASSELBLAD\s+/i, '').trim() || model;
  }
  return model;
}

export function resolveCaption(photo: PhotoItem, settings: FrameSettings): ResolvedCaption {
  const ov = photo.exifOverride;
  const exif = photo.exif;

  let brand: ConcreteBrand | 'custom' | 'none' = 'none';
  if (settings.logoMode === 'none') {
    brand = 'none';
  } else if (settings.logoMode === 'custom') {
    brand = 'custom';
  } else if (settings.logoMode === 'auto') {
    brand = exif.detectedBrand ?? 'none';
  } else {
    brand = settings.logoMode;
  }

  const rawModel = settings.showModel ? (ov.model ?? exif.model).trim() : '';
  const model = dedupeBrandFromModel(rawModel, brand, Boolean(ov.model?.trim()));
  const lens = settings.showLens ? (ov.lens ?? exif.lens).trim() : '';

  const focal = settings.showFocalLength
    ? (ov.focalText ?? formatFocalLength(exif.focalLengthMm, exif.focalLength35mm, settings.useEquivFocal)).trim()
    : '';
  const aperture = settings.showAperture ? (ov.apertureText ?? formatAperture(exif.fNumber)).trim() : '';
  const shutter = settings.showShutter ? (ov.shutterText ?? formatShutter(exif.exposureTime)).trim() : '';
  const iso = settings.showIso ? (ov.isoText ?? formatIso(exif.iso)).trim() : '';

  const paramsList = [focal, aperture, shutter, iso].filter(Boolean);
  const paramsInline = paramsList.join(' · ');

  const date = settings.showDate ? (ov.dateText ?? exif.dateTaken).trim() : '';
  const title = settings.showTitle ? (ov.title ?? settings.defaultTitle ?? '').trim() : '';

  return {
    brand,
    customBrandLabel: settings.customBrandLabel.trim(),
    model,
    lens,
    paramsList,
    paramsInline,
    date,
    title,
  };
}

export interface RenderOptions {
  showGuides: boolean;
  /** Skip photo filter/grain/vignette (used for press-and-hold Compare Original) */
  bypassFilter?: boolean;
  /** Skip drawing the title text while the inline canvas editor input is active */
  hideTitleForInlineEdit?: boolean;
}

export interface TitleOverlayInfo {
  /** Top-left X, Y, Width, Height in canvas pixel coordinates */
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
  fontFamily: string;
  color: string;
  isDarkBg: boolean;
  letterSpacingEm: number;
}

export function renderFramedPhoto(
  ctx: CanvasRenderingContext2D,
  photo: PhotoItem,
  settings: FrameSettings,
  layout: ComputedFrameLayout,
  options: RenderOptions
): TitleOverlayInfo | null {
  const { canvasW, canvasH, photoRect, barRect, srcRect, safeInsetPx } = layout;
  const ink = resolveInkPalette(settings.bgColor, settings.textTone);
  const fontFamily = FONT_STACKS[settings.fontStyle];
  const shortSide = Math.min(canvasW, canvasH);

  // 1. Background paper fill
  ctx.save();
  ctx.fillStyle = settings.bgColor || '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.restore();

  // 2. Optional subtle shadow beneath photo (OFF by default for clean printing)
  if (settings.showShadow) {
    ctx.save();
    ctx.shadowColor = ink.isDarkBg ? 'rgba(0, 0, 0, 0.58)' : 'rgba(15, 18, 24, 0.22)';
    ctx.shadowBlur = Math.max(8, shortSide * 0.022);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(2, shortSide * 0.006);
    ctx.fillStyle = settings.bgColor || '#FFFFFF';
    ctx.fillRect(photoRect.x, photoRect.y, photoRect.w, photoRect.h);
    ctx.restore();
  }

  // 3. Draw photo clipped cleanly inside photoRect with high-quality resampling + optional filter
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const filterOpts = {
    filterId: settings.filterId,
    intensity: settings.filterIntensity,
    grain: settings.filterGrain,
    vignette: settings.filterVignette,
    customLutId: settings.customLutId,
  };
  if (!options.bypassFilter && hasActiveFilter(filterOpts)) {
    const offW = Math.max(1, Math.round(photoRect.w));
    const offH = Math.max(1, Math.round(photoRect.h));
    const off = document.createElement('canvas');
    off.width = offW;
    off.height = offH;
    const octx = off.getContext('2d');
    if (octx) {
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(photo.image, srcRect.x, srcRect.y, srcRect.w, srcRect.h, 0, 0, offW, offH);
      applyPhotoFilterToCanvas(off, filterOpts);
      ctx.drawImage(off, photoRect.x, photoRect.y, photoRect.w, photoRect.h);
      off.width = 0;
      off.height = 0;
    } else {
      ctx.drawImage(
        photo.image,
        srcRect.x,
        srcRect.y,
        srcRect.w,
        srcRect.h,
        photoRect.x,
        photoRect.y,
        photoRect.w,
        photoRect.h
      );
    }
  } else {
    ctx.drawImage(
      photo.image,
      srcRect.x,
      srcRect.y,
      srcRect.w,
      srcRect.h,
      photoRect.x,
      photoRect.y,
      photoRect.w,
      photoRect.h
    );
  }
  ctx.restore();

  // 4. Optional crisp inner hairline around photo
  if (settings.showHairline) {
    ctx.save();
    const lw = Math.max(1, shortSide * 0.0012);
    ctx.strokeStyle = ink.hairline;
    ctx.lineWidth = lw;
    ctx.strokeRect(
      photoRect.x + lw / 2,
      photoRect.y + lw / 2,
      photoRect.w - lw,
      photoRect.h - lw
    );
    ctx.restore();
  }

  // 5. Render caption bar per template
  let titleOverlay: TitleOverlayInfo | null = null;
  if (settings.template !== 'matte') {
    const caption = resolveCaption(photo, settings);
    const customLogoImg =
      caption.brand === 'custom' ? getCachedCustomLogo(settings.customLogoDataUrl) : null;

    if (settings.template === 'maximize') {
      const placement = layout.maximizePlacement ?? 'overlay';
      if (placement === 'overlay') {
        drawOverlayCaptionBar(ctx, caption, customLogoImg, settings, fontFamily, photoRect, shortSide);
      } else if (placement === 'side' && barRect.w > 8) {
        drawVerticalSideBar(ctx, caption, customLogoImg, settings, ink, fontFamily, barRect, shortSide);
      } else if (barRect.h > 8) {
        drawClassicBar(ctx, caption, customLogoImg, settings, ink, fontFamily, barRect, shortSide, true, safeInsetPx);
      }
    } else if (barRect.h > 8) {
      const printSafeBottom = layout.hasPaperSpec && settings.enforceSafeMargin ? safeInsetPx : 0;
      if (settings.template === 'classic') {
        drawClassicBar(ctx, caption, customLogoImg, settings, ink, fontFamily, barRect, shortSide, false, printSafeBottom);
      } else if (settings.template === 'gallery') {
        titleOverlay = drawGalleryBar(
          ctx,
          caption,
          customLogoImg,
          settings,
          ink,
          fontFamily,
          barRect,
          shortSide,
          printSafeBottom,
          Boolean(options.hideTitleForInlineEdit)
        );
      } else if (settings.template === 'polaroid') {
        titleOverlay = drawPolaroidBar(
          ctx,
          caption,
          customLogoImg,
          settings,
          ink,
          fontFamily,
          barRect,
          shortSide,
          printSafeBottom,
          Boolean(options.hideTitleForInlineEdit)
        );
      }
    }
  }

  // 6. Preview-only print cut/safe margin guide overlay
  if (options.showGuides && layout.hasPaperSpec && safeInsetPx > 1) {
    drawSafeMarginGuide(ctx, canvasW, canvasH, safeInsetPx, settings.safeMarginMm, ink.isDarkBg);
  }

  return titleOverlay;
}

function drawSafeMarginGuide(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  inset: number,
  mm: number,
  isDarkBg: boolean
): void {
  ctx.save();

  // Soft tint across the outer bleed / guillotine-risk zone
  ctx.fillStyle = isDarkBg ? 'rgba(245, 158, 11, 0.14)' : 'rgba(220, 68, 55, 0.10)';
  ctx.fillRect(0, 0, w, inset); // top
  ctx.fillRect(0, h - inset, w, inset); // bottom
  ctx.fillRect(0, inset, inset, h - inset * 2); // left
  ctx.fillRect(w - inset, inset, inset, h - inset * 2); // right

  // Crisp dashed inner safe rectangle
  ctx.strokeStyle = isDarkBg ? 'rgba(251, 191, 36, 0.85)' : 'rgba(220, 68, 55, 0.78)';
  const lw = Math.max(1.2, Math.min(w, h) * 0.0018);
  ctx.lineWidth = lw;
  ctx.setLineDash([lw * 4.5, lw * 3.5]);
  ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);

  // Micro badge centered cleanly inside top bleed margin band (keeps photo corners unobstructed)
  const fontSize = Math.max(10, Math.round(Math.min(inset * 0.54, Math.min(w, h) * 0.0145)));
  ctx.setLineDash([]);
  ctx.font = `600 ${fontSize}px ${FONT_STACKS.sans}`;
  const label = `冲印安全线 ${mm.toFixed(1)}mm`;
  const tw = ctx.measureText(label).width;
  const padX = fontSize * 0.55;
  const bh = Math.min(inset - 2, fontSize * 1.45);
  const bx = (w - (tw + padX * 2)) / 2;
  const by = Math.max(1, (inset - bh) / 2);
  ctx.fillStyle = isDarkBg ? 'rgba(24, 24, 28, 0.86)' : 'rgba(255, 255, 255, 0.90)';
  roundRect(ctx, bx, by, tw + padX * 2, bh, bh * 0.35);
  ctx.fill();
  ctx.fillStyle = isDarkBg ? '#fbbf24' : '#c9342b';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(label, w / 2, by + bh / 2);

  ctx.restore();
}

function sampleRegionLuminance(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): number {
  try {
    const sx = Math.max(0, Math.floor(x));
    const sy = Math.max(0, Math.floor(y));
    const sw = Math.max(1, Math.min(ctx.canvas.width - sx, Math.floor(w)));
    const sh = Math.max(1, Math.min(ctx.canvas.height - sy, Math.floor(h)));
    const data = ctx.getImageData(sx, sy, sw, sh).data;
    const step = Math.max(1, Math.floor(data.length / 4 / 320)) * 4;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += step) {
      sum += 0.2126 * (data[i] / 255) + 0.7152 * (data[i + 1] / 255) + 0.0722 * (data[i + 2] / 255);
      count++;
    }
    return count > 0 ? sum / count : 0.2;
  } catch {
    return 0.2;
  }
}

function drawOverlayCaptionBar(
  ctx: CanvasRenderingContext2D,
  caption: ResolvedCaption,
  customLogoImg: HTMLImageElement | null,
  settings: FrameSettings,
  fontFamily: string,
  photoRect: { x: number; y: number; w: number; h: number },
  shortSide: number
): void {
  const { x, y, w, h } = photoRect;
  const barScale = Math.max(0.7, Math.min(1.5, settings.barHeightScale));
  const bandH = Math.max(22, Math.min(h * 0.14, shortSide * 0.072 * barScale));
  const bandY = y + h - bandH;

  const hasContent =
    caption.brand !== 'none' ||
    Boolean(caption.model || caption.lens || caption.paramsInline || caption.date || caption.title);
  if (!hasContent) return;

  const sampleLum = sampleRegionLuminance(ctx, x, bandY, w, bandH);
  const style = settings.overlayStyle || 'gradient';

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  let ink: ReturnType<typeof resolveInkPalette>;

  if (style === 'gradient') {
    const gradH = bandH * 2.1;
    const grad = ctx.createLinearGradient(0, y + h - gradH, 0, y + h);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.26)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.62)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y + h - gradH, w, gradH);
    ink = {
      isDarkBg: true,
      primary: 'rgba(255, 255, 255, 0.95)',
      secondary: 'rgba(240, 242, 246, 0.80)',
      muted: 'rgba(225, 228, 234, 0.68)',
      divider: 'rgba(255, 255, 255, 0.34)',
      hairline: 'rgba(255, 255, 255, 0.2)',
    };
  } else if (style === 'frosted') {
    const useDarkBar = sampleLum < 0.56;
    ctx.fillStyle = useDarkBar ? 'rgba(14, 15, 19, 0.58)' : 'rgba(252, 251, 248, 0.74)';
    ctx.fillRect(x, bandY, w, bandH);
    ctx.strokeStyle = useDarkBar ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.08)';
    ctx.lineWidth = Math.max(1, shortSide * 0.001);
    ctx.beginPath();
    ctx.moveTo(x, bandY);
    ctx.lineTo(x + w, bandY);
    ctx.stroke();
    ink = useDarkBar
      ? {
          isDarkBg: true,
          primary: 'rgba(255, 255, 255, 0.96)',
          secondary: 'rgba(235, 238, 244, 0.80)',
          muted: 'rgba(210, 214, 222, 0.68)',
          divider: 'rgba(255, 255, 255, 0.32)',
          hairline: 'rgba(255, 255, 255, 0.2)',
        }
      : {
          isDarkBg: false,
          primary: 'rgba(20, 22, 27, 0.94)',
          secondary: 'rgba(46, 50, 58, 0.78)',
          muted: 'rgba(78, 82, 92, 0.68)',
          divider: 'rgba(20, 22, 27, 0.24)',
          hairline: 'rgba(20, 22, 27, 0.14)',
        };
  } else {
    // 'transparent': pure text with automatic contrast ink + subtle legibility shadow
    const useLightText = sampleLum < 0.55;
    ink = useLightText
      ? {
          isDarkBg: true,
          primary: 'rgba(255, 255, 255, 0.95)',
          secondary: 'rgba(242, 244, 248, 0.82)',
          muted: 'rgba(225, 228, 234, 0.72)',
          divider: 'rgba(255, 255, 255, 0.38)',
          hairline: 'rgba(255, 255, 255, 0.2)',
        }
      : {
          isDarkBg: false,
          primary: 'rgba(20, 22, 27, 0.92)',
          secondary: 'rgba(40, 44, 52, 0.76)',
          muted: 'rgba(65, 70, 78, 0.66)',
          divider: 'rgba(20, 22, 27, 0.28)',
          hairline: 'rgba(20, 22, 27, 0.14)',
        };
    ctx.shadowColor = useLightText ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.55)';
    ctx.shadowBlur = Math.max(2, shortSide * 0.005);
  }

  const insetX = Math.max(12, w * 0.028);
  const innerRect = {
    x: x + insetX,
    y: bandY,
    w: Math.max(40, w - insetX * 2),
    h: bandH,
  };
  drawClassicBar(ctx, caption, customLogoImg, settings, ink, fontFamily, innerRect, shortSide, true);
  ctx.restore();
}

function drawVerticalSideBar(
  ctx: CanvasRenderingContext2D,
  caption: ResolvedCaption,
  customLogoImg: HTMLImageElement | null,
  settings: FrameSettings,
  ink: ReturnType<typeof resolveInkPalette>,
  fontFamily: string,
  barRect: { x: number; y: number; w: number; h: number },
  shortSide: number
): void {
  // Right vertical film-strip: rotate 90° CW so text reads top-to-bottom naturally
  const gapFromPhoto = Math.max(4, barRect.w * 0.10);
  const stripX = barRect.x + gapFromPhoto;
  const stripW = Math.max(12, barRect.w - gapFromPhoto);
  const stripCx = stripX + stripW / 2;
  const stripCy = barRect.y + barRect.h / 2;

  ctx.save();
  ctx.translate(stripCx, stripCy);
  ctx.rotate(Math.PI / 2);

  // Inside rotated frame: virtual width is barRect.h, virtual height is stripW
  const compact = stripW < shortSide * 0.095;
  const virtualRect = {
    x: -barRect.h / 2,
    y: -stripW / 2,
    w: barRect.h,
    h: stripW,
  };
  drawClassicBar(ctx, caption, customLogoImg, settings, ink, fontFamily, virtualRect, shortSide, compact);
  ctx.restore();
}

function drawClassicBar(
  ctx: CanvasRenderingContext2D,
  caption: ResolvedCaption,
  customLogoImg: HTMLImageElement | null,
  settings: FrameSettings,
  ink: ReturnType<typeof resolveInkPalette>,
  _fontFamily: string,
  barRect: { x: number; y: number; w: number; h: number },
  shortSide: number,
  forceSingleLine = false,
  bottomSafePx = 0
): void {
  const { x, y, w, h } = barRect;
  const tp = getTypoProfile(settings.fontStyle);
  const tScale = Math.max(0.7, Math.min(1.4, settings.textScale));
  const lScale = Math.max(0.7, Math.min(1.4, settings.logoScale));
  const compact = forceSingleLine || h < shortSide * 0.072;

  const primaryFsBase =
    (compact ? Math.min(h * 0.35, shortSide * 0.0215) : Math.min(h * 0.245, shortSide * 0.0245)) *
    tScale *
    tp.sizeBoost;
  const secondaryFsBase = Math.min(h * 0.19, shortSide * 0.0175) * tScale;
  const paramsFsBase =
    (compact ? Math.min(h * 0.34, shortSide * 0.0205) : Math.min(h * 0.225, shortSide * 0.0225)) *
    tScale *
    (settings.fontStyle === 'condensed' ? 1.14 : settings.fontStyle === 'mono' ? 0.90 : 0.96);
  const logoHBase = (compact ? Math.min(h * 0.35, shortSide * 0.0215) : Math.min(h * 0.265, shortSide * 0.0255)) * lScale;
  // Optical vertical center inside the full visible white band [photoBottom, paperBottom],
  // clamped cleanly so text never enters the physical guillotine safe zone.
  const minSafeHalf = compact ? primaryFsBase * 0.65 : Math.max(primaryFsBase, paramsFsBase) * 1.12;
  const centerY = Math.min(y + h - bottomSafePx - minSafeHalf, y + h * 0.50);

  const leftSingleText = [caption.model, caption.lens].filter(Boolean).join('  ·  ');
  const rightSingleText = [caption.paramsInline, caption.date].filter(Boolean).join('   ');

  const hasLogo =
    (caption.brand !== 'none' && caption.brand !== 'custom') ||
    (caption.brand === 'custom' && (Boolean(customLogoImg) || Boolean(caption.customBrandLabel)));
  const hasLeftText = compact ? Boolean(leftSingleText) : Boolean(caption.model || caption.lens);
  const hasRight = compact ? Boolean(rightSingleText) : Boolean(caption.paramsInline || caption.date);

  const measureSide = (scaleFactor: number) => {
    const pFs = primaryFsBase * scaleFactor;
    const prFs = paramsFsBase * scaleFactor;
    const sFs = secondaryFsBase * scaleFactor;
    const lH = logoHBase * scaleFactor;
    const gap = Math.max(6, prFs * 0.95);

    let logoW = 0;
    if (caption.brand === 'custom' && customLogoImg) {
      logoW = (customLogoImg.naturalWidth / Math.max(1, customLogoImg.naturalHeight)) * lH * 1.15;
    } else if (caption.brand === 'custom' && caption.customBrandLabel) {
      ctx.font = `700 ${Math.round(pFs)}px ${tp.primaryFont}`;
      logoW = measureTrackedText(ctx, caption.customBrandLabel, pFs * 0.06);
    } else if (caption.brand !== 'none' && caption.brand !== 'custom') {
      logoW = measureBrandMarkWidth(ctx, caption.brand, lH, settings.showAccent);
    }

    let leftTextW = 0;
    let rightTotalW = 0;
    if (compact) {
      ctx.font = `${tp.modelWeight} ${Math.round(pFs)}px ${tp.primaryFont}`;
      const mW = caption.model ? measureTrackedText(ctx, caption.model, pFs * tp.modelTrack) : 0;
      ctx.font = `400 ${Math.round(sFs)}px ${tp.secondaryFont}`;
      const lW = caption.lens
        ? measureTrackedText(ctx, caption.model ? `  ·  ${caption.lens}` : caption.lens, sFs * tp.lensTrack)
        : 0;
      leftTextW = mW + lW;

      ctx.font = `${tp.paramsWeight} ${Math.round(prFs)}px ${tp.metaFont}`;
      const parW = caption.paramsInline ? measureTrackedText(ctx, caption.paramsInline, prFs * tp.paramsTrack) : 0;
      ctx.font = `400 ${Math.round(sFs * 0.95)}px ${tp.secondaryFont}`;
      const dW = caption.date
        ? measureTrackedText(ctx, caption.paramsInline ? `   ${caption.date}` : caption.date, sFs * tp.dateTrack)
        : 0;
      rightTotalW = parW + dW;
    } else {
      ctx.font = `${tp.modelWeight} ${Math.round(pFs)}px ${tp.primaryFont}`;
      const modelW = caption.model ? measureTrackedText(ctx, caption.model, pFs * tp.modelTrack) : 0;
      ctx.font = `${tp.paramsWeight} ${Math.round(prFs)}px ${tp.metaFont}`;
      const paramsW = caption.paramsInline ? measureTrackedText(ctx, caption.paramsInline, prFs * tp.paramsTrack) : 0;
      ctx.font = `400 ${Math.round(sFs)}px ${tp.secondaryFont}`;
      const lensW = caption.lens ? measureTrackedText(ctx, caption.lens, sFs * tp.lensTrack) : 0;
      const dateW = caption.date ? measureTrackedText(ctx, caption.date, sFs * tp.dateTrack) : 0;
      leftTextW = Math.max(modelW, lensW);
      rightTotalW = Math.max(paramsW, dateW);
    }

    const dividerBlock =
      hasLogo && hasLeftText && settings.showDivider ? gap * 2.1 : hasLogo && hasLeftText ? gap : 0;
    const leftTotalW = logoW + dividerBlock + leftTextW;
    return { pFs, prFs, sFs, lH, gap, logoW, dividerBlock, leftTotalW, rightTotalW };
  };

  let m = measureSide(1);
  const minBetween = hasRight && (hasLogo || hasLeftText) ? w * 0.045 : 0;
  const needed = m.leftTotalW + m.rightTotalW + minBetween;
  if (needed > w && needed > 0) {
    const shrink = Math.max(0.50, w / needed);
    m = measureSide(shrink);
  }

  ctx.save();
  ctx.textBaseline = 'middle';

  let cursorX = x;

  // Draw Left: Logo
  if (hasLogo) {
    if (caption.brand === 'custom' && customLogoImg) {
      const imgH = m.lH * 1.15;
      const imgW = (customLogoImg.naturalWidth / Math.max(1, customLogoImg.naturalHeight)) * imgH;
      ctx.drawImage(customLogoImg, cursorX, centerY - imgH / 2, imgW, imgH);
      cursorX += imgW;
    } else if (caption.brand === 'custom' && caption.customBrandLabel) {
      ctx.font = `700 ${Math.round(m.pFs)}px ${tp.primaryFont}`;
      ctx.fillStyle = ink.primary;
      cursorX += fillTrackedText(ctx, caption.customBrandLabel, cursorX, centerY, m.pFs * 0.06, 'left');
    } else if (caption.brand !== 'none' && caption.brand !== 'custom') {
      const drawn = drawBrandMark(ctx, {
        brand: caption.brand,
        primaryColor: ink.primary,
        accentColor: settings.accentColor,
        showAccent: settings.showAccent,
        height: m.lH,
        x: cursorX,
        centerY,
        align: 'left',
      });
      cursorX += drawn;
    }

    if (hasLeftText) {
      if (settings.showDivider) {
        const divX = cursorX + m.gap * 1.05;
        const divH = compact ? m.prFs * 0.92 : Math.max(m.prFs * 1.75, m.lH * 1.35);
        ctx.strokeStyle = ink.divider;
        ctx.lineWidth = Math.max(1, shortSide * 0.0012);
        ctx.beginPath();
        ctx.moveTo(divX, centerY - divH / 2);
        ctx.lineTo(divX, centerY + divH / 2);
        ctx.stroke();
        cursorX += m.gap * 2.1;
      } else {
        cursorX += m.gap;
      }
    }
  }

  // Draw Left: Model & Lens
  if (hasLeftText) {
    if (compact) {
      if (caption.model) {
        ctx.font = `${tp.modelWeight} ${Math.round(m.pFs)}px ${tp.primaryFont}`;
        ctx.fillStyle = ink.primary;
        cursorX += fillTrackedText(ctx, caption.model, cursorX, centerY, m.pFs * tp.modelTrack, 'left');
        if (caption.lens) {
          ctx.font = `400 ${Math.round(m.sFs)}px ${tp.secondaryFont}`;
          ctx.fillStyle = ink.secondary;
          fillTrackedText(ctx, `  ·  ${caption.lens}`, cursorX, centerY + m.sFs * 0.02, m.sFs * tp.lensTrack, 'left');
        }
      } else if (caption.lens) {
        ctx.font = `400 ${Math.round(m.sFs)}px ${tp.secondaryFont}`;
        ctx.fillStyle = ink.secondary;
        fillTrackedText(ctx, caption.lens, cursorX, centerY, m.sFs * tp.lensTrack, 'left');
      }
    } else {
      const hasTwoLines = Boolean(caption.model && caption.lens);
      const lineGap = Math.max(m.prFs * 0.56, m.sFs * 0.78);
      if (caption.model) {
        ctx.font = `${tp.modelWeight} ${Math.round(m.pFs)}px ${tp.primaryFont}`;
        ctx.fillStyle = ink.primary;
        fillTrackedText(ctx, caption.model, cursorX, hasTwoLines ? centerY - lineGap : centerY, m.pFs * tp.modelTrack, 'left');
      }
      if (caption.lens) {
        ctx.font = `400 ${Math.round(m.sFs)}px ${tp.secondaryFont}`;
        ctx.fillStyle = ink.secondary;
        fillTrackedText(ctx, caption.lens, cursorX, hasTwoLines ? centerY + lineGap : centerY, m.sFs * tp.lensTrack, 'left');
      }
    }
  }

  // Draw Right: EXIF Params & Date
  if (hasRight) {
    const rightX = x + w;
    if (compact) {
      if (caption.date && caption.paramsInline) {
        ctx.font = `400 ${Math.round(m.sFs * 0.95)}px ${tp.secondaryFont}`;
        ctx.fillStyle = ink.muted;
        const dateW = fillTrackedText(ctx, `   ${caption.date}`, rightX, centerY + m.sFs * 0.02, sOrTrack(m.sFs, tp.dateTrack), 'right');
        ctx.font = `${tp.paramsWeight} ${Math.round(m.prFs)}px ${tp.metaFont}`;
        ctx.fillStyle = ink.primary;
        fillTrackedText(ctx, caption.paramsInline, rightX - dateW, centerY, m.prFs * tp.paramsTrack, 'right');
      } else if (caption.paramsInline) {
        ctx.font = `${tp.paramsWeight} ${Math.round(m.prFs)}px ${tp.metaFont}`;
        ctx.fillStyle = ink.primary;
        fillTrackedText(ctx, caption.paramsInline, rightX, centerY, m.prFs * tp.paramsTrack, 'right');
      } else {
        ctx.font = `400 ${Math.round(m.sFs * 0.95)}px ${tp.secondaryFont}`;
        ctx.fillStyle = ink.muted;
        fillTrackedText(ctx, caption.date, rightX, centerY, m.sFs * tp.dateTrack, 'right');
      }
    } else {
      const hasTwoLines = Boolean(caption.paramsInline && caption.date);
      const lineGap = Math.max(m.prFs * 0.56, m.sFs * 0.78);
      if (caption.paramsInline) {
        ctx.font = `${tp.paramsWeight} ${Math.round(m.prFs)}px ${tp.metaFont}`;
        ctx.fillStyle = ink.primary;
        fillTrackedText(ctx, caption.paramsInline, rightX, hasTwoLines ? centerY - lineGap : centerY, m.prFs * tp.paramsTrack, 'right');
      }
      if (caption.date) {
        ctx.font = `400 ${Math.round(m.sFs)}px ${tp.secondaryFont}`;
        ctx.fillStyle = ink.muted;
        fillTrackedText(ctx, caption.date, rightX, hasTwoLines ? centerY + lineGap : centerY, m.sFs * tp.dateTrack, 'right');
      }
    }
  }

  ctx.restore();
}

function sOrTrack(fs: number, ratio: number): number {
  return fs * ratio;
}

function measureInkBox(
  ctx: CanvasRenderingContext2D,
  text: string
): { ascent: number; descent: number; height: number } {
  const prev = ctx.textBaseline;
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(text || 'Hg');
  ctx.textBaseline = prev;
  if (
    typeof m.actualBoundingBoxAscent === 'number' &&
    typeof m.actualBoundingBoxDescent === 'number' &&
    m.actualBoundingBoxAscent + m.actualBoundingBoxDescent > 0
  ) {
    const ascent = m.actualBoundingBoxAscent;
    const descent = m.actualBoundingBoxDescent;
    return { ascent, descent, height: ascent + descent };
  }
  const match = ctx.font.match(/(\d+(?:\.\d+)?)px/);
  const fs = match ? parseFloat(match[1]) : 16;
  return { ascent: fs * 0.72, descent: fs * 0.16, height: fs * 0.88 };
}

/** Draw text whose actual visual ink midpoint lands strictly on `centerY`. */
function drawInkCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  centerY: number,
  trackingPx: number,
  align: 'left' | 'center' | 'right' = 'left'
): number {
  const box = measureInkBox(ctx, text);
  const prevBaseline = ctx.textBaseline;
  ctx.textBaseline = 'alphabetic';
  const baselineY = centerY + (box.ascent - box.descent) / 2;
  const w = fillTrackedText(ctx, text, x, baselineY, trackingPx, align);
  ctx.textBaseline = prevBaseline;
  return w;
}

function drawGalleryBar(
  ctx: CanvasRenderingContext2D,
  caption: ResolvedCaption,
  customLogoImg: HTMLImageElement | null,
  settings: FrameSettings,
  ink: ReturnType<typeof resolveInkPalette>,
  fontFamily: string,
  barRect: { x: number; y: number; w: number; h: number },
  shortSide: number,
  bottomSafePx = 0,
  hideTitle = false
): TitleOverlayInfo | null {
  const { x, y, w, h } = barRect;
  const cx = x + w / 2;
  const tScale = Math.max(0.7, Math.min(1.4, settings.textScale));
  const lScale = Math.max(0.7, Math.min(1.4, settings.logoScale));

  const mainFsBase = Math.min(h * 0.24, shortSide * 0.0235) * tScale;
  const metaFsBase = mainFsBase * 0.78;
  const logoHBase = Math.min(h * 0.22, shortSide * 0.022) * lScale;

  const metaParts: string[] = [...caption.paramsList];
  if (caption.date) metaParts.push(caption.date);
  const metaLine = metaParts.join(' · ');

  const topTitle = [caption.title, caption.model, caption.lens].filter(Boolean);
  const hasLogo =
    (caption.brand !== 'none' && caption.brand !== 'custom') ||
    (caption.brand === 'custom' && (Boolean(customLogoImg) || Boolean(caption.customBrandLabel)));
  const topText = caption.title
    ? caption.model
      ? `${caption.title}  —  ${caption.model}`
      : caption.title
    : caption.model || caption.lens;
  const showTopRow = hasLogo || topTitle.length > 0;

  ctx.save();
  let scale = 1;
  ctx.font = `400 ${Math.round(metaFsBase)}px ${fontFamily}`;
  const metaW = metaLine ? measureTrackedText(ctx, metaLine, metaFsBase * 0.02) : 0;
  ctx.font = `600 ${Math.round(mainFsBase)}px ${fontFamily}`;
  const topTextW = topText ? ctx.measureText(topText).width : 0;
  const maxW = Math.max(metaW, topTextW + (hasLogo ? logoHBase * 4.5 : 0));
  if (maxW > w * 0.96 && maxW > 0) {
    scale = Math.max(0.55, (w * 0.96) / maxW);
  }

  const mFs = mainFsBase * scale;
  const sFs = metaFsBase * scale;
  const lH = logoHBase * scale;

  // Measure true visual heights so the whole 1- or 2-row block sits dead-center vertically
  ctx.font = `600 ${Math.round(mFs)}px ${fontFamily}`;
  const topTextH = topText ? measureInkBox(ctx, topText).height : 0;
  const topRowH = showTopRow ? Math.max(topTextH, hasLogo ? lH : 0) : 0;
  ctx.font = `400 ${Math.round(sFs)}px ${fontFamily}`;
  const botRowH = metaLine ? measureInkBox(ctx, metaLine).height : 0;
  const rowGap = showTopRow && metaLine ? Math.max(5, mFs * 0.62) : 0;
  const totalBlockH = topRowH + rowGap + botRowH;

  const idealTop = y + (h - totalBlockH) / 2;
  const maxTop = y + h - bottomSafePx - totalBlockH;
  const blockTop = Math.max(y + 2, Math.min(idealTop, maxTop));
  const topY = blockTop + topRowH / 2;
  const botY = blockTop + topRowH + rowGap + botRowH / 2;

  if (showTopRow && !(hideTitle && !hasLogo)) {
    if (hasLogo && topText) {
      ctx.font = `600 ${Math.round(mFs)}px ${fontFamily}`;
      const tw = ctx.measureText(topText).width;
      const lw =
        caption.brand === 'custom' && customLogoImg
          ? (customLogoImg.naturalWidth / Math.max(1, customLogoImg.naturalHeight)) * lH
          : caption.brand === 'custom' && caption.customBrandLabel
            ? ctx.measureText(caption.customBrandLabel).width
            : caption.brand !== 'none' && caption.brand !== 'custom'
              ? measureBrandMarkWidth(ctx, caption.brand, lH, settings.showAccent)
              : 0;
      const gap = mFs * 0.85;
      const startX = cx - (lw + gap + tw) / 2;

      if (!hideTitle) {
        if (caption.brand === 'custom' && customLogoImg) {
          ctx.drawImage(customLogoImg, startX, topY - lH / 2, lw, lH);
        } else if (caption.brand === 'custom' && caption.customBrandLabel) {
          ctx.fillStyle = ink.primary;
          drawInkCenteredText(ctx, caption.customBrandLabel, startX, topY, 0, 'left');
        } else if (caption.brand !== 'none' && caption.brand !== 'custom') {
          drawBrandMark(ctx, {
            brand: caption.brand,
            primaryColor: ink.primary,
            accentColor: settings.accentColor,
            showAccent: settings.showAccent,
            height: lH,
            x: startX,
            centerY: topY,
            align: 'left',
          });
        }

        // Subtle vertical separator dot
        ctx.fillStyle = ink.muted;
        ctx.beginPath();
        ctx.arc(startX + lw + gap / 2, topY, Math.max(1.2, mFs * 0.08), 0, Math.PI * 2);
        ctx.fill();

        ctx.font = `600 ${Math.round(mFs)}px ${fontFamily}`;
        ctx.fillStyle = ink.primary;
        drawInkCenteredText(ctx, topText, startX + lw + gap, topY, 0, 'left');
      }
    } else if (hasLogo) {
      if (caption.brand === 'custom' && customLogoImg) {
        const lw = (customLogoImg.naturalWidth / Math.max(1, customLogoImg.naturalHeight)) * lH;
        ctx.drawImage(customLogoImg, cx - lw / 2, topY - lH / 2, lw, lH);
      } else if (caption.brand === 'custom' && caption.customBrandLabel) {
        ctx.font = `700 ${Math.round(mFs)}px ${fontFamily}`;
        ctx.fillStyle = ink.primary;
        drawInkCenteredText(ctx, caption.customBrandLabel, cx, topY, 0, 'center');
      } else if (caption.brand !== 'none' && caption.brand !== 'custom') {
        drawBrandMark(ctx, {
          brand: caption.brand,
          primaryColor: ink.primary,
          accentColor: settings.accentColor,
          showAccent: settings.showAccent,
          height: lH,
          x: cx,
          centerY: topY,
          align: 'center',
        });
      }
    } else if (topText) {
      ctx.font = `600 ${Math.round(mFs)}px ${fontFamily}`;
      ctx.fillStyle = ink.primary;
      drawInkCenteredText(ctx, topText, cx, topY, 0, 'center');
    }
  }

  if (metaLine) {
    ctx.font = `400 ${Math.round(sFs)}px ${fontFamily}`;
    ctx.fillStyle = ink.secondary;
    drawInkCenteredText(ctx, metaLine, cx, botY, sFs * 0.02, 'center');
  }

  ctx.restore();
  if (!settings.showTitle) return null;
  const hitW = Math.min(w * 0.86, Math.max(mFs * 10, topTextW + (hasLogo ? lH * 5 : mFs * 4)));
  const hitH = Math.max(mFs * 1.9, topRowH * 1.6);
  return {
    x: cx - hitW / 2,
    y: topY - hitH / 2,
    w: hitW,
    h: hitH,
    fontSize: mFs,
    fontFamily,
    color: ink.primary,
    isDarkBg: ink.isDarkBg,
    letterSpacingEm: 0.04,
  };
}

function drawPolaroidBar(
  ctx: CanvasRenderingContext2D,
  caption: ResolvedCaption,
  customLogoImg: HTMLImageElement | null,
  settings: FrameSettings,
  ink: ReturnType<typeof resolveInkPalette>,
  fontFamily: string,
  barRect: { x: number; y: number; w: number; h: number },
  shortSide: number,
  bottomSafePx = 0,
  hideTitle = false
): TitleOverlayInfo | null {
  const { x, y, w, h } = barRect;
  const cx = x + w / 2;
  const tScale = Math.max(0.7, Math.min(1.4, settings.textScale));
  const lScale = Math.max(0.7, Math.min(1.4, settings.logoScale));

  const titleFsBase = Math.min(h * 0.22, shortSide * 0.030) * tScale;
  const subFsBase = Math.min(h * 0.135, shortSide * 0.0185) * tScale;
  const logoH = Math.min(h * 0.13, shortSide * 0.0185) * lScale;

  // Prefer user title; fallback to camera model when title enabled and empty
  const displayTitle = caption.title || (settings.showModel ? caption.model : '');
  const subParts: string[] = [];
  if (caption.title && caption.model) subParts.push(caption.model);
  if (caption.paramsInline) subParts.push(caption.paramsInline);
  if (caption.date) subParts.push(caption.date);
  const subText = subParts.join(' · ');

  const hasCjkTitle = /[\u4e00-\u9fff]/.test(displayTitle);
  const titleTrackRatio = hasCjkTitle ? (displayTitle.length <= 8 ? 0.18 : 0.08) : 0.05;

  ctx.save();
  let scale = 1;
  ctx.font = `500 ${Math.round(titleFsBase)}px ${fontFamily}`;
  const tw = displayTitle
    ? measureTrackedText(ctx, displayTitle, titleFsBase * titleTrackRatio)
    : 0;
  ctx.font = `400 ${Math.round(subFsBase)}px ${fontFamily}`;
  const sw = subText ? measureTrackedText(ctx, subText, subFsBase * 0.02) : 0;
  const maxW = Math.max(tw, sw);
  if (maxW > w * 0.94 && maxW > 0) {
    scale = Math.max(0.55, (w * 0.94) / maxW);
  }

  const tFs = titleFsBase * scale;
  const sFs = subFsBase * scale;
  const hasTitle = Boolean(displayTitle);
  const hasSub = Boolean(subText);
  const hasLogo =
    (caption.brand !== 'none' && caption.brand !== 'custom') ||
    (caption.brand === 'custom' && (Boolean(customLogoImg) || Boolean(caption.customBrandLabel)));
  const willShowLogo = hasLogo && h > shortSide * 0.14;

  // Compute exact ink heights for ALL visible rows so the stack ALWAYS centers dead-on inside [y, y+h]
  ctx.font = `500 ${Math.round(tFs)}px ${fontFamily}`;
  const titleH = hasTitle ? measureInkBox(ctx, displayTitle).height : 0;
  ctx.font = `400 ${Math.round(sFs)}px ${fontFamily}`;
  const subH = hasSub ? measureInkBox(ctx, subText).height : 0;
  const drawnLogoH = willShowLogo ? logoH * 0.85 : 0;

  const gapTitleSub = hasTitle && hasSub ? Math.max(6, tFs * 0.62) : 0;
  const gapBeforeLogo = (hasTitle || hasSub) && willShowLogo ? Math.max(9, tFs * 0.72) : 0;
  const totalBlockH = titleH + gapTitleSub + subH + gapBeforeLogo + drawnLogoH;

  const idealTop = y + (h - totalBlockH) / 2;
  const maxTop = y + h - bottomSafePx - totalBlockH;
  const blockTop = Math.max(y + 2, Math.min(idealTop, maxTop));

  let cursorY = blockTop;

  const titleCenterY = cursorY + (hasTitle ? titleH / 2 : tFs / 2);
  if (hasTitle) {
    if (!hideTitle) {
      ctx.font = `500 ${Math.round(tFs)}px ${fontFamily}`;
      ctx.fillStyle = ink.primary;
      drawInkCenteredText(ctx, displayTitle, cx, titleCenterY, tFs * titleTrackRatio, 'center');
    }
    cursorY += titleH + gapTitleSub;
  }

  if (hasSub) {
    ctx.font = `400 ${Math.round(sFs)}px ${fontFamily}`;
    ctx.fillStyle = ink.muted;
    drawInkCenteredText(ctx, subText, cx, cursorY + subH / 2, sFs * 0.02, 'center');
    cursorY += subH + gapBeforeLogo;
  }

  if (willShowLogo) {
    const logoCenterY = cursorY + drawnLogoH / 2;
    if (caption.brand === 'custom' && customLogoImg) {
      const lw = (customLogoImg.naturalWidth / Math.max(1, customLogoImg.naturalHeight)) * drawnLogoH;
      ctx.globalAlpha = 0.72;
      ctx.drawImage(customLogoImg, cx - lw / 2, logoCenterY - drawnLogoH / 2, lw, drawnLogoH);
    } else if (caption.brand === 'custom' && caption.customBrandLabel) {
      ctx.globalAlpha = 0.65;
      ctx.font = `600 ${Math.round(drawnLogoH * 0.92)}px ${fontFamily}`;
      ctx.fillStyle = ink.muted;
      drawInkCenteredText(ctx, caption.customBrandLabel, cx, logoCenterY, 0.4, 'center');
    } else if (caption.brand !== 'none' && caption.brand !== 'custom') {
      ctx.globalAlpha = 0.72;
      drawBrandMark(ctx, {
        brand: caption.brand,
        primaryColor: ink.primary,
        accentColor: settings.accentColor,
        showAccent: settings.showAccent,
        height: drawnLogoH,
        x: cx,
        centerY: logoCenterY,
        align: 'center',
      });
    }
  }

  ctx.restore();
  if (!settings.showTitle) return null;
  const measuredHitW = Math.min(w * 0.90, Math.max(tFs * 8, tw * scale + tFs * 3.5));
  const hitH = Math.max(tFs * 1.9, (titleH || tFs) * 1.65);
  return {
    x: cx - measuredHitW / 2,
    y: titleCenterY - hitH / 2,
    w: measuredHitW,
    h: hitH,
    fontSize: tFs,
    fontFamily,
    color: ink.primary,
    isDarkBg: ink.isDarkBg,
    letterSpacingEm: titleTrackRatio,
  };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
