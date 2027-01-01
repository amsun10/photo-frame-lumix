import JSZip from 'jszip';
import { getFileSuffix } from '../constants/papers';
import type { ExportOptions, FrameSettings, PhotoItem } from '../types';
import { injectDpiIntoBlob } from './dpiMetadata';
import { ensureFontsLoaded, preloadCustomLogo, renderFramedPhoto, resolveEffectiveSettings } from './frameRenderer';
import { computeFrameLayout } from './layoutEngine';

export function buildExportFileName(
  originalName: string,
  settings: FrameSettings,
  options: ExportOptions,
  usedNames?: Set<string>
): string {
  const dot = originalName.lastIndexOf('.');
  const base = dot > 0 ? originalName.slice(0, dot) : originalName;
  const ext = options.format === 'image/png' ? '.png' : '.jpg';
  const suffix = options.includePaperSuffix ? `_${getFileSuffix(settings.paperId)}` : '_framed';
  let candidate = `${base}${suffix}${ext}`;
  if (usedNames) {
    let idx = 1;
    while (usedNames.has(candidate)) {
      candidate = `${base}${suffix}_${idx}${ext}`;
      idx++;
    }
    usedNames.add(candidate);
  }
  return candidate;
}

export async function renderPhotoToBlob(
  photo: PhotoItem,
  globalSettings: FrameSettings,
  options: ExportOptions
): Promise<{ blob: Blob; width: number; height: number; dpi: number }> {
  const settings = resolveEffectiveSettings(globalSettings, photo);
  await Promise.all([ensureFontsLoaded(), preloadCustomLogo(settings.customLogoDataUrl)]);

  const layout = computeFrameLayout(photo.naturalWidth, photo.naturalHeight, settings, photo.crop, {
    kind: 'export',
    options,
  });

  const canvas = document.createElement('canvas');
  canvas.width = layout.canvasW;
  canvas.height = layout.canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建离屏画布进行导出');
  }

  renderFramedPhoto(ctx, photo, settings, layout, { showGuides: false });

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('导出图片编码失败'));
      },
      options.format,
      options.format === 'image/jpeg' ? options.quality : undefined
    );
  });

  const finalBlob = await injectDpiIntoBlob(rawBlob, layout.effectiveDpi);

  // Release canvas memory immediately for large batches
  canvas.width = 0;
  canvas.height = 0;

  return {
    blob: finalBlob,
    width: layout.canvasW,
    height: layout.canvasH,
    dpi: layout.effectiveDpi,
  };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportBatchAsZip(
  photos: PhotoItem[],
  globalSettings: FrameSettings,
  options: ExportOptions,
  onProgress?: (done: number, total: number, fileName: string) => void
): Promise<Blob> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    const settings = resolveEffectiveSettings(globalSettings, photo);
    const outName = buildExportFileName(photo.fileName, settings, options, usedNames);
    onProgress?.(i, photos.length, outName);
    const { blob } = await renderPhotoToBlob(photo, globalSettings, options);
    zip.file(outName, blob);
  }

  onProgress?.(photos.length, photos.length, '正在打包 ZIP…');
  return zip.generateAsync({ type: 'blob', compression: 'STORE' });
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

export async function exportBatchToDirectory(
  photos: PhotoItem[],
  globalSettings: FrameSettings,
  options: ExportOptions,
  onProgress?: (done: number, total: number, fileName: string) => void
): Promise<number> {
  const win = window as DirectoryPickerWindow;
  if (!win.showDirectoryPicker) {
    throw new Error('当前浏览器不支持直存本地目录，请使用 ZIP 打包导出');
  }

  const dirHandle = await win.showDirectoryPicker({ mode: 'readwrite' });
  const usedNames = new Set<string>();

  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    const settings = resolveEffectiveSettings(globalSettings, photo);
    const outName = buildExportFileName(photo.fileName, settings, options, usedNames);
    onProgress?.(i, photos.length, outName);
    const { blob } = await renderPhotoToBlob(photo, globalSettings, options);
    const fileHandle = await dirHandle.getFileHandle(outName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
  }

  onProgress?.(photos.length, photos.length, '已完成');
  return photos.length;
}
