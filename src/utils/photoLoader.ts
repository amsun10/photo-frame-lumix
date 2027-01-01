import type { PhotoItem } from '../types';
import { readPhotoExif } from './exifParser';

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ACCEPTED_EXT = /\.(jpe?g|png|webp)$/i;

export function isSupportedImageFile(file: File): boolean {
  if (ACCEPTED_TYPES.has(file.type)) return true;
  return ACCEPTED_EXT.test(file.name);
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法解码图片文件'));
    img.src = src;
  });
}

function createThumbnailDataUrl(img: HTMLImageElement, maxSide = 160): string {
  const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const w = ratio >= 1 ? maxSide : Math.max(24, Math.round(maxSide * ratio));
  const h = ratio >= 1 ? Math.max(24, Math.round(maxSide / ratio)) : maxSide;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.8);
}

export async function loadPhotoFile(file: File): Promise<PhotoItem> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadHtmlImage(objectUrl);
    const naturalWidth = image.naturalWidth;
    const naturalHeight = image.naturalHeight;
    const exif = await readPhotoExif(file, naturalWidth, naturalHeight);
    const thumbnailUrl = createThumbnailDataUrl(image, 180);

    return {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || 'image/jpeg',
      objectUrl,
      image,
      naturalWidth,
      naturalHeight,
      exif,
      thumbnailUrl,
      override: {},
      crop: { scale: 1, offsetX: 0, offsetY: 0 },
      exifOverride: {},
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/** Recursively collect image files from drag-and-drop DataTransferItemList (supports folders!) */
export async function extractFilesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const items = Array.from(dt.items ?? []);
  if (items.length === 0) {
    return Array.from(dt.files ?? []).filter(isSupportedImageFile);
  }

  const collected: File[] = [];
  const walkEntry = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      await new Promise<void>((resolve) => {
        (entry as FileSystemFileEntry).file(
          (f) => {
            if (isSupportedImageFile(f)) collected.push(f);
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      await new Promise<void>((resolve) => {
        const readBatch = () => {
          reader.readEntries(
            async (entries) => {
              if (entries.length === 0) {
                resolve();
                return;
              }
              for (const child of entries) {
                await walkEntry(child);
              }
              readBatch();
            },
            () => resolve()
          );
        };
        readBatch();
      });
    }
  };

  let usedEntries = false;
  for (const item of items) {
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry?.();
    if (entry) {
      usedEntries = true;
      await walkEntry(entry);
    } else {
      const f = item.getAsFile();
      if (f && isSupportedImageFile(f)) collected.push(f);
    }
  }

  if (!usedEntries && collected.length === 0) {
    return Array.from(dt.files ?? []).filter(isSupportedImageFile);
  }
  return collected;
}

/** Create a crisp demo sample photo (3:2 Lumix S5 II mock landscape) so users can preview immediately */
export async function createDemoPhoto(): Promise<PhotoItem> {
  const w = 2400;
  const h = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Cinematic twilight mountain & lake scene (pure procedural, zero network dependency)
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#141d2e');
  sky.addColorStop(0.38, '#2d3f5e');
  sky.addColorStop(0.7, '#9c6e5e');
  sky.addColorStop(0.92, '#dfa06e');
  sky.addColorStop(1, '#f4ca92');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.62);

  // Soft sun glow
  const sun = ctx.createRadialGradient(w * 0.64, h * 0.56, 12, w * 0.64, h * 0.56, w * 0.28);
  sun.addColorStop(0, 'rgba(255, 240, 200, 0.92)');
  sun.addColorStop(0.25, 'rgba(248, 198, 130, 0.42)');
  sun.addColorStop(1, 'rgba(248, 198, 130, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h * 0.65);

  // Distant mountain range
  ctx.fillStyle = '#3b4358';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  ctx.lineTo(w * 0.14, h * 0.47);
  ctx.lineTo(w * 0.29, h * 0.54);
  ctx.lineTo(w * 0.46, h * 0.42);
  ctx.lineTo(w * 0.60, h * 0.53);
  ctx.lineTo(w * 0.78, h * 0.45);
  ctx.lineTo(w * 0.92, h * 0.52);
  ctx.lineTo(w, h * 0.48);
  ctx.lineTo(w, h * 0.62);
  ctx.closePath();
  ctx.fill();

  // Mid mountain ridge
  ctx.fillStyle = '#232836';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  ctx.lineTo(w * 0.11, h * 0.53);
  ctx.lineTo(w * 0.24, h * 0.58);
  ctx.lineTo(w * 0.37, h * 0.50);
  ctx.lineTo(w * 0.52, h * 0.59);
  ctx.lineTo(w * 0.71, h * 0.54);
  ctx.lineTo(w * 0.87, h * 0.57);
  ctx.lineTo(w, h * 0.53);
  ctx.lineTo(w, h * 0.62);
  ctx.closePath();
  ctx.fill();

  // Calm reflective water
  const water = ctx.createLinearGradient(0, h * 0.62, 0, h);
  water.addColorStop(0, '#c79572');
  water.addColorStop(0.28, '#4e4d60');
  water.addColorStop(0.68, '#1e2636');
  water.addColorStop(1, '#101520');
  ctx.fillStyle = water;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);

  // Subtle horizontal reflection shimmer
  ctx.fillStyle = 'rgba(255, 224, 174, 0.22)';
  for (let i = 0; i < 42; i++) {
    const yy = h * 0.63 + i * 7.2 + Math.sin(i * 1.9) * 2;
    const width = Math.max(24, (240 - i * 4.2) * (0.7 + Math.sin(i * 3.1) * 0.3));
    ctx.fillRect(w * 0.64 - width / 2 + Math.sin(i * 2.3) * 18, yy, width, 2.2);
  }

  // Dark foreground pine shore silhouette
  ctx.fillStyle = '#0e1118';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.78);
  ctx.quadraticCurveTo(w * 0.12, h * 0.74, w * 0.25, h * 0.84);
  ctx.quadraticCurveTo(w * 0.38, h * 0.90, w * 0.55, h * 0.94);
  ctx.lineTo(w, h * 0.88);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.92)
  );
  const objectUrl = URL.createObjectURL(blob);
  const image = await loadHtmlImage(objectUrl);

  return {
    id: 'demo-lumix-3x2',
    fileName: 'LUMIX_Sample_Twilight.jpg',
    fileSize: blob.size,
    mimeType: 'image/jpeg',
    objectUrl,
    image,
    naturalWidth: w,
    naturalHeight: h,
    thumbnailUrl: createThumbnailDataUrl(image, 180),
    exif: {
      make: 'Panasonic',
      rawModel: 'DC-S5M2',
      model: 'LUMIX S5 II',
      lens: 'S 50mm f/1.8',
      focalLengthMm: 50,
      focalLength35mm: 50,
      fNumber: 2.0,
      exposureTime: 1 / 250,
      iso: 200,
      dateTaken: '2027.01.01',
      detectedBrand: 'lumix',
      width: w,
      height: h,
    },
    override: {},
    crop: { scale: 1, offsetX: 0, offsetY: 0 },
    exifOverride: {
      title: '湖畔暮色 · 示例样张',
    },
  };
}
