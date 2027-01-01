import { mmToPx } from '../constants/papers';
import type { FrameSettings, PhotoItem } from '../types';
import { ensureFontsLoaded, preloadCustomLogo, renderFramedPhoto, resolveEffectiveSettings } from './frameRenderer';
import { computeFrameLayout } from './layoutEngine';

export interface DirectPrintOptions {
  scope: 'current' | 'all';
  paperLayout: 'exact' | 'a4-pack';
  /** In 'exact' mode, rotate photos so the whole batch uses one consistent feed orientation */
  autoRotateToMatch: boolean;
  /** In 'a4-pack' mode, draw subtle corner crop ticks around each photo for easy trimming */
  showCutMarks: boolean;
  /** Gap in mm between photos when packing onto A4 paper */
  sheetGapMm: number;
  copies: number;
}

export interface A4Placement {
  sheetIndex: number;
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  rotated: boolean;
  photoIndex: number;
}

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const A4_SAFE_MARGIN_MM = 6;

/**
 * Computes shelf-packed millimeter placements onto A4 portrait sheets (210×297 mm).
 * Automatically evaluates natural vs 90°-rotated orientation so standard 4/5/6-inch
 * photos pack tightly with safe printer grip margins:
 * - 6寸 (152×102 mm): 2 photos / A4 sheet
 * - 5寸 (89×127 mm): 4 photos / A4 sheet (2×2)
 * - 4寸 (76×102 mm): 4 photos / A4 sheet (2×2) with generous trim margins
 */
export function computeA4Packing(
  items: Array<{ wMm: number; hMm: number }>,
  gapMm = 4,
  edgeMarginMm = A4_SAFE_MARGIN_MM
): { placements: A4Placement[]; sheetCount: number } {
  const usableW = A4_WIDTH_MM - edgeMarginMm * 2;
  const usableH = A4_HEIGHT_MM - edgeMarginMm * 2;
  const safeGap = Math.max(0, Math.min(20, gapMm));

  // Shelf packer helper: pack items in order onto sheets
  const packWithOrientation = (
    rects: Array<{ wMm: number; hMm: number; rotated: boolean; photoIndex: number }>
  ): { placements: A4Placement[]; sheetCount: number } => {
    const placements: A4Placement[] = [];
    let sheetIndex = 0;
    let cursorX = 0;
    let cursorY = 0;
    let rowH = 0;

    for (const r of rects) {
      const rw = Math.min(r.wMm, usableW);
      const rh = Math.min(r.hMm, usableH);

      if (cursorX > 0 && cursorX + safeGap + rw > usableW + 0.01) {
        // Wrap to next row
        cursorY += rowH + safeGap;
        cursorX = 0;
        rowH = 0;
      }
      if (cursorY > 0 && cursorY + rh > usableH + 0.01) {
        // New A4 sheet
        sheetIndex += 1;
        cursorX = 0;
        cursorY = 0;
        rowH = 0;
      }

      const x = cursorX === 0 ? 0 : cursorX + safeGap;
      placements.push({
        sheetIndex,
        xMm: edgeMarginMm + x,
        yMm: edgeMarginMm + cursorY,
        wMm: rw,
        hMm: rh,
        rotated: r.rotated,
        photoIndex: r.photoIndex,
      });

      cursorX = x + rw;
      rowH = Math.max(rowH, rh);
    }

    // Center each sheet's bounding box cleanly on A4 so left/right & top/bottom margins balance
    const totalSheets = rects.length === 0 ? 0 : sheetIndex + 1;
    for (let s = 0; s < totalSheets; s++) {
      const group = placements.filter((p) => p.sheetIndex === s);
      if (group.length === 0) continue;
      const minX = Math.min(...group.map((p) => p.xMm));
      const maxX = Math.max(...group.map((p) => p.xMm + p.wMm));
      const minY = Math.min(...group.map((p) => p.yMm));
      const maxY = Math.max(...group.map((p) => p.yMm + p.hMm));
      const shiftX = (A4_WIDTH_MM - (maxX - minX)) / 2 - minX;
      const shiftY = (A4_HEIGHT_MM - (maxY - minY)) / 2 - minY;
      for (const p of group) {
        p.xMm += shiftX;
        p.yMm += shiftY;
      }
    }

    return { placements, sheetCount: totalSheets };
  };

  // Pick per-item orientation that maximizes photos per row / minimizes sheets
  const chooseOrientation = (mode: 'portrait-first' | 'landscape-first' | 'as-is') =>
    items.map((item, idx) => {
      const isLand = item.wMm >= item.hMm;
      if (mode === 'as-is') {
        return { wMm: item.wMm, hMm: item.hMm, rotated: false, photoIndex: idx };
      }
      if (mode === 'portrait-first' && isLand) {
        return { wMm: item.hMm, hMm: item.wMm, rotated: true, photoIndex: idx };
      }
      if (mode === 'landscape-first' && !isLand) {
        return { wMm: item.hMm, hMm: item.wMm, rotated: true, photoIndex: idx };
      }
      return { wMm: item.wMm, hMm: item.hMm, rotated: false, photoIndex: idx };
    });

  const candidates = [
    packWithOrientation(chooseOrientation('portrait-first')),
    packWithOrientation(chooseOrientation('landscape-first')),
    packWithOrientation(chooseOrientation('as-is')),
  ];

  candidates.sort((a, b) => a.sheetCount - b.sheetCount);
  return candidates[0];
}

function rotateCanvas90CW(src: HTMLCanvasElement): HTMLCanvasElement {
  const dst = document.createElement('canvas');
  dst.width = src.height;
  dst.height = src.width;
  const ctx = dst.getContext('2d');
  if (!ctx) return src;
  ctx.translate(dst.width / 2, dst.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return dst;
}

function renderFramedCanvas(
  photo: PhotoItem,
  settings: FrameSettings,
  printDpi: 300 | 600 | 'original'
): { canvas: HTMLCanvasElement; wMm: number; hMm: number; effectiveDpi: number } {
  const layout = computeFrameLayout(photo.naturalWidth, photo.naturalHeight, settings, photo.crop, {
    kind: 'export',
    options: {
      mode: 'print',
      printDpi,
      digitalLongEdge: 'original',
      format: 'image/png',
      quality: 1,
      includePaperSuffix: true,
    },
  });

  const canvas = document.createElement('canvas');
  canvas.width = layout.canvasW;
  canvas.height = layout.canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建打印画布');
  }
  renderFramedPhoto(ctx, photo, settings, layout, { showGuides: false });

  return {
    canvas,
    wMm: layout.paperWmm,
    hMm: layout.paperHmm,
    effectiveDpi: layout.effectiveDpi,
  };
}

function drawCropTicks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  dpi: number
): void {
  const tickLen = Math.max(8, (3.2 / 25.4) * dpi);
  const gap = Math.max(2, (0.8 / 25.4) * dpi);
  const lw = Math.max(1, (0.2 / 25.4) * dpi);

  ctx.save();
  ctx.strokeStyle = 'rgba(80, 84, 92, 0.72)';
  ctx.lineWidth = lw;

  // Hairline bounding rectangle for very clear scissor/cutter guide
  ctx.setLineDash([lw * 4, lw * 4]);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);

  // Crisp solid corner ticks extending slightly outside
  const corners = [
    [x, y, -1, -1],
    [x + w, y, 1, -1],
    [x, y + h, -1, 1],
    [x + w, y + h, 1, 1],
  ];
  ctx.beginPath();
  for (const [cx, cy, dx, dy] of corners) {
    ctx.moveTo(cx + dx * gap, cy);
    ctx.lineTo(cx + dx * (gap + tickLen), cy);
    ctx.moveTo(cx, cy + dy * gap);
    ctx.lineTo(cx, cy + dy * (gap + tickLen));
  }
  ctx.stroke();
  ctx.restore();
}

function openPrintIframe(
  pages: Array<{ dataUrl: string; wMm: number; hMm: number; orientation: 'landscape' | 'portrait' }>,
  jobTitle: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const first = pages[0];
    if (!first) {
      resolve();
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = win?.document;
    if (!win || !doc) {
      iframe.remove();
      reject(new Error('无法创建打印上下文'));
      return;
    }

    const distinctSizes = new Map<string, string>();
    const pageClassFor = (wMm: number, hMm: number): string => {
      const key = `${Math.round(wMm * 10) / 10}x${Math.round(hMm * 10) / 10}`;
      let name = distinctSizes.get(key);
      if (!name) {
        name = `pfp-${distinctSizes.size}`;
        distinctSizes.set(key, name);
      }
      return name;
    };

    const pageRules = pages
      .map((p) => {
        const key = `${Math.round(p.wMm * 10) / 10}x${Math.round(p.hMm * 10) / 10}`;
        const name = pageClassFor(p.wMm, p.hMm);
        return { key, name, wMm: p.wMm, hMm: p.hMm };
      })
      .filter((v, i, arr) => arr.findIndex((x) => x.key === v.key) === i)
      .map(
        (r) => `@page ${r.name} { size: ${r.wMm.toFixed(1)}mm ${r.hMm.toFixed(1)}mm; margin: 0; }`
      )
      .join('\n');

    const defaultPageRule = `@page { size: ${first.wMm.toFixed(1)}mm ${first.hMm.toFixed(1)}mm; margin: 0; }`;

    const pagesHtml = pages
      .map((p, idx) => {
        const cls = pageClassFor(p.wMm, p.hMm);
        const isLast = idx === pages.length - 1;
        return `<div class="page" style="page:${cls};width:${p.wMm.toFixed(1)}mm;height:${p.hMm.toFixed(1)}mm;${
          isLast ? '' : 'page-break-after:always;break-after:page;'
        }"><img src="${p.dataUrl}" alt="" /></div>`;
      })
      .join('');

    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${jobTitle.replace(/[<>&"]/g, '')}</title>
<style>
  ${defaultPageRule}
  ${pageRules}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .page {
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: #fff;
  }
  .page img {
    width: 100%;
    height: 100%;
    object-fit: fill;
    display: block;
  }
</style>
</head>
<body>${pagesHtml}</body>
</html>`;

    doc.open();
    doc.write(html);
    doc.close();

    const cleanup = () => {
      setTimeout(() => {
        iframe.remove();
      }, 600);
    };

    const imgs = Array.from(doc.querySelectorAll('img'));
    const waitImages = Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((res) => {
            if (img.complete) {
              img.decode?.().catch(() => {}).finally(() => res());
            } else {
              img.onload = () => img.decode?.().catch(() => {}).finally(() => res());
              img.onerror = () => res();
            }
          })
      )
    );

    waitImages
      .then(() => {
        // Brief paint tick so Chromium/Edge lays out @page boxes accurately
        setTimeout(() => {
          try {
            win.addEventListener('afterprint', cleanup, { once: true });
            win.focus();
            win.print();
            // Fallback cleanup if browser suppresses afterprint event
            setTimeout(cleanup, 60_000);
            resolve();
          } catch (err) {
            cleanup();
            reject(err);
          }
        }, 120);
      })
      .catch((err) => {
        cleanup();
        reject(err);
      });
  });
}

export async function printPhotosDirectly(
  photos: PhotoItem[],
  globalSettings: FrameSettings,
  opts: DirectPrintOptions,
  onProgress?: (done: number, total: number, label: string) => void
): Promise<{ pageCount: number; paperSummary: string }> {
  if (photos.length === 0) {
    throw new Error('当前没有可打印的照片');
  }

  const copies = Math.max(1, Math.min(20, Math.round(opts.copies || 1)));
  const expanded: PhotoItem[] = [];
  for (const p of photos) {
    for (let c = 0; c < copies; c++) {
      expanded.push(p);
    }
  }

  // Preload custom logos once
  const logoUrls = new Set<string>();
  for (const p of expanded) {
    const eff = resolveEffectiveSettings(globalSettings, p);
    if (eff.customLogoDataUrl) logoUrls.add(eff.customLogoDataUrl);
  }
  await Promise.all([ensureFontsLoaded(), ...Array.from(logoUrls).map((u) => preloadCustomLogo(u))]);

  if (opts.paperLayout === 'exact') {
    const pages: Array<{
      dataUrl: string;
      wMm: number;
      hMm: number;
      orientation: 'landscape' | 'portrait';
    }> = [];

    // Use first photo's orientation as batch feed reference when autoRotateToMatch is enabled
    const firstEff = resolveEffectiveSettings(globalSettings, expanded[0]);
    const firstLayout = computeFrameLayout(
      expanded[0].naturalWidth,
      expanded[0].naturalHeight,
      firstEff,
      expanded[0].crop,
      {
        kind: 'export',
        options: {
          mode: 'print',
          printDpi: 'original',
          digitalLongEdge: 'original',
          format: 'image/png',
          quality: 1,
          includePaperSuffix: true,
        },
      }
    );
    const refIsLandscape = firstLayout.paperWmm >= firstLayout.paperHmm;

    for (let i = 0; i < expanded.length; i++) {
      const p = expanded[i];
      onProgress?.(i, expanded.length, `渲染第 ${i + 1} / ${expanded.length} 张`);
      const eff = resolveEffectiveSettings(globalSettings, p);
      let { canvas, wMm, hMm } = renderFramedCanvas(p, eff, 'original');

      const isLand = wMm >= hMm;
      if (opts.autoRotateToMatch && isLand !== refIsLandscape) {
        const rotated = rotateCanvas90CW(canvas);
        canvas.width = 0;
        canvas.height = 0;
        canvas = rotated;
        [wMm, hMm] = [hMm, wMm];
      }

      const dataUrl = canvas.toDataURL('image/png');
      canvas.width = 0;
      canvas.height = 0;
      pages.push({
        dataUrl,
        wMm,
        hMm,
        orientation: wMm >= hMm ? 'landscape' : 'portrait',
      });
    }

    onProgress?.(expanded.length, expanded.length, '正在调起系统打印…');
    await openPrintIframe(pages, `Lumix Frame 打印 (${pages.length} 张)`);
    return {
      pageCount: pages.length,
      paperSummary: `${Math.round(pages[0].wMm)}×${Math.round(pages[0].hMm)}mm · ${pages.length} 页`,
    };
  }

  // A4 Sheet Packing mode (210×297 mm @ 300 DPI — optimal crispness without giant memory spike)
  const a4Dpi = 300;
  const renderedMeta: Array<{ wMm: number; hMm: number }> = [];
  const itemLayouts: Array<{ eff: FrameSettings; photo: PhotoItem }> = [];

  for (const p of expanded) {
    const eff = resolveEffectiveSettings(globalSettings, p);
    const l = computeFrameLayout(p.naturalWidth, p.naturalHeight, eff, p.crop, {
      kind: 'export',
      options: {
        mode: 'print',
        printDpi: a4Dpi,
        digitalLongEdge: 'original',
        format: 'image/png',
        quality: 1,
        includePaperSuffix: true,
      },
    });
    renderedMeta.push({ wMm: l.paperWmm, hMm: l.paperHmm });
    itemLayouts.push({ eff, photo: p });
  }

  const { placements, sheetCount } = computeA4Packing(renderedMeta, opts.sheetGapMm, A4_SAFE_MARGIN_MM);
  const sheetW = mmToPx(A4_WIDTH_MM, a4Dpi);
  const sheetH = mmToPx(A4_HEIGHT_MM, a4Dpi);
  const pages: Array<{
    dataUrl: string;
    wMm: number;
    hMm: number;
    orientation: 'landscape' | 'portrait';
  }> = [];

  for (let s = 0; s < sheetCount; s++) {
    onProgress?.(s, sheetCount, `拼版 A4 第 ${s + 1} / ${sheetCount} 页`);
    const sheetCanvas = document.createElement('canvas');
    sheetCanvas.width = sheetW;
    sheetCanvas.height = sheetH;
    const sctx = sheetCanvas.getContext('2d');
    if (!sctx) throw new Error('无法创建 A4 拼版画布');

    sctx.fillStyle = '#FFFFFF';
    sctx.fillRect(0, 0, sheetW, sheetH);

    const group = placements.filter((pl) => pl.sheetIndex === s);
    for (const pl of group) {
      const target = itemLayouts[pl.photoIndex];
      let { canvas } = renderFramedCanvas(target.photo, target.eff, a4Dpi);
      if (pl.rotated) {
        const rotated = rotateCanvas90CW(canvas);
        canvas.width = 0;
        canvas.height = 0;
        canvas = rotated;
      }

      const dx = mmToPx(pl.xMm, a4Dpi);
      const dy = mmToPx(pl.yMm, a4Dpi);
      const dw = mmToPx(pl.wMm, a4Dpi);
      const dh = mmToPx(pl.hMm, a4Dpi);

      sctx.drawImage(canvas, dx, dy, dw, dh);
      canvas.width = 0;
      canvas.height = 0;

      if (opts.showCutMarks) {
        drawCropTicks(sctx, dx, dy, dw, dh, a4Dpi);
      }
    }

    const dataUrl = sheetCanvas.toDataURL('image/png');
    sheetCanvas.width = 0;
    sheetCanvas.height = 0;

    pages.push({
      dataUrl,
      wMm: A4_WIDTH_MM,
      hMm: A4_HEIGHT_MM,
      orientation: 'portrait',
    });
  }

  onProgress?.(sheetCount, sheetCount, '正在调起系统打印…');
  await openPrintIframe(pages, `Lumix Frame A4 拼版 (${sheetCount} 页)`);
  return {
    pageCount: sheetCount,
    paperSummary: `A4 (210×297mm) · 共 ${sheetCount} 页（${expanded.length} 张照片）`,
  };
}
