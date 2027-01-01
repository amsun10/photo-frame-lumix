import type { FrameSettings, SavedPreset } from '../types';

const STORAGE_KEY = 'lumix-frame-presets-v1';

export const BUILTIN_PRESETS: SavedPreset[] = [
  {
    id: 'builtin-6in-maximize',
    name: '6寸 · 等宽最大化白底',
    createdAt: 0,
    settings: {
      template: 'maximize',
      paperId: '6inch',
      fitMode: 'contain',
      bgColor: '#FFFFFF',
      textTone: 'auto',
      paddingPercent: 3.4,
      barHeightScale: 1.0,
      overlayStyle: 'gradient',
      allowMicroCrop: true,
      showHairline: false,
      showShadow: false,
      showAccent: true,
      accentColor: '#D9382E',
      fontStyle: 'sans',
    },
  },
  {
    id: 'builtin-6in-classic',
    name: '6寸 · Lumix 经典白底',
    createdAt: 0,
    settings: {
      template: 'classic',
      paperId: '6inch',
      fitMode: 'contain',
      bgColor: '#FFFFFF',
      textTone: 'auto',
      paddingPercent: 4.0,
      barHeightScale: 1.0,
      showHairline: false,
      showShadow: false,
      showAccent: true,
      accentColor: '#D9382E',
      fontStyle: 'sans',
    },
  },
  {
    id: 'builtin-5in-gallery',
    name: '5寸 · 画廊暖白极简',
    createdAt: 0,
    settings: {
      template: 'gallery',
      paperId: '5inch',
      fitMode: 'contain',
      bgColor: '#F7F4EE',
      textTone: 'auto',
      paddingPercent: 4.8,
      barHeightScale: 1.0,
      showHairline: true,
      showShadow: false,
      showAccent: false,
      fontStyle: 'serif',
    },
  },
  {
    id: 'builtin-4in-polaroid',
    name: '4寸 · 拍立得暖白',
    createdAt: 0,
    settings: {
      template: 'polaroid',
      paperId: '4inch',
      fitMode: 'contain',
      bgColor: '#FAF7F0',
      textTone: 'auto',
      paddingPercent: 4.5,
      barHeightScale: 1.05,
      showHairline: true,
      showShadow: false,
      fontStyle: 'serif',
    },
  },
  {
    id: 'builtin-6in-dark',
    name: '6寸 · 暗房哑光黑框',
    createdAt: 0,
    settings: {
      template: 'classic',
      paperId: '6inch',
      fitMode: 'contain',
      bgColor: '#141518',
      textTone: 'light',
      paddingPercent: 4.5,
      barHeightScale: 1.0,
      showHairline: false,
      showShadow: false,
      showAccent: true,
      accentColor: '#D9382E',
      fontStyle: 'sans',
    },
  },
];

export function loadUserPresets(): SavedPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is SavedPreset =>
        p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.settings === 'object'
    );
  } catch {
    return [];
  }
}

export function saveUserPresets(presets: SavedPreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function createPresetSnapshot(name: string, settings: FrameSettings): SavedPreset {
  const { customLogoDataUrl, customLutId: _omitLutId, customLutName: _omitLutName, ...rest } =
    settings;
  void _omitLutId;
  void _omitLutName;
  // Avoid overflowing localStorage with huge uploaded image data URLs
  const safeLogo =
    customLogoDataUrl && customLogoDataUrl.length < 180_000 ? customLogoDataUrl : undefined;
  const safeFilterId = rest.filterId === 'cube' ? 'none' : rest.filterId;
  return {
    id: `user-${Date.now().toString(36)}`,
    name: name.trim(),
    createdAt: Date.now(),
    settings: safeLogo
      ? { ...rest, filterId: safeFilterId, customLogoDataUrl: safeLogo }
      : { ...rest, filterId: safeFilterId },
  };
}
