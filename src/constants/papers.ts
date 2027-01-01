import type { FrameSettings, PaperId, PaperSpec, TemplateId } from '../types';

export const PAPER_SPECS: Record<Exclude<PaperId, 'free' | 'custom'>, PaperSpec> = {
  '4inch': {
    id: '4inch',
    label: '4 寸',
    shortLabel: '4寸',
    subtitle: '76 × 102 mm · 3:4',
    widthMm: 76,
    heightMm: 102,
  },
  '5inch': {
    id: '5inch',
    label: '5 寸 (3R)',
    shortLabel: '5寸',
    subtitle: '89 × 127 mm · 7:10',
    widthMm: 89,
    heightMm: 127,
  },
  '6inch': {
    id: '6inch',
    label: '6 寸 (4R)',
    shortLabel: '6寸',
    subtitle: '102 × 152 mm · 2:3',
    widthMm: 102,
    heightMm: 152,
  },
};

export const PAPER_ORDER: PaperId[] = ['4inch', '5inch', '6inch', 'custom', 'free'];

export const TEMPLATE_META: Array<{
  id: TemplateId;
  name: string;
  desc: string;
}> = [
  { id: 'maximize', name: '等宽最大化', desc: '四边一致 · 自动利用余量' },
  { id: 'classic', name: '经典底栏', desc: '左徽标机型 · 右拍摄参数' },
  { id: 'gallery', name: '居中极简', desc: '画廊留白 · 居中细排参数' },
  { id: 'matte', name: '纯留白卡纸', desc: '无文字 · 专注装裱与比例' },
  { id: 'polaroid', name: '拍立得宽底', desc: '不对称宽底 · 标题与日期' },
];

export const FRAME_COLOR_PRESETS = [
  { label: '纯白', color: '#FFFFFF' },
  { label: '暖米白', color: '#F7F4EE' },
  { label: '美术纸', color: '#EFECE4' },
  { label: '银灰', color: '#E4E5E7' },
  { label: '深岩灰', color: '#23252A' },
  { label: '哑光黑', color: '#141518' },
];

export const DEFAULT_SETTINGS: FrameSettings = {
  template: 'maximize',
  paperId: '6inch',
  customWidthMm: 102,
  customHeightMm: 152,
  fitMode: 'contain',
  bgColor: '#FFFFFF',
  textTone: 'auto',
  paddingPercent: 3.4,
  barHeightScale: 1.0,
  overlayStyle: 'gradient',
  allowMicroCrop: true,
  safeMarginMm: 2.5,
  enforceSafeMargin: true,
  showSafeMarginGuide: false,
  showHairline: false,
  showShadow: false,
  showAccent: true,
  accentColor: '#D9382E',
  fontStyle: 'sans',
  logoMode: 'auto',
  customLogoDataUrl: null,
  customBrandLabel: '',
  showModel: true,
  showLens: true,
  showFocalLength: true,
  useEquivFocal: false,
  showAperture: true,
  showShutter: true,
  showIso: true,
  showDate: true,
  showDivider: true,
  defaultTitle: '',
  showTitle: true,
  textScale: 1.0,
  logoScale: 1.0,
  filterId: 'none',
  filterIntensity: 100,
  filterGrain: 0,
  filterVignette: 0,
  customLutId: null,
  customLutName: '',
};

export const FONT_STACKS = {
  sans: '"Inter", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, -apple-system, sans-serif',
  condensed: '"Barlow Condensed", "Inter", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
  serif: '"Cormorant Garamond", "Georgia", "Songti SC", "STSong", "Noto Serif CJK SC", serif',
  mono: '"IBM Plex Mono", "JetBrains Mono", "SF Mono", "Consolas", monospace',
};

export function mmToPx(mm: number, dpi: number): number {
  return Math.max(1, Math.round((mm / 25.4) * dpi));
}

export function getPaperDimensionsMm(
  settings: Pick<FrameSettings, 'paperId' | 'customWidthMm' | 'customHeightMm'>,
  photoW: number,
  photoH: number
): { wMm: number; hMm: number; hasPaperSpec: boolean; isLandscape: boolean } {
  const isLandscape = photoW >= photoH;
  if (settings.paperId === 'free') {
    const longMm = 152;
    const shortMm = isLandscape
      ? longMm * (photoH / Math.max(1, photoW))
      : longMm * (photoW / Math.max(1, photoH));
    return {
      wMm: isLandscape ? longMm : shortMm,
      hMm: isLandscape ? shortMm : longMm,
      hasPaperSpec: false,
      isLandscape,
    };
  }

  let rawShort = 102;
  let rawLong = 152;
  if (settings.paperId === 'custom') {
    const a = Math.max(20, Math.min(1200, Number(settings.customWidthMm) || 102));
    const b = Math.max(20, Math.min(1200, Number(settings.customHeightMm) || 152));
    rawShort = Math.min(a, b);
    rawLong = Math.max(a, b);
  } else {
    const spec = PAPER_SPECS[settings.paperId];
    rawShort = spec.widthMm;
    rawLong = spec.heightMm;
  }

  return {
    wMm: isLandscape ? rawLong : rawShort,
    hMm: isLandscape ? rawShort : rawLong,
    hasPaperSpec: true,
    isLandscape,
  };
}

export function getPaperLabel(settings: Pick<FrameSettings, 'paperId' | 'customWidthMm' | 'customHeightMm'>): string {
  if (settings.paperId === 'free') return '自由画幅';
  if (settings.paperId === 'custom') {
    const a = Math.round(Math.min(settings.customWidthMm, settings.customHeightMm));
    const b = Math.round(Math.max(settings.customWidthMm, settings.customHeightMm));
    return `${a}×${b}mm`;
  }
  return PAPER_SPECS[settings.paperId].shortLabel;
}

export function formatRatioName(w: number, h: number): string {
  if (!w || !h) return '—';
  const ratio = Math.max(w, h) / Math.min(w, h);
  const candidates = [
    { name: '1:1', value: 1 },
    { name: '5:4', value: 1.25 },
    { name: '4:3', value: 4 / 3 },
    { name: '7:5', value: 1.4 },
    { name: '3:2', value: 1.5 },
    { name: '16:10', value: 1.6 },
    { name: '16:9', value: 16 / 9 },
    { name: '65:24', value: 65 / 24 },
  ];
  let best = candidates[0];
  let minDiff = Infinity;
  for (const c of candidates) {
    const d = Math.abs(ratio - c.value);
    if (d < minDiff) {
      minDiff = d;
      best = c;
    }
  }
  return minDiff < 0.04 ? best.name : `${ratio.toFixed(2)}:1`;
}

export function getFileSuffix(paperId: PaperId): string {
  if (paperId === '4inch') return '4in';
  if (paperId === '5inch') return '5in';
  if (paperId === '6inch') return '6in';
  if (paperId === 'custom') return 'custom';
  return 'framed';
}
