import { getPaperDimensionsMm, mmToPx } from '../constants/papers';
import type {
  ComputedFrameLayout,
  CropState,
  ExportOptions,
  FrameSettings,
  LayoutRect,
  MaximizePlacement,
} from '../types';

const MAX_SAFE_CANVAS_SIDE = 7200;

/**
 * Computes exact pixel geometry for both live preview and 300/600 DPI / original-res exports.
 * Key principle:
 * - Zero-crop ('contain') by default: keeps 100% of the photo intact while gracefully
 *   using any natural aspect-ratio slack (e.g. 3:2 photo on 4/5-inch paper) for the EXIF bar.
 * - Safe margin protection: when printing on 4/5/6-inch paper, enforces optional 2–3mm
 *   inner clearance so photo-lab guillotine cropping never clips EXIF captions or thin borders.
 */
export function computeFrameLayout(
  photoW: number,
  photoH: number,
  settings: FrameSettings,
  crop: CropState,
  mode: { kind: 'preview'; maxSide?: number } | { kind: 'export'; options: ExportOptions }
): ComputedFrameLayout {
  const safePhotoW = Math.max(1, photoW);
  const safePhotoH = Math.max(1, photoH);
  const photoRatio = safePhotoW / safePhotoH;

  const { wMm, hMm, hasPaperSpec, isLandscape } = getPaperDimensionsMm(
    settings,
    safePhotoW,
    safePhotoH
  );
  const paperRatio = wMm / hMm;

  // 1. Determine target canvas pixel size and effective DPI
  let canvasW: number;
  let canvasH: number;
  let effectiveDpi: number;

  if (mode.kind === 'export' && mode.options.mode === 'print' && hasPaperSpec) {
    if (mode.options.printDpi === 'original') {
      // Expand canvas around the photo so the original pixels are not needlessly downsampled
      const padFactor = 1 + (Math.max(settings.paddingPercent, 2) * 2) / 100;
      const barFactor =
        settings.template === 'matte' || settings.template === 'maximize'
          ? 0
          : settings.template === 'polaroid'
            ? 0.19
            : 0.12;
      const targetLongFromPhoto = isLandscape
        ? Math.max(safePhotoW * padFactor, safePhotoH * (padFactor + barFactor) * paperRatio)
        : Math.max(safePhotoH * (padFactor + barFactor), safePhotoW * padFactor / paperRatio);
      const clampedLong = Math.min(MAX_SAFE_CANVAS_SIDE, Math.max(1200, Math.round(targetLongFromPhoto)));
      if (isLandscape) {
        canvasW = clampedLong;
        canvasH = Math.round(clampedLong / paperRatio);
      } else {
        canvasH = clampedLong;
        canvasW = Math.round(clampedLong * paperRatio);
      }
      effectiveDpi = Math.round(canvasW / (wMm / 25.4));
    } else {
      effectiveDpi = mode.options.printDpi;
      canvasW = mmToPx(wMm, effectiveDpi);
      canvasH = mmToPx(hMm, effectiveDpi);
    }
  } else {
    // Free aspect ratio (digital share) or preview mode
    const shortRatioHint = hasPaperSpec ? wMm / hMm : photoRatio;
    let baseW = safePhotoW;
    let baseH = safePhotoH;

    if (!hasPaperSpec) {
      // Compute organic canvas aspect ratio around original photo
      const padFrac = Math.max(0, settings.paddingPercent) / 100;
      const barFrac =
        settings.template === 'matte' || settings.template === 'maximize'
          ? 0
          : (settings.template === 'polaroid' ? 0.16 : 0.105) * settings.barHeightScale;
      const shortOrig = Math.min(safePhotoW, safePhotoH);
      const padPx = shortOrig * padFrac;
      const barPx = shortOrig * barFrac;
      baseW = safePhotoW + padPx * 2;
      baseH = safePhotoH + padPx * 2 + barPx;
    } else {
      // Digital share using fixed paper aspect ratio
      const longBase = Math.max(safePhotoW, safePhotoH);
      if (isLandscape) {
        baseW = longBase;
        baseH = longBase / shortRatioHint;
      } else {
        baseH = longBase;
        baseW = longBase * shortRatioHint;
      }
    }

    const baseLong = Math.max(baseW, baseH);
    let targetLong = baseLong;

    if (mode.kind === 'preview') {
      targetLong = Math.min(mode.maxSide ?? 1600, Math.max(800, baseLong));
    } else {
      const cap = mode.options.digitalLongEdge;
      targetLong = cap === 'original' ? Math.min(MAX_SAFE_CANVAS_SIDE, baseLong) : cap;
    }

    const scale = targetLong / baseLong;
    canvasW = Math.max(100, Math.round(baseW * scale));
    canvasH = Math.max(100, Math.round(baseH * scale));
    effectiveDpi = Math.round(canvasW / (wMm / 25.4));
  }

  const shortSide = Math.min(canvasW, canvasH);

  // 2. Physical bleed / safe margin calculation
  const rawSafePx = hasPaperSpec ? (settings.safeMarginMm / 25.4) * effectiveDpi : 0;
  const safeInsetPx = Math.min(shortSide * 0.16, Math.max(0, rawSafePx));
  const enforcedSafe = hasPaperSpec && settings.enforceSafeMargin ? safeInsetPx : 0;

  // Base outer padding around composition
  const basePad = shortSide * (Math.max(0, Math.min(18, settings.paddingPercent)) / 100);
  const edgePad = Math.max(basePad, enforcedSafe);

  const availW = Math.max(40, canvasW - edgePad * 2);
  const availH = Math.max(40, canvasH - edgePad * 2);

  // 3. Reserve total visible bottom band height (from photo bottom to paper bottom edge)
  // Absorbs bottom outer padding instead of stacking on top of it, preventing bloated bottom slabs
  // and keeping caption text dead-center in the visible white margin.
  const baseBarRatio =
    settings.template === 'matte'
      ? 0
      : settings.template === 'classic'
        ? 0.095
        : settings.template === 'gallery'
          ? 0.092
          : 0.165;
  const barScale = Math.max(0.5, Math.min(1.8, settings.barHeightScale));
  const rawDesiredBarH = settings.template === 'matte' ? 0 : shortSide * baseBarRatio * barScale;
  const minTextClearance = settings.template === 'matte' ? 0 : shortSide * 0.046;
  const desiredBarH =
    settings.template === 'matte'
      ? 0
      : Math.max(rawDesiredBarH, enforcedSafe + minTextClearance);
  const minBarReadableH =
    settings.template === 'matte'
      ? 0
      : Math.max(enforcedSafe + shortSide * 0.042, shortSide * 0.068);

  // 4. Solve photoRect + barRect
  let photoRect: LayoutRect;
  let barRect: LayoutRect;
  let maximizePlacement: MaximizePlacement | undefined;

  if (settings.template === 'maximize') {
    // Uniform 4-side border maximizing photo coverage on 4/5/6-inch paper:
    // - When aspect ratio mismatch <= 3% (e.g. 3:2 on 6-inch), optionally micro-crop ~1-2%
    //   so all 4 borders are strictly millimeter-equal and caption floats cleanly over bottom edge.
    // - When vertical slack >= 5.2 mm (e.g. 3:2 on 4-inch), photo spans full width and text fills
    //   the natural bottom remainder.
    // - When horizontal slack >= 5.2 mm (e.g. 4:3 on 5/6-inch), photo spans full height and text
    //   fills the right side as a rotated vertical film strip.
    const innerRatio = availW / availH;
    const ratioDiff = Math.abs(photoRatio - innerRatio) / Math.max(photoRatio, innerRatio);
    const minSlackPx = (5.2 / 25.4) * effectiveDpi;

    if (settings.fitMode === 'cover') {
      photoRect = { x: edgePad, y: edgePad, w: availW, h: availH };
      barRect = { x: edgePad, y: edgePad + availH, w: availW, h: 0 };
      maximizePlacement = 'overlay';
    } else if (settings.allowMicroCrop && ratioDiff <= 0.032) {
      // Exact uniform 4-side borders (~1-2% invisible trim) + floating in-photo caption strip
      photoRect = { x: edgePad, y: edgePad, w: availW, h: availH };
      barRect = { x: edgePad, y: edgePad + availH, w: availW, h: 0 };
      maximizePlacement = 'overlay';
    } else {
      const fit = fitContain(availW, availH, photoRatio);
      const slackW = availW - fit.w;
      const slackH = availH - fit.h;

      if (slackH >= minSlackPx && slackH >= slackW) {
        // Natural vertical surplus (e.g. 3:2 landscape on 4-inch paper)
        photoRect = { x: edgePad, y: edgePad, w: fit.w, h: fit.h };
        barRect = { x: edgePad, y: edgePad + fit.h, w: fit.w, h: slackH };
        maximizePlacement = 'bottom';
      } else if (slackW >= minSlackPx && slackW > slackH) {
        // Natural horizontal surplus (e.g. 4:3 M43 on 5/6-inch paper) -> right vertical film strip
        photoRect = { x: edgePad, y: edgePad, w: fit.w, h: fit.h };
        barRect = { x: edgePad + fit.w, y: edgePad, w: slackW, h: fit.h };
        maximizePlacement = 'side';
      } else {
        // Tiny slack (< 5.2 mm): center cleanly inside uniform outer borders and use in-photo strip
        photoRect = {
          x: edgePad + slackW / 2,
          y: edgePad + slackH / 2,
          w: fit.w,
          h: fit.h,
        };
        barRect = { x: photoRect.x, y: photoRect.y + photoRect.h, w: photoRect.w, h: 0 };
        maximizePlacement = 'overlay';
      }
    }
  } else if (settings.template === 'matte') {
    if (settings.fitMode === 'cover') {
      photoRect = { x: edgePad, y: edgePad, w: availW, h: availH };
    } else {
      const fit = fitContain(availW, availH, photoRatio);
      photoRect = {
        x: edgePad + (availW - fit.w) / 2,
        y: edgePad + (availH - fit.h) / 2,
        w: fit.w,
        h: fit.h,
      };
    }
    barRect = { x: edgePad, y: canvasH - edgePad, w: availW, h: 0 };
  } else {
    if (settings.fitMode === 'cover') {
      // Strictly equal top/left/right margins; desiredBarH IS the full visible bottom band
      const photoAreaH = Math.max(40, canvasH - edgePad - desiredBarH);
      photoRect = { x: edgePad, y: edgePad, w: availW, h: photoAreaH };
      barRect = {
        x: edgePad,
        y: edgePad + photoAreaH,
        w: availW,
        h: canvasH - (edgePad + photoAreaH),
      };
    } else {
      // Smart Zero-Crop Containment:
      // First check if natural width-fit already leaves comfortable slack at the bottom!
      const naturalPh = availW / photoRatio;
      const naturalBottomBand = canvasH - edgePad - naturalPh;

      let pw: number;
      let ph: number;
      let px: number;
      let py: number;

      if (
        naturalBottomBand >= minBarReadableH &&
        naturalBottomBand <= desiredBarH * 1.45 &&
        settings.template !== 'polaroid'
      ) {
        // Perfect natural fit! Zero shrinking beyond side padding.
        pw = availW;
        ph = naturalPh;
        px = edgePad;
        py = edgePad;
        barRect = {
          x: px,
          y: py + ph,
          w: pw,
          h: Math.max(0, canvasH - (py + ph)),
        };
      } else {
        // Standard fit inside (availW, canvasH - edgePad - desiredBarH)
        const photoAreaH = Math.max(40, canvasH - edgePad - desiredBarH);
        const fit = fitContain(availW, photoAreaH, photoRatio);
        pw = fit.w;
        ph = fit.h;
        px = edgePad + (availW - pw) / 2;

        if (settings.template === 'polaroid') {
          const extraV = photoAreaH - ph;
          py = edgePad + (extraV > 0 ? extraV * 0.08 : 0);
        } else {
          const extraV = photoAreaH - ph;
          py = edgePad + extraV * 0.25;
        }

        // barRect spans the FULL visible white band [photoBottom, canvasH] so text centers optically
        const barTop = py + ph;
        barRect = {
          x: Math.max(edgePad, px),
          y: barTop,
          w: Math.min(availW, pw),
          h: Math.max(0, canvasH - barTop),
        };
      }

      photoRect = { x: px, y: py, w: pw, h: ph };
    }
  }

  // 5. Compute source crop rectangle inside original image coordinates
  const rectRatio = photoRect.w / Math.max(1, photoRect.h);
  const zoom = Math.max(1, Math.min(4, crop.scale || 1));

  let baseSrcW: number;
  let baseSrcH: number;
  if (photoRatio > rectRatio) {
    // Photo is wider than target box
    baseSrcH = safePhotoH;
    baseSrcW = safePhotoH * rectRatio;
  } else {
    // Photo is taller than target box
    baseSrcW = safePhotoW;
    baseSrcH = safePhotoW / rectRatio;
  }

  const srcW = Math.min(safePhotoW, baseSrcW / zoom);
  const srcH = Math.min(safePhotoH, baseSrcH / zoom);

  const slackX = Math.max(0, safePhotoW - srcW);
  const slackY = Math.max(0, safePhotoH - srcH);
  const clampedOx = Math.max(-1, Math.min(1, crop.offsetX || 0));
  const clampedOy = Math.max(-1, Math.min(1, crop.offsetY || 0));

  const srcX = slackX * (0.5 - clampedOx * 0.5);
  const srcY = slackY * (0.5 - clampedOy * 0.5);

  const usedArea = srcW * srcH;
  const totalArea = safePhotoW * safePhotoH;
  const cropRatioPercent = Math.max(0, Math.round((1 - usedArea / totalArea) * 1000) / 10);

  return {
    canvasW,
    canvasH,
    paperWmm: wMm,
    paperHmm: hMm,
    isLandscape,
    effectiveDpi,
    safeInsetPx,
    photoRect,
    barRect,
    srcRect: { x: srcX, y: srcY, w: srcW, h: srcH },
    photoRatio,
    paperRatio,
    cropRatioPercent,
    hasPaperSpec,
    maximizePlacement,
  };
}

function fitContain(boxW: number, boxH: number, ratio: number): { w: number; h: number } {
  if (boxW / boxH > ratio) {
    return { w: boxH * ratio, h: boxH };
  }
  return { w: boxW, h: boxW / ratio };
}
