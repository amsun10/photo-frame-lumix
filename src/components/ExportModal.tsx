import React, { useEffect, useMemo, useState } from 'react';
import { Download, FolderDown, PackageCheck, Printer, X } from 'lucide-react';
import { getPaperLabel } from '../constants/papers';
import type {
  DigitalLongEdge,
  ExportFormat,
  ExportOptions,
  FrameSettings,
  PhotoItem,
  PrintDpiOption,
} from '../types';
import {
  buildExportFileName,
  exportBatchAsZip,
  exportBatchToDirectory,
  renderPhotoToBlob,
  supportsDirectoryPicker,
  triggerBlobDownload,
} from '../utils/exportManager';
import { resolveEffectiveSettings } from '../utils/frameRenderer';
import { computeFrameLayout } from '../utils/layoutEngine';
import {
  A4_SAFE_MARGIN_MM,
  computeA4Packing,
  printPhotosDirectly,
  type DirectPrintOptions,
} from '../utils/printManager';

export type ModalTab = 'export' | 'print';

interface ExportModalProps {
  open: boolean;
  initialTab: ModalTab;
  onClose: () => void;
  photos: PhotoItem[];
  activePhoto: PhotoItem | null;
  globalSettings: FrameSettings;
  options: ExportOptions;
  onOptionsChange: (next: ExportOptions) => void;
  onToast: (msg: string) => void;
}

const DEFAULT_PRINT_OPTS: DirectPrintOptions = {
  scope: 'current',
  paperLayout: 'exact',
  dpi: 300,
  autoRotateToMatch: true,
  showCutMarks: true,
  sheetGapMm: 4,
  copies: 1,
};

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  initialTab,
  onClose,
  photos,
  activePhoto,
  globalSettings,
  options,
  onOptionsChange,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);
  const [printOpts, setPrintOpts] = useState<DirectPrintOptions>(DEFAULT_PRINT_OPTS);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(
    null
  );

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  const previewTarget = useMemo(() => {
    if (!activePhoto) return null;
    const eff = resolveEffectiveSettings(globalSettings, activePhoto);
    const layout = computeFrameLayout(
      activePhoto.naturalWidth,
      activePhoto.naturalHeight,
      eff,
      activePhoto.crop,
      { kind: 'export', options }
    );
    return { eff, layout };
  }, [activePhoto, globalSettings, options]);

  const targetPhotos = useMemo(() => {
    if (printOpts.scope === 'current') {
      return activePhoto ? [activePhoto] : [];
    }
    return photos;
  }, [printOpts.scope, activePhoto, photos]);

  const printPlanSummary = useMemo(() => {
    if (targetPhotos.length === 0) return null;
    const copies = Math.max(1, Math.min(20, Math.round(printOpts.copies || 1)));
    const expandedCount = targetPhotos.length * copies;

    const sizes = targetPhotos.flatMap((p) => {
      const eff = resolveEffectiveSettings(globalSettings, p);
      const l = computeFrameLayout(p.naturalWidth, p.naturalHeight, eff, p.crop, {
        kind: 'export',
        options: {
          mode: 'print',
          printDpi: printOpts.dpi,
          digitalLongEdge: 'original',
          format: 'image/png',
          quality: 1,
          includePaperSuffix: true,
        },
      });
      return Array.from({ length: copies }, () => ({
        wMm: l.paperWmm,
        hMm: l.paperHmm,
        paperLabel: getPaperLabel(eff),
      }));
    });

    if (printOpts.paperLayout === 'a4-pack') {
      const { sheetCount } = computeA4Packing(sizes, printOpts.sheetGapMm, A4_SAFE_MARGIN_MM);
      return {
        photoCount: expandedCount,
        sheetCount,
        detail: `A4（210 × 297 mm）拼版 · 共需 ${sheetCount} 张 A4 纸排入 ${expandedCount} 张照片`,
        sub: printOpts.showCutMarks
          ? `已保留 ≥${A4_SAFE_MARGIN_MM}mm 打印机边距，并生成 ${printOpts.sheetGapMm}mm 间距与虚线裁切角标`
          : `已保留 ≥${A4_SAFE_MARGIN_MM}mm 打印机边距，间距 ${printOpts.sheetGapMm}mm`,
      };
    }

    const first = sizes[0];
    const hasMixedSizes = sizes.some(
      (s) => Math.abs(Math.min(s.wMm, s.hMm) - Math.min(first.wMm, first.hMm)) > 1
    );
    return {
      photoCount: expandedCount,
      sheetCount: expandedCount,
      detail: hasMixedSizes
        ? `混合相纸规格直打 · 共 ${expandedCount} 页`
        : `${first.paperLabel}（${Math.round(first.wMm)} × ${Math.round(first.hMm)} mm）直打 · 共 ${expandedCount} 页`,
      sub: `${printOpts.dpi} DPI 无损渲染${
        printOpts.autoRotateToMatch && expandedCount > 1 ? ' · 已自动旋转统一进纸方向' : ''
      }`,
    };
  }, [targetPhotos, globalSettings, printOpts]);

  if (!open) return null;

  const canDirSave = supportsDirectoryPicker();

  const handleExportSingle = async () => {
    if (!activePhoto) return;
    setBusy(true);
    try {
      const eff = resolveEffectiveSettings(globalSettings, activePhoto);
      const { blob, width, height, dpi } = await renderPhotoToBlob(
        activePhoto,
        globalSettings,
        options
      );
      const name = buildExportFileName(activePhoto.fileName, eff, options);
      triggerBlobDownload(blob, name);
      onToast(`已导出 ${name}（${width}×${height} px · ${dpi} DPI）`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导出失败');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleExportZip = async () => {
    if (photos.length === 0) return;
    setBusy(true);
    try {
      const blob = await exportBatchAsZip(photos, globalSettings, options, (done, total, label) => {
        setProgress({ done, total, label });
      });
      const zipName = `lumix-frame_${options.mode === 'print' ? 'print' : 'share'}_${photos.length}p.zip`;
      triggerBlobDownload(blob, zipName);
      onToast(`已打包导出 ${photos.length} 张照片`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ZIP 导出失败');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleExportDir = async () => {
    if (photos.length === 0) return;
    setBusy(true);
    try {
      const count = await exportBatchToDirectory(
        photos,
        globalSettings,
        options,
        (done, total, label) => {
          setProgress({ done, total, label });
        }
      );
      onToast(`已直存 ${count} 张照片到所选目录`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onToast(err instanceof Error ? err.message : '目录保存失败');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleDirectPrint = async () => {
    if (targetPhotos.length === 0) return;
    setBusy(true);
    try {
      const result = await printPhotosDirectly(
        targetPhotos,
        globalSettings,
        printOpts,
        (done, total, label) => setProgress({ done, total, label })
      );
      onToast(`已调起系统打印（${result.paperSummary}）`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '调起打印失败');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title" id="export-modal-title">
            {activeTab === 'print' ? '直接打印' : '导出成品'}
          </h3>
          <button className="btn btn-sm btn-ghost" onClick={onClose} disabled={busy}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            className={`tab-btn ${activeTab === 'export' ? 'active' : ''}`}
            disabled={busy}
            onClick={() => setActiveTab('export')}
          >
            <Download size={14} />
            导出文件
          </button>
          <button
            className={`tab-btn ${activeTab === 'print' ? 'active' : ''}`}
            disabled={busy}
            onClick={() => setActiveTab('print')}
          >
            <Printer size={14} />
            直接打印
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'export' ? (
            <>
              <div className="field-item">
                <label>导出用途</label>
                <div className="segmented">
                  <button
                    className={`seg-btn ${options.mode === 'print' ? 'active' : ''}`}
                    onClick={() => onOptionsChange({ ...options, mode: 'print' })}
                  >
                    实体冲印（写入 DPI）
                  </button>
                  <button
                    className={`seg-btn ${options.mode === 'digital' ? 'active' : ''}`}
                    onClick={() => onOptionsChange({ ...options, mode: 'digital' })}
                  >
                    电子分享（高分辨率）
                  </button>
                </div>
              </div>

              {options.mode === 'print' ? (
                <div className="field-item">
                  <label>冲印精度</label>
                  <div className="segmented">
                    {(
                      [
                        [300, '300 DPI 标准'],
                        [600, '600 DPI 精细'],
                        ['original', '保留原图高像素'],
                      ] as Array<[PrintDpiOption, string]>
                    ).map(([dpi, label]) => (
                      <button
                        key={String(dpi)}
                        className={`seg-btn ${options.printDpi === dpi ? 'active' : ''}`}
                        onClick={() => onOptionsChange({ ...options, printDpi: dpi })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="field-item">
                  <label>输出长边尺寸</label>
                  <div className="segmented">
                    {(
                      [
                        ['original', '原图'],
                        [4096, '4096'],
                        [3000, '3000'],
                        [2048, '2048'],
                      ] as Array<[DigitalLongEdge, string]>
                    ).map(([val, label]) => (
                      <button
                        key={String(val)}
                        className={`seg-btn ${options.digitalLongEdge === val ? 'active' : ''}`}
                        onClick={() => onOptionsChange({ ...options, digitalLongEdge: val })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="field-grid">
                <div className="field-item">
                  <label>文件格式</label>
                  <div className="segmented">
                    {(
                      [
                        ['image/jpeg', 'JPG'],
                        ['image/png', 'PNG 无损'],
                      ] as Array<[ExportFormat, string]>
                    ).map(([fmt, label]) => (
                      <button
                        key={fmt}
                        className={`seg-btn ${options.format === fmt ? 'active' : ''}`}
                        onClick={() => onOptionsChange({ ...options, format: fmt })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field-item">
                  <label>文件名标注相纸</label>
                  <div className="segmented">
                    <button
                      className={`seg-btn ${options.includePaperSuffix ? 'active' : ''}`}
                      onClick={() => onOptionsChange({ ...options, includePaperSuffix: true })}
                    >
                      _6in 等后缀
                    </button>
                    <button
                      className={`seg-btn ${!options.includePaperSuffix ? 'active' : ''}`}
                      onClick={() => onOptionsChange({ ...options, includePaperSuffix: false })}
                    >
                      _framed
                    </button>
                  </div>
                </div>
              </div>

              {options.format === 'image/jpeg' && (
                <div className="control-row">
                  <div className="control-label-row">
                    <span>JPG 画质</span>
                    <span className="control-value">{Math.round(options.quality * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1}
                    step={0.01}
                    value={options.quality}
                    onChange={(e) => onOptionsChange({ ...options, quality: Number(e.target.value) })}
                  />
                </div>
              )}

              {previewTarget && (
                <div className="export-summary">
                  <span>
                    当前张（{getPaperLabel(previewTarget.eff)}）：
                    <strong>
                      {previewTarget.layout.canvasW} × {previewTarget.layout.canvasH} px
                    </strong>
                    {' · '}
                    {previewTarget.layout.effectiveDpi} DPI
                  </span>
                  {previewTarget.layout.hasPaperSpec && (
                    <span>
                      对应物理相纸：{Math.round(previewTarget.layout.paperWmm)} ×{' '}
                      {Math.round(previewTarget.layout.paperHmm)} mm（已写入 JFIF / EXIF / pHYs DPI 元数据）
                    </span>
                  )}
                  <span>队列共 {photos.length} 张照片，冲印安全线辅助框不会写入成品。</span>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="field-item">
                <label>打印范围</label>
                <div className="segmented">
                  <button
                    className={`seg-btn ${printOpts.scope === 'current' ? 'active' : ''}`}
                    onClick={() => setPrintOpts((p) => ({ ...p, scope: 'current' }))}
                  >
                    仅当前照片
                  </button>
                  <button
                    className={`seg-btn ${printOpts.scope === 'all' ? 'active' : ''}`}
                    onClick={() => setPrintOpts((p) => ({ ...p, scope: 'all' }))}
                    disabled={photos.length === 0}
                  >
                    全部队列 ({photos.length})
                  </button>
                </div>
              </div>

              <div className="field-item">
                <label>出纸排版方式</label>
                <div className="segmented">
                  <button
                    className={`seg-btn ${printOpts.paperLayout === 'exact' ? 'active' : ''}`}
                    onClick={() => setPrintOpts((p) => ({ ...p, paperLayout: 'exact' }))}
                  >
                    按相纸原尺寸直打
                  </button>
                  <button
                    className={`seg-btn ${printOpts.paperLayout === 'a4-pack' ? 'active' : ''}`}
                    onClick={() => setPrintOpts((p) => ({ ...p, paperLayout: 'a4-pack' }))}
                  >
                    A4 拼版省纸打印
                  </button>
                </div>
              </div>

              <div className="field-grid">
                <div className="field-item">
                  <label>每张打印份数</label>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={20}
                    value={printOpts.copies}
                    onChange={(e) =>
                      setPrintOpts((p) => ({
                        ...p,
                        copies: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                      }))
                    }
                  />
                </div>
                {printOpts.paperLayout === 'exact' ? (
                  <div className="field-item">
                    <label>渲染精度</label>
                    <div className="segmented">
                      <button
                        className={`seg-btn ${printOpts.dpi === 300 ? 'active' : ''}`}
                        onClick={() => setPrintOpts((p) => ({ ...p, dpi: 300 }))}
                      >
                        300 DPI
                      </button>
                      <button
                        className={`seg-btn ${printOpts.dpi === 600 ? 'active' : ''}`}
                        onClick={() => setPrintOpts((p) => ({ ...p, dpi: 600 }))}
                      >
                        600 DPI
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="field-item">
                    <label>拼版间距 (mm)</label>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      max={15}
                      step={1}
                      value={printOpts.sheetGapMm}
                      onChange={(e) =>
                        setPrintOpts((p) => ({
                          ...p,
                          sheetGapMm: Math.max(0, Math.min(15, Number(e.target.value) || 0)),
                        }))
                      }
                    />
                  </div>
                )}
              </div>

              {printOpts.paperLayout === 'exact' ? (
                <div className="switch-row">
                  <div className="switch-label">
                    <span>统一进纸方向（自动旋转）</span>
                    <span className="switch-sub">混排横/竖构图时统一旋转到相同纸张方向</span>
                  </div>
                  <button
                    type="button"
                    className={`switch ${printOpts.autoRotateToMatch ? 'on' : ''}`}
                    role="switch"
                    aria-checked={printOpts.autoRotateToMatch}
                    onClick={() =>
                      setPrintOpts((p) => ({ ...p, autoRotateToMatch: !p.autoRotateToMatch }))
                    }
                  >
                    <span className="switch-knob" />
                  </button>
                </div>
              ) : (
                <div className="switch-row">
                  <div className="switch-label">
                    <span>显示裁切虚线与角标</span>
                    <span className="switch-sub">方便沿线裁剪出精准 4 / 5 / 6 寸实体相纸</span>
                  </div>
                  <button
                    type="button"
                    className={`switch ${printOpts.showCutMarks ? 'on' : ''}`}
                    role="switch"
                    aria-checked={printOpts.showCutMarks}
                    onClick={() =>
                      setPrintOpts((p) => ({ ...p, showCutMarks: !p.showCutMarks }))
                    }
                  >
                    <span className="switch-knob" />
                  </button>
                </div>
              )}

              {printPlanSummary && (
                <div className="export-summary">
                  <span>
                    <strong>{printPlanSummary.detail}</strong>
                  </span>
                  <span>{printPlanSummary.sub}</span>
                </div>
              )}

              <div className="print-tip-box">
                <div className="print-tip-title">精准 1:1 打印设置提示</div>
                <ul>
                  <li>
                    在系统打印弹窗中，将<strong>纸张尺寸</strong>选为对应的 4/5/6 寸或 A4 相纸，并关闭「页眉和页脚」
                  </li>
                  <li>
                    将<strong>缩放</strong>设为 <strong>100%（实际大小）</strong>、<strong>边距</strong>设为「无」
                  </li>
                  <li>使用深色/黑框模板时，请勾选「背景图形」确保底色完整打印</li>
                </ul>
              </div>
            </>
          )}

          {progress && (
            <div className="control-row">
              <div className="control-label-row">
                <span>{progress.label}</span>
                <span className="control-value">
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="progress-bar-wrap">
                <div
                  className="progress-bar-fill"
                  style={{
                    width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          {activeTab === 'export' ? (
            <>
              <div className="modal-actions-row">
                <button
                  className="btn btn-primary"
                  onClick={handleExportSingle}
                  disabled={busy || !activePhoto}
                >
                  <Download size={15} />
                  导出当前张
                </button>
                <button
                  className="btn"
                  onClick={handleExportZip}
                  disabled={busy || photos.length === 0}
                >
                  <PackageCheck size={15} />
                  打包 ZIP ({photos.length})
                </button>
              </div>
              {canDirSave && photos.length > 1 && (
                <button
                  className="btn"
                  onClick={handleExportDir}
                  disabled={busy || photos.length === 0}
                >
                  <FolderDown size={15} />
                  批量直存本地目录 ({photos.length} 张)
                </button>
              )}
            </>
          ) : (
            <button
              className="btn btn-primary"
              onClick={handleDirectPrint}
              disabled={busy || targetPhotos.length === 0}
            >
              <Printer size={15} />
              调用本地打印机打印
              {printPlanSummary ? `（${printPlanSummary.sheetCount} 页）` : ''}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
