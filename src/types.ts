export type TemplateId = 'maximize' | 'classic' | 'gallery' | 'matte' | 'polaroid';

export type OverlayStyleId = 'gradient' | 'transparent' | 'frosted';

export type MaximizePlacement = 'overlay' | 'bottom' | 'side';

export type PaperId = '4inch' | '5inch' | '6inch' | 'custom' | 'free';

export type FitMode = 'contain' | 'cover';

export type BackdropId = 'dark' | 'gray' | 'light';

export type FontStyleId = 'sans' | 'condensed' | 'serif' | 'mono';

export type FilterId = 'none' | 'sx70' | 'p600' | 'instax' | 'fp100c' | 'bw' | 'cube';

export type BrandLogoId =
  | 'auto'
  | 'lumix'
  | 'panasonic'
  | 'leica'
  | 'sony'
  | 'canon'
  | 'nikon'
  | 'fujifilm'
  | 'om'
  | 'olympus'
  | 'hasselblad'
  | 'ricoh'
  | 'custom'
  | 'none';

export type ExportMode = 'print' | 'digital';

export type ExportFormat = 'image/jpeg' | 'image/png';

export type PrintDpiOption = 300 | 600 | 'original';

export type DigitalLongEdge = 'original' | 4096 | 3000 | 2048;

export interface PaperSpec {
  id: Exclude<PaperId, 'free'>;
  label: string;
  shortLabel: string;
  subtitle: string;
  /** Short edge in mm (portrait width) */
  widthMm: number;
  /** Long edge in mm (portrait height) */
  heightMm: number;
}

export interface ExifInfo {
  make: string;
  model: string;
  rawModel: string;
  lens: string;
  focalLengthMm: number | null;
  focalLength35mm: number | null;
  fNumber: number | null;
  exposureTime: number | null;
  iso: number | null;
  dateTaken: string;
  detectedBrand: Exclude<BrandLogoId, 'auto' | 'custom' | 'none'> | null;
  width: number;
  height: number;
}

export interface CropState {
  /** Extra manual zoom multiplier (>= 1) */
  scale: number;
  /** Normalized pan offset in [-1, 1] relative to available slack */
  offsetX: number;
  offsetY: number;
}

export interface FrameSettings {
  template: TemplateId;
  paperId: PaperId;
  customWidthMm: number;
  customHeightMm: number;
  fitMode: FitMode;
  bgColor: string;
  /** 'auto' computes high-contrast ink based on bgColor luminance */
  textTone: 'auto' | 'dark' | 'light';
  /** Outer margin percentage relative to paper short side (0 - 16) */
  paddingPercent: number;
  /** Bottom bar / polaroid chin scale multiplier (0.6 - 1.8) */
  barHeightScale: number;
  /** Default style for in-photo caption bar in 'maximize' mode */
  overlayStyle: OverlayStyleId;
  /** Allow <= 3% micro-crop in 'maximize' mode to guarantee identical 4-side borders */
  allowMicroCrop: boolean;
  /** Minimum safe clearance reserved on physical print edges in mm */
  safeMarginMm: number;
  /** Whether layout engine automatically pushes content inside safe margin */
  enforceSafeMargin: boolean;
  /** Toggle preview guide overlay for print bleed / cut line */
  showSafeMarginGuide: boolean;
  /** Corner hairline frame directly around the photo */
  showHairline: boolean;
  /** Subtle drop shadow around the photo (default off for crisp printing) */
  showShadow: boolean;
  /** Subtle accent mark in classic/gallery bar */
  showAccent: boolean;
  accentColor: string;
  fontStyle: FontStyleId;
  logoMode: BrandLogoId;
  customLogoDataUrl: string | null;
  customBrandLabel: string;
  /** Field visibility */
  showModel: boolean;
  showLens: boolean;
  showFocalLength: boolean;
  useEquivFocal: boolean;
  showAperture: boolean;
  showShutter: boolean;
  showIso: boolean;
  showDate: boolean;
  showDivider: boolean;
  /** Polaroid / gallery title */
  defaultTitle: string;
  showTitle: boolean;
  /** Text scale multiplier (0.7 - 1.4) */
  textScale: number;
  /** Photo filter / film emulation settings (applied only to photo pixels, never frame/text) */
  filterId: FilterId;
  /** 0 - 100 */
  filterIntensity: number;
  /** 0 - 100 organic film grain */
  filterGrain: number;
  /** 0 - 100 soft optical corner vignette */
  filterVignette: number;
  /** Active imported .cube LUT identifier stored in memory registry */
  customLutId: string | null;
  /** Display name of imported .cube LUT */
  customLutName: string;
  /** Logo scale multiplier (0.7 - 1.4) */
  logoScale: number;
}

export interface PhotoItem {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  objectUrl: string;
  /** Pre-decoded orientation-corrected image source for crisp fast rendering */
  image: HTMLImageElement;
  naturalWidth: number;
  naturalHeight: number;
  exif: ExifInfo;
  /** Thumbnail data URL for fast filmstrip rendering */
  thumbnailUrl: string;
  /** Per-photo settings overrides merged over global defaults */
  override: Partial<FrameSettings>;
  /** Per-photo manual crop / pan state */
  crop: CropState;
  /** Per-photo editable EXIF overrides */
  exifOverride: {
    model?: string;
    lens?: string;
    focalText?: string;
    apertureText?: string;
    shutterText?: string;
    isoText?: string;
    dateText?: string;
    title?: string;
  };
}

export interface ExportOptions {
  mode: ExportMode;
  printDpi: PrintDpiOption;
  digitalLongEdge: DigitalLongEdge;
  format: ExportFormat;
  quality: number;
  includePaperSuffix: boolean;
}

export interface SavedPreset {
  id: string;
  name: string;
  createdAt: number;
  settings: Partial<FrameSettings>;
}

export interface LayoutRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ComputedFrameLayout {
  canvasW: number;
  canvasH: number;
  paperWmm: number;
  paperHmm: number;
  isLandscape: boolean;
  effectiveDpi: number;
  safeInsetPx: number;
  photoRect: LayoutRect;
  barRect: LayoutRect;
  /** Source rectangle inside original photo coordinates for drawImage */
  srcRect: LayoutRect;
  /** Aspect mismatch info for display hints */
  photoRatio: number;
  paperRatio: number;
  /** Percentage of area cropped (0 when uncropped) */
  cropRatioPercent: number;
  /** True when safe margin reduced/shifted photo or bar to protect print edges */
  hasPaperSpec: boolean;
  /** Resolved caption placement when using 'maximize' template */
  maximizePlacement?: MaximizePlacement;
}
