import exifr from 'exifr';
import type { BrandLogoId, ExifInfo } from '../types';

type DetectedBrand = Exclude<BrandLogoId, 'auto' | 'custom' | 'none'>;

/** Panasonic Lumix model code normalization for clean frame captions */
const LUMIX_MODEL_MAP: Array<[RegExp, string]> = [
  [/^DC-S1RM2$/i, 'LUMIX S1R II'],
  [/^DC-S1M2E$/i, 'LUMIX S1 IIE'],
  [/^DC-S1M2$/i, 'LUMIX S1 II'],
  [/^DC-S5M2X$/i, 'LUMIX S5 IIX'],
  [/^DC-S5M2$/i, 'LUMIX S5 II'],
  [/^DC-S5$/i, 'LUMIX S5'],
  [/^DC-S1R$/i, 'LUMIX S1R'],
  [/^DC-S1H$/i, 'LUMIX S1H'],
  [/^DC-S1$/i, 'LUMIX S1'],
  [/^DC-S9$/i, 'LUMIX S9'],
  [/^DC-G9M2$/i, 'LUMIX G9 II'],
  [/^DC-G9$/i, 'LUMIX G9'],
  [/^DC-GH7$/i, 'LUMIX GH7'],
  [/^DC-GH6$/i, 'LUMIX GH6'],
  [/^DC-GH5M2$/i, 'LUMIX GH5 II'],
  [/^DC-GH5S$/i, 'LUMIX GH5S'],
  [/^DC-GH5$/i, 'LUMIX GH5'],
  [/^DMC-GH4$/i, 'LUMIX GH4'],
  [/^DC-G99D?$/i, 'LUMIX G99'],
  [/^DC-G95D?$/i, 'LUMIX G95'],
  [/^DC-G100D$/i, 'LUMIX G100D'],
  [/^DC-G100$/i, 'LUMIX G100'],
  [/^DMC-G85$/i, 'LUMIX G85'],
  [/^DMC-G80$/i, 'LUMIX G80'],
  [/^DC-GX9$/i, 'LUMIX GX9'],
  [/^DMC-GX85$/i, 'LUMIX GX85'],
  [/^DMC-GX80$/i, 'LUMIX GX80'],
  [/^DMC-GX8$/i, 'LUMIX GX8'],
  [/^DMC-GX7MK2$/i, 'LUMIX GX7 II'],
  [/^DMC-GX7$/i, 'LUMIX GX7'],
  [/^DC-LX100M2$/i, 'LUMIX LX100 II'],
  [/^DMC-LX100$/i, 'LUMIX LX100'],
  [/^DMC-GM5$/i, 'LUMIX GM5'],
  [/^DMC-GM1$/i, 'LUMIX GM1'],
  [/^DMC-GF7$/i, 'LUMIX GF7'],
  [/^DC-GF10$/i, 'LUMIX GF10'],
  [/^DC-GF9$/i, 'LUMIX GF9'],
  [/^DC-TZ200$/i, 'LUMIX TZ200'],
  [/^DC-ZS200$/i, 'LUMIX ZS200'],
];

const SONY_MODEL_MAP: Array<[RegExp, string]> = [
  [/^ILCE-7RM5$/i, 'α7R V'],
  [/^ILCE-7RM4A?$/i, 'α7R IV'],
  [/^ILCE-7RM3A?$/i, 'α7R III'],
  [/^ILCE-7SM3$/i, 'α7S III'],
  [/^ILCE-7M4$/i, 'α7 IV'],
  [/^ILCE-7M3$/i, 'α7 III'],
  [/^ILCE-7CM2$/i, 'α7C II'],
  [/^ILCE-7CR$/i, 'α7CR'],
  [/^ILCE-7C$/i, 'α7C'],
  [/^ILCE-6700$/i, 'α6700'],
  [/^ILCE-6400$/i, 'α6400'],
  [/^ILCE-1M2$/i, 'α1 II'],
  [/^ILCE-1$/i, 'α1'],
  [/^ILCE-9M3$/i, 'α9 III'],
  [/^ZV-E1$/i, 'ZV-E1'],
  [/^ZV-E10M2$/i, 'ZV-E10 II'],
];

export function detectBrand(make: string, model: string): DetectedBrand | null {
  const combined = `${make} ${model}`.toLowerCase();
  if (combined.includes('lumix') || /\b(dc-s|dc-g|dmc-g|dc-lx|dmc-lx|dc-tz|dc-zs)/.test(combined)) {
    return 'lumix';
  }
  if (combined.includes('panasonic')) return 'lumix';
  if (combined.includes('leica')) return 'leica';
  if (combined.includes('sony') || combined.includes('ilce-') || combined.includes('zv-e')) {
    return 'sony';
  }
  if (combined.includes('canon')) return 'canon';
  if (combined.includes('nikon')) return 'nikon';
  if (combined.includes('fujifilm') || combined.includes('fuji')) return 'fujifilm';
  if (combined.includes('om digital') || combined.includes('om-1') || combined.includes('om-5') || combined.includes('om-3')) {
    return 'om';
  }
  if (combined.includes('olympus')) return 'olympus';
  if (combined.includes('hasselblad')) return 'hasselblad';
  if (combined.includes('ricoh')) return 'ricoh';
  return null;
}

export function cleanCameraModel(make: string, model: string): string {
  const raw = model.trim();
  if (!raw) return make.trim();

  const brand = detectBrand(make, raw);

  if (brand === 'lumix') {
    for (const [re, name] of LUMIX_MODEL_MAP) {
      if (re.test(raw)) return name;
    }
    const stripped = raw
      .replace(/^panasonic\s+/i, '')
      .replace(/^lumix\s+/i, '')
      .replace(/^(DC|DMC)-/i, '');
    // Refine M2/M3 suffixes cleanly
    const refined = stripped
      .replace(/\s*M2X$/i, ' IIX')
      .replace(/\s*M2$/i, ' II')
      .replace(/\s*M3$/i, ' III')
      .replace(/\s*MK2$/i, ' II')
      .replace(/\s*MK3$/i, ' III');
    return `LUMIX ${refined.trim()}`;
  }

  if (brand === 'sony') {
    for (const [re, name] of SONY_MODEL_MAP) {
      if (re.test(raw)) return name;
    }
    return raw.replace(/^sony\s+/i, '').trim();
  }

  if (brand === 'nikon') {
    return raw
      .replace(/^nikon\s+corporation\s+/i, '')
      .replace(/^nikon\s+/i, '')
      .replace(/\bZ\s+(\d)_(\d)\b/i, 'Z $1 $2')
      .replace(/\bZ\s*f\b/i, 'Zf')
      .replace(/\bZ\s*fc\b/i, 'Zfc')
      .replace(/(\d+)_(\d+)/g, '$1 Mark $2')
      .trim();
  }

  if (brand === 'canon') {
    return raw.replace(/^canon\s+/i, '').trim();
  }

  if (brand === 'fujifilm') {
    return raw.replace(/^fujifilm\s+/i, '').trim();
  }

  if (brand === 'leica') {
    return raw
      .replace(/^leica\s+camera\s+ag\s+/i, '')
      .replace(/^leica\s+/i, '')
      .trim();
  }

  if (brand === 'ricoh') {
    return raw.replace(/^ricoh\s+imaging\s+company,?\s*ltd\.?\s*/i, '').replace(/^ricoh\s+/i, '').trim();
  }

  if (brand === 'om' || brand === 'olympus') {
    return raw
      .replace(/^om\s+digital\s+solutions\s+/i, '')
      .replace(/^olympus\s+(imaging\s+corp\.?|corporation)?\s*/i, '')
      .trim();
  }

  return raw;
}

export function cleanLensName(lens: string): string {
  if (!lens) return '';
  let s = lens.trim().replace(/\s+/g, ' ');
  // Normalize Lumix lens tags like "LUMIX S 20-60/F3.5-5.6" or "LUMIX S 50/F1.8"
  s = s.replace(/^LUMIX\s+/i, '');
  s = s.replace(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\/\s*F/gi, '$1–$2mm f/');
  s = s.replace(/(\d+(?:\.\d+)?)\s*\/\s*F/gi, '$1mm f/');
  s = s.replace(/\bF(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\b/gi, 'f/$1–$2');
  s = s.replace(/\bf\/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\b/gi, 'f/$1–$2');
  s = s.replace(/\bF(\d+(?:\.\d+)?)\b/g, 'f/$1');
  s = s.replace(/\b(\d+)\.0mm\b/g, '$1mm');
  s = s.replace(/f\/(\d+)\.0(?=\b|–)/g, 'f/$1');
  // Avoid weird double mm
  s = s.replace(/mmmm/gi, 'mm');
  return s;
}

export function formatFocalLength(
  focalMm: number | null,
  focal35mm: number | null,
  useEquiv: boolean
): string {
  const val = useEquiv && focal35mm ? focal35mm : focalMm;
  if (!val || !Number.isFinite(val)) return '';
  const rounded = val >= 10 ? Math.round(val) : Math.round(val * 10) / 10;
  return `${rounded}mm`;
}

export function formatAperture(fNumber: number | null): string {
  if (!fNumber || !Number.isFinite(fNumber)) return '';
  const rounded = Number.isInteger(fNumber) ? fNumber.toString() : fNumber.toFixed(1).replace(/\.0$/, '');
  return `f/${rounded}`;
}

export function formatShutter(exposureTime: number | null): string {
  if (!exposureTime || !Number.isFinite(exposureTime) || exposureTime <= 0) return '';
  if (exposureTime >= 1) {
    const rounded = exposureTime >= 10 ? Math.round(exposureTime) : Math.round(exposureTime * 10) / 10;
    return `${rounded}s`;
  }
  const denom = 1 / exposureTime;
  const standard = [
    2, 3, 4, 5, 6, 8, 10, 13, 15, 20, 25, 30, 40, 50, 60, 80, 100, 125, 160,
    200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200,
    4000, 5000, 6400, 8000, 16000, 32000,
  ];
  // Snap only if within 3.5% of a classic shutter stop
  let best = Math.round(denom);
  for (const st of standard) {
    if (Math.abs(denom - st) / st < 0.035) {
      best = st;
      break;
    }
  }
  return `1/${best}s`;
}

export function formatIso(iso: number | null): string {
  if (!iso || !Number.isFinite(iso)) return '';
  return `ISO ${Math.round(iso)}`;
}

export function formatDateTaken(rawDate: unknown): string {
  if (!rawDate) return '';
  if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
    const y = rawDate.getFullYear();
    const m = String(rawDate.getMonth() + 1).padStart(2, '0');
    const d = String(rawDate.getDate()).padStart(2, '0');
    return `${y}.${m}.${d}`;
  }
  if (typeof rawDate === 'string') {
    const match = rawDate.match(/^(\d{4})[:\-/.](\d{2})[:\-/.](\d{2})/);
    if (match) return `${match[1]}.${match[2]}.${match[3]}`;
    return rawDate.trim().slice(0, 10);
  }
  return '';
}

export async function readPhotoExif(
  file: File,
  fallbackW: number,
  fallbackH: number
): Promise<ExifInfo> {
  try {
    const data = await exifr.parse(file, {
      tiff: true,
      exif: true,
      gps: false,
      iptc: false,
      icc: false,
      jfif: false,
    });
    if (!data || typeof data !== 'object') {
      return createEmptyExif(fallbackW, fallbackH);
    }
    const make = typeof data.Make === 'string' ? data.Make.trim() : '';
    const rawModel = typeof data.Model === 'string' ? data.Model.trim() : '';
    const rawLens =
      typeof data.LensModel === 'string'
        ? data.LensModel.trim()
        : typeof data.LensInfo === 'string'
          ? data.LensInfo.trim()
          : '';
    const isoVal = Array.isArray(data.ISO) ? Number(data.ISO[0]) : Number(data.ISO ?? data.PhotographicSensitivity);
    const focalMm = Number(data.FocalLength);
    const focal35 = Number(data.FocalLengthIn35mmFormat);
    const fNum = Number(data.FNumber);
    const expTime = Number(data.ExposureTime);

    return {
      make,
      rawModel,
      model: cleanCameraModel(make, rawModel),
      lens: cleanLensName(rawLens),
      focalLengthMm: Number.isFinite(focalMm) && focalMm > 0 ? focalMm : null,
      focalLength35mm: Number.isFinite(focal35) && focal35 > 0 ? focal35 : null,
      fNumber: Number.isFinite(fNum) && fNum > 0 ? fNum : null,
      exposureTime: Number.isFinite(expTime) && expTime > 0 ? expTime : null,
      iso: Number.isFinite(isoVal) && isoVal > 0 ? isoVal : null,
      dateTaken: formatDateTaken(data.DateTimeOriginal ?? data.CreateDate ?? data.ModifyDate),
      detectedBrand: detectBrand(make, rawModel),
      width: fallbackW,
      height: fallbackH,
    };
  } catch {
    return createEmptyExif(fallbackW, fallbackH);
  }
}

export function createEmptyExif(width: number, height: number): ExifInfo {
  return {
    make: '',
    model: '',
    rawModel: '',
    lens: '',
    focalLengthMm: null,
    focalLength35mm: null,
    fNumber: null,
    exposureTime: null,
    iso: null,
    dateTaken: '',
    detectedBrand: null,
    width,
    height,
  };
}
