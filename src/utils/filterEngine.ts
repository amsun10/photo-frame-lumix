import type { FilterId } from '../types';

export interface FilterRecipeMeta {
  id: Exclude<FilterId, 'cube'>;
  name: string;
  desc: string;
  defaultGrain: number;
  defaultVignette: number;
  swatch: string;
}

export const FILTER_PRESETS: FilterRecipeMeta[] = [
  {
    id: 'none',
    name: '原片',
    desc: '保留原始色彩',
    defaultGrain: 0,
    defaultVignette: 0,
    swatch: 'linear-gradient(135deg, #3b4252, #9aa5b1)',
  },
  {
    id: 'sx70',
    name: 'SX-70 暖阳',
    desc: '暖金高光 · 怀旧青影',
    defaultGrain: 22,
    defaultVignette: 26,
    swatch: 'linear-gradient(135deg, #2d4c53, #d9a76a)',
  },
  {
    id: 'p600',
    name: '600 经典',
    desc: '低饱紫青 · 奶油褪色',
    defaultGrain: 18,
    defaultVignette: 22,
    swatch: 'linear-gradient(135deg, #4b4358, #c8bdb0)',
  },
  {
    id: 'instax',
    name: 'Instax 清透',
    desc: '冷白微青 · 清新肤色',
    defaultGrain: 10,
    defaultVignette: 12,
    swatch: 'linear-gradient(135deg, #4f7982, #e6eff0)',
  },
  {
    id: 'fp100c',
    name: 'FP-100C',
    desc: '撕拉浓郁 · 油润暖调',
    defaultGrain: 16,
    defaultVignette: 24,
    swatch: 'linear-gradient(135deg, #3d2c28, #cf8f5a)',
  },
  {
    id: 'bw',
    name: '银盐黑白',
    desc: '抬黑灰阶 · 细腻颗粒',
    defaultGrain: 28,
    defaultVignette: 28,
    swatch: 'linear-gradient(135deg, #1d1e22, #c9cacd)',
  },
];

export interface CubeLutData {
  id: string;
  name: string;
  title: string;
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** RGB Float32Array ordered per standard .cube specification: R fastest, then G, then B */
  table: Float32Array;
}

const lutRegistry = new Map<string, CubeLutData>();

export function registerCubeLut(lut: CubeLutData): void {
  lutRegistry.set(lut.id, lut);
}

export function getCubeLut(id: string | null): CubeLutData | null {
  if (!id) return null;
  return lutRegistry.get(id) ?? null;
}

export function removeCubeLut(id: string | null): void {
  if (!id) return;
  lutRegistry.delete(id);
}

/**
 * Parse a standard Adobe / Resolve / Lumix Real-Time LUT `.cube` 3D LUT file.
 * Supports TITLE, LUT_3D_SIZE, DOMAIN_MIN, DOMAIN_MAX and comment lines starting with `#`.
 */
export function parseCubeLut(text: string, fileName: string): CubeLutData {
  const lines = text.split(/\r?\n/);
  let size = 0;
  let title = fileName.replace(/\.cube$/i, '');
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.toUpperCase().startsWith('TITLE')) {
      const match = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (match?.[1]) title = match[1].trim();
      continue;
    }
    if (line.toUpperCase().startsWith('LUT_3D_SIZE')) {
      const n = Number(line.split(/\s+/)[1]);
      if (!Number.isInteger(n) || n < 2 || n > 128) {
        throw new Error('无效的 LUT_3D_SIZE（支持 2–128）');
      }
      size = n;
      continue;
    }
    if (line.toUpperCase().startsWith('LUT_1D_SIZE')) {
      throw new Error('暂仅支持 3D .cube LUT（LUT_3D_SIZE）');
    }
    if (line.toUpperCase().startsWith('DOMAIN_MIN')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        domainMin = [parts[0], parts[1], parts[2]];
      }
      continue;
    }
    if (line.toUpperCase().startsWith('DOMAIN_MAX')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        domainMax = [parts[0], parts[1], parts[2]];
      }
      continue;
    }

    const nums = line.split(/\s+/);
    if (nums.length >= 3) {
      const r = Number(nums[0]);
      const g = Number(nums[1]);
      const b = Number(nums[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        values.push(r, g, b);
      }
    }
  }

  if (size === 0) {
    throw new Error('文件中未找到 LUT_3D_SIZE 声明');
  }
  const expected = size * size * size * 3;
  if (values.length < expected) {
    throw new Error(`LUT 数据行数不足（需要 ${size ** 3} 行，实际 ${Math.floor(values.length / 3)} 行）`);
  }

  return {
    id: `lut-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: fileName,
    title,
    size,
    domainMin,
    domainMax,
    table: new Float32Array(values.slice(0, expected)),
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Smooth filmic S-curve + lift-black fade + highlight roll-off */
function buildToneLut(opts: {
  exposure: number; // multiplicative brightness around midtone
  contrast: number; // S-curve strength (0 = linear, 0.3 = crisp film)
  blackLift: number; // 0 - 0.14 matte film shadow lift
  whiteCap: number; // 0.90 - 1.0 cream highlight roll-off
  gamma: number; // >1 lifts mids, <1 deepens mids
}): Uint8Array {
  const lut = new Uint8Array(256);
  const { exposure, contrast, blackLift, whiteCap, gamma } = opts;
  const invGamma = 1 / gamma;
  for (let i = 0; i < 256; i++) {
    let x = (i / 255) * exposure;
    x = clamp01(x);
    x = Math.pow(x, invGamma);
    // Smooth cubic S-curve around 0.5
    const s = x * x * (3 - 2 * x);
    x = x + (s - x) * contrast;
    // Remap onto matte film range [blackLift, whiteCap]
    x = blackLift + x * (whiteCap - blackLift);
    lut[i] = clamp255(x * 255);
  }
  return lut;
}

interface RecipeParams {
  rLut: Uint8Array;
  gLut: Uint8Array;
  bLut: Uint8Array;
  saturation: number;
  monochrome?: boolean;
  /** Split-toning color offsets in [-1, 1] scaled lightly into shadows/highlights */
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  /** Slight warm/cool matrix bias */
  tempShift: number;
}

const RECIPE_CACHE = new Map<Exclude<FilterId, 'none' | 'cube'>, RecipeParams>();

function getRecipe(id: Exclude<FilterId, 'none' | 'cube'>): RecipeParams {
  const hit = RECIPE_CACHE.get(id);
  if (hit) return hit;

  let recipe: RecipeParams;
  switch (id) {
    case 'sx70':
      // Polaroid SX-70: golden-amber warm highs, cool teal-blue shadows, gentle lifted blacks
      recipe = {
        rLut: buildToneLut({ exposure: 1.04, contrast: 0.28, blackLift: 0.055, whiteCap: 0.96, gamma: 1.08 }),
        gLut: buildToneLut({ exposure: 1.01, contrast: 0.22, blackLift: 0.05, whiteCap: 0.945, gamma: 1.03 }),
        bLut: buildToneLut({ exposure: 0.93, contrast: 0.16, blackLift: 0.075, whiteCap: 0.89, gamma: 0.96 }),
        saturation: 0.86,
        shadowTint: [-0.03, 0.02, 0.045],
        highlightTint: [0.05, 0.022, -0.045],
        tempShift: 0.03,
      };
      break;
    case 'p600':
      // Polaroid 600: muted nostalgic saturation, subtle magenta/violet shadows, creamy highs
      recipe = {
        rLut: buildToneLut({ exposure: 1.02, contrast: 0.18, blackLift: 0.075, whiteCap: 0.955, gamma: 1.04 }),
        gLut: buildToneLut({ exposure: 0.99, contrast: 0.20, blackLift: 0.062, whiteCap: 0.95, gamma: 1.02 }),
        bLut: buildToneLut({ exposure: 1.03, contrast: 0.12, blackLift: 0.088, whiteCap: 0.93, gamma: 1.0 }),
        saturation: 0.78,
        shadowTint: [0.022, -0.015, 0.038],
        highlightTint: [0.03, 0.012, -0.02],
        tempShift: 0.0,
      };
      break;
    case 'instax':
      // Fujifilm Instax: clean airy cool-cyan whites, lifted crisp midtones, natural skin
      recipe = {
        rLut: buildToneLut({ exposure: 1.05, contrast: 0.14, blackLift: 0.035, whiteCap: 0.98, gamma: 1.12 }),
        gLut: buildToneLut({ exposure: 1.06, contrast: 0.16, blackLift: 0.042, whiteCap: 0.985, gamma: 1.13 }),
        bLut: buildToneLut({ exposure: 1.08, contrast: 0.12, blackLift: 0.052, whiteCap: 0.99, gamma: 1.12 }),
        saturation: 0.88,
        shadowTint: [-0.022, 0.018, 0.032],
        highlightTint: [-0.008, 0.01, 0.015],
        tempShift: -0.02,
      };
      break;
    case 'fp100c':
      // Fujifilm FP-100C peel-apart instant: rich contrast, lush warm mids, soft highlight roll-off
      recipe = {
        rLut: buildToneLut({ exposure: 1.06, contrast: 0.38, blackLift: 0.03, whiteCap: 0.97, gamma: 1.06 }),
        gLut: buildToneLut({ exposure: 1.02, contrast: 0.34, blackLift: 0.026, whiteCap: 0.955, gamma: 1.02 }),
        bLut: buildToneLut({ exposure: 0.95, contrast: 0.30, blackLift: 0.038, whiteCap: 0.915, gamma: 0.97 }),
        saturation: 1.08,
        shadowTint: [0.015, -0.005, 0.022],
        highlightTint: [0.045, 0.018, -0.03],
        tempShift: 0.025,
      };
      break;
    case 'bw':
      // Silver gelatin Polaroid B&W: rich S-curve with gentle matte black lift
      const bwLut = buildToneLut({ exposure: 1.02, contrast: 0.44, blackLift: 0.048, whiteCap: 0.96, gamma: 1.03 });
      recipe = {
        rLut: bwLut,
        gLut: bwLut,
        bLut: bwLut,
        saturation: 0,
        monochrome: true,
        shadowTint: [0.006, 0.004, 0],
        highlightTint: [0.01, 0.007, -0.005],
        tempShift: 0,
      };
      break;
  }

  RECIPE_CACHE.set(id, recipe);
  return recipe;
}

function sampleCubeLut(
  lut: CubeLutData,
  r: number,
  g: number,
  b: number
): [number, number, number] {
  const { size, table, domainMin, domainMax } = lut;
  const maxIdx = size - 1;

  const nr = clamp01((r - domainMin[0]) / Math.max(1e-6, domainMax[0] - domainMin[0])) * maxIdx;
  const ng = clamp01((g - domainMin[1]) / Math.max(1e-6, domainMax[1] - domainMin[1])) * maxIdx;
  const nb = clamp01((b - domainMin[2]) / Math.max(1e-6, domainMax[2] - domainMin[2])) * maxIdx;

  const r0 = Math.floor(nr);
  const g0 = Math.floor(ng);
  const b0 = Math.floor(nb);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const fr = nr - r0;
  const fg = ng - g0;
  const fb = nb - b0;

  const idx = (ri: number, gi: number, bi: number) => ((bi * size + gi) * size + ri) * 3;
  const c000 = idx(r0, g0, b0);
  const c100 = idx(r1, g0, b0);
  const c010 = idx(r0, g1, b0);
  const c110 = idx(r1, g1, b0);
  const c001 = idx(r0, g0, b1);
  const c101 = idx(r1, g0, b1);
  const c011 = idx(r0, g1, b1);
  const c111 = idx(r1, g1, b1);

  const out: [number, number, number] = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    const x00 = table[c000 + ch] * (1 - fr) + table[c100 + ch] * fr;
    const x10 = table[c010 + ch] * (1 - fr) + table[c110 + ch] * fr;
    const x01 = table[c001 + ch] * (1 - fr) + table[c101 + ch] * fr;
    const x11 = table[c011 + ch] * (1 - fr) + table[c111 + ch] * fr;
    const y0 = x00 * (1 - fg) + x10 * fg;
    const y1 = x01 * (1 - fg) + x11 * fg;
    out[ch] = clamp01(y0 * (1 - fb) + y1 * fb);
  }
  return out;
}

export interface FilterApplyOptions {
  filterId: FilterId;
  intensity: number; // 0 - 100
  grain: number; // 0 - 100
  vignette: number; // 0 - 100
  customLutId: string | null;
}

export function hasActiveFilter(opts: FilterApplyOptions): boolean {
  const hasLut =
    opts.filterId === 'cube' ? Boolean(getCubeLut(opts.customLutId)) : opts.filterId !== 'none';
  return (hasLut && opts.intensity > 0) || opts.grain > 0 || opts.vignette > 0;
}

/**
 * Apply color grading, optional 3D .cube LUT, deterministic organic film grain,
 * and radial optical vignette directly to a photo-only canvas context.
 */
export function applyPhotoFilterToCanvas(
  canvas: HTMLCanvasElement,
  opts: FilterApplyOptions
): void {
  if (!hasActiveFilter(opts)) return;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const strength = clamp01(opts.intensity / 100);
  const grainAmt = clamp01(opts.grain / 100);
  const vigAmt = clamp01(opts.vignette / 100);

  const cubeLut = opts.filterId === 'cube' ? getCubeLut(opts.customLutId) : null;
  const recipe =
    opts.filterId !== 'none' && opts.filterId !== 'cube' ? getRecipe(opts.filterId) : null;

  if ((cubeLut || recipe) && strength > 0) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const len = data.length;

    if (cubeLut) {
      for (let i = 0; i < len; i += 4) {
        const sr = data[i];
        const sg = data[i + 1];
        const sb = data[i + 2];
        const [tr, tg, tb] = sampleCubeLut(cubeLut, sr / 255, sg / 255, sb / 255);
        data[i] = clamp255(sr + (tr * 255 - sr) * strength);
        data[i + 1] = clamp255(sg + (tg * 255 - sg) * strength);
        data[i + 2] = clamp255(sb + (tb * 255 - sb) * strength);
      }
    } else if (recipe) {
      const { rLut, gLut, bLut, saturation, monochrome, shadowTint, highlightTint, tempShift } =
        recipe;
      for (let i = 0; i < len; i += 4) {
        const sr = data[i];
        const sg = data[i + 1];
        const sb = data[i + 2];

        let r: number;
        let g: number;
        let b: number;

        if (monochrome) {
          // Classic red-weighted panchromatic B&W emulsion look
          const luma = clamp255(0.32 * sr + 0.54 * sg + 0.14 * sb);
          const v = rLut[luma] / 255;
          r = v;
          g = v;
          b = v;
        } else {
          r = rLut[sr] / 255;
          g = gLut[sg] / 255;
          b = bLut[sb] / 255;
          // Mild temperature shift
          r += tempShift;
          b -= tempShift;
          // Saturation blend around Rec.709 luminance
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          r = lum + (r - lum) * saturation;
          g = lum + (g - lum) * saturation;
          b = lum + (b - lum) * saturation;
        }

        // Smooth split-toning (shadows vs highlights)
        const lum2 = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
        const shadowMask = (1 - lum2) * (1 - lum2);
        const hiMask = lum2 * lum2;
        r += shadowTint[0] * shadowMask + highlightTint[0] * hiMask;
        g += shadowTint[1] * shadowMask + highlightTint[1] * hiMask;
        b += shadowTint[2] * shadowMask + highlightTint[2] * hiMask;

        const tr = clamp01(r) * 255;
        const tg = clamp01(g) * 255;
        const tb = clamp01(b) * 255;
        data[i] = clamp255(sr + (tr - sr) * strength);
        data[i + 1] = clamp255(sg + (tg - sg) * strength);
        data[i + 2] = clamp255(sb + (tb - sb) * strength);
      }
    }

    // Add subtle deterministic monochrome organic film grain inside the same pass
    if (grainAmt > 0) {
      const amp = grainAmt * 22;
      let seed = 0x5f3759df;
      const isMono = Boolean(recipe?.monochrome);
      for (let i = 0; i < len; i += 4) {
        // Fast xorshift32 PRNG — deterministic across preview & export, zero flicker
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        const n = ((seed & 0xffff) / 65535 - 0.5) * 2;
        // Film grain feels richer in midtones and softer in pure black/white
        const lum = (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 255;
        const weight = 0.45 + 0.55 * (1 - Math.abs(lum - 0.5) * 2);
        const delta = n * amp * weight;
        if (isMono) {
          data[i] = clamp255(data[i] + delta);
          data[i + 1] = clamp255(data[i + 1] + delta);
          data[i + 2] = clamp255(data[i + 2] + delta);
        } else {
          data[i] = clamp255(data[i] + delta);
          data[i + 1] = clamp255(data[i + 1] + delta * 0.96);
          data[i + 2] = clamp255(data[i + 2] + delta * 0.92);
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  } else if (grainAmt > 0) {
    // Grain-only pass when filter === 'none'
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const amp = grainAmt * 22;
    let seed = 0x5f3759df;
    for (let i = 0; i < data.length; i += 4) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const n = ((seed & 0xffff) / 65535 - 0.5) * 2;
      const delta = n * amp;
      data[i] = clamp255(data[i] + delta);
      data[i + 1] = clamp255(data[i + 1] + delta);
      data[i + 2] = clamp255(data[i + 2] + delta);
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // Optical radial corner vignette (crisp GPU-accelerated Canvas gradient)
  if (vigAmt > 0) {
    ctx.save();
    const cx = w / 2;
    const cy = h / 2;
    const outerR = Math.hypot(cx, cy);
    const grad = ctx.createRadialGradient(cx, cy, outerR * 0.36, cx, cy, outerR * 1.02);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.65, `rgba(0, 0, 0, ${(vigAmt * 0.14).toFixed(3)})`);
    grad.addColorStop(1, `rgba(0, 0, 0, ${(vigAmt * 0.52).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

/** Generate lightweight live preview data URLs for each built-in filter thumbnail */
export function generateFilterThumbnails(
  img: HTMLImageElement,
  customLutId: string | null,
  maxSide = 128
): Record<string, string> {
  const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const w = ratio >= 1 ? maxSide : Math.max(32, Math.round(maxSide * ratio));
  const h = ratio >= 1 ? Math.max(32, Math.round(maxSide / ratio)) : maxSide;

  const base = document.createElement('canvas');
  base.width = w;
  base.height = h;
  const bctx = base.getContext('2d');
  if (!bctx) return {};
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'medium';
  bctx.drawImage(img, 0, 0, w, h);

  const out: Record<string, string> = {};
  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wctx = work.getContext('2d');
  if (!wctx) return {};

  for (const preset of FILTER_PRESETS) {
    wctx.clearRect(0, 0, w, h);
    wctx.drawImage(base, 0, 0);
    if (preset.id !== 'none') {
      applyPhotoFilterToCanvas(work, {
        filterId: preset.id,
        intensity: 100,
        grain: Math.round(preset.defaultGrain * 0.6),
        vignette: Math.round(preset.defaultVignette * 0.7),
        customLutId: null,
      });
    }
    out[preset.id] = work.toDataURL('image/jpeg', 0.82);
  }

  if (customLutId && getCubeLut(customLutId)) {
    wctx.clearRect(0, 0, w, h);
    wctx.drawImage(base, 0, 0);
    applyPhotoFilterToCanvas(work, {
      filterId: 'cube',
      intensity: 100,
      grain: 0,
      vignette: 0,
      customLutId,
    });
    out.cube = work.toDataURL('image/jpeg', 0.82);
  }

  return out;
}
