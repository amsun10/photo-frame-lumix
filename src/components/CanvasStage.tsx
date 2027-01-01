import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, FolderOpen, ImagePlus, Sparkles } from 'lucide-react';
import { formatRatioName, getPaperLabel } from '../constants/papers';
import type { BackdropId, CropState, FrameSettings, PhotoItem } from '../types';
import { hasActiveFilter } from '../utils/filterEngine';
import {
  ensureFontsLoaded,
  preloadCustomLogo,
  renderFramedPhoto,
  type TitleOverlayInfo,
} from '../utils/frameRenderer';
import { computeFrameLayout } from '../utils/layoutEngine';

interface CanvasStageProps {
  photo: PhotoItem | null;
  settings: FrameSettings;
  backdrop: BackdropId;
  onCropChange: (crop: CropState) => void;
  onTitleChange: (title: string) => void;
  onImportClick: () => void;
  onLoadDemo: () => void;
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  photo,
  settings,
  backdrop,
  onCropChange,
  onTitleChange,
  onImportClick,
  onLoadDemo,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [boxSize, setBoxSize] = useState({ w: 800, h: 600 });
  const [logoReadyTick, setLogoReadyTick] = useState(0);
  const [comparingOriginal, setComparingOriginal] = useState(false);
  const [titleZone, setTitleZone] = useState<TitleOverlayInfo | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const titleBackupRef = useRef('');

  const dragRef = useRef<{
    startX: number;
    startY: number;
    originOx: number;
    originOy: number;
    active: boolean;
  }>({ startX: 0, startY: 0, originOx: 0, originOy: 0, active: false });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setBoxSize({
          w: Math.max(200, rect.width - 48),
          h: Math.max(160, rect.height - 32),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    const tasks: Promise<unknown>[] = [ensureFontsLoaded()];
    if (settings.customLogoDataUrl) {
      tasks.push(preloadCustomLogo(settings.customLogoDataUrl));
    }
    void Promise.allSettled(tasks).then(() => {
      if (alive) setLogoReadyTick((t) => t + 1);
    });
    return () => {
      alive = false;
    };
  }, [settings.fontStyle, settings.customLogoDataUrl]);

  const previewLayout = useMemo(() => {
    if (!photo) return null;
    const maxSide = Math.min(2000, Math.max(960, Math.round(Math.max(boxSize.w, boxSize.h) * (window.devicePixelRatio || 1))));
    return computeFrameLayout(photo.naturalWidth, photo.naturalHeight, settings, photo.crop, {
      kind: 'preview',
      maxSide,
    });
  }, [photo, settings, boxSize.w, boxSize.h]);

  const print300Layout = useMemo(() => {
    if (!photo) return null;
    return computeFrameLayout(photo.naturalWidth, photo.naturalHeight, settings, photo.crop, {
      kind: 'export',
      options: {
        mode: 'print',
        printDpi: 300,
        digitalLongEdge: 'original',
        format: 'image/jpeg',
        quality: 0.95,
        includePaperSuffix: true,
      },
    });
  }, [photo, settings]);

  const filterActive = useMemo(
    () =>
      hasActiveFilter({
        filterId: settings.filterId,
        intensity: settings.filterIntensity,
        grain: settings.filterGrain,
        vignette: settings.filterVignette,
        customLutId: settings.customLutId,
      }),
    [
      settings.filterId,
      settings.filterIntensity,
      settings.filterGrain,
      settings.filterVignette,
      settings.customLutId,
    ]
  );

  useEffect(() => {
    setEditingTitle(false);
  }, [photo?.id, settings.template]);

  useEffect(() => {
    if (editingTitle) {
      requestAnimationFrame(() => {
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      });
    }
  }, [editingTitle]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !photo || !previewLayout) {
      setTitleZone(null);
      return;
    }
    canvas.width = previewLayout.canvasW;
    canvas.height = previewLayout.canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const zone = renderFramedPhoto(ctx, photo, settings, previewLayout, {
      showGuides: settings.showSafeMarginGuide,
      bypassFilter: comparingOriginal,
      hideTitleForInlineEdit: editingTitle,
    });
    setTitleZone(zone);
  }, [photo, settings, previewLayout, logoReadyTick, comparingOriginal, editingTitle]);

  // Fit CSS dimensions tightly inside viewport without distorting aspect ratio
  const displayStyle = useMemo(() => {
    if (!previewLayout) return undefined;
    const ratio = previewLayout.canvasW / previewLayout.canvasH;
    const availW = Math.max(120, boxSize.w);
    const availH = Math.max(120, boxSize.h);
    let w = availW;
    let h = w / ratio;
    if (h > availH) {
      h = availH;
      w = h * ratio;
    }
    return {
      width: `${Math.round(w)}px`,
      height: `${Math.round(h)}px`,
    };
  }, [previewLayout, boxSize.w, boxSize.h]);

  const canPan = Boolean(
    photo &&
      previewLayout &&
      (settings.fitMode === 'cover' || photo.crop.scale > 1.005 || previewLayout.cropRatioPercent > 0.2)
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canPan || !photo) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originOx: photo.crop.offsetX,
      originOy: photo.crop.offsetY,
      active: true,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || !photo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - dragRef.current.startX) / Math.max(60, rect.width * 0.4);
    const dy = (e.clientY - dragRef.current.startY) / Math.max(60, rect.height * 0.4);
    onCropChange({
      ...photo.crop,
      offsetX: Math.max(-1, Math.min(1, dragRef.current.originOx + dx)),
      offsetY: Math.max(-1, Math.min(1, dragRef.current.originOy + dy)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!photo) return;
    if (!e.ctrlKey && !e.metaKey && settings.fitMode === 'contain' && photo.crop.scale <= 1.001) {
      return;
    }
    e.preventDefault();
    const nextScale = Math.max(1, Math.min(4, photo.crop.scale - e.deltaY * 0.002));
    onCropChange({
      ...photo.crop,
      scale: Number(nextScale.toFixed(2)),
    });
  };

  const cssWidth = displayStyle ? parseFloat(displayStyle.width) : 0;
  const cssScale = previewLayout && cssWidth > 0 ? cssWidth / previewLayout.canvasW : 1;
  const currentTitleValue = photo?.exifOverride.title ?? '';

  const startInlineTitleEdit = () => {
    if (!photo) return;
    titleBackupRef.current = currentTitleValue;
    setEditingTitle(true);
  };

  const commitInlineTitle = () => {
    setEditingTitle(false);
  };

  const cancelInlineTitle = () => {
    onTitleChange(titleBackupRef.current);
    setEditingTitle(false);
  };

  return (
    <main className={`stage-container backdrop-${backdrop}`}>
      <div className="stage-viewport" ref={viewportRef}>
        {photo && previewLayout ? (
          <div className="stage-canvas-wrap" style={displayStyle}>
            <canvas
              ref={canvasRef}
              className={`stage-canvas ${canPan ? 'pannable' : ''}`}
              style={displayStyle}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              title={canPan ? '拖动微调构图位置' : '无裁切完整适配'}
            />
            {titleZone && !editingTitle && (
              <button
                type="button"
                className={`inline-title-hitbox ${titleZone.isDarkBg ? 'on-dark' : 'on-light'}`}
                style={{
                  left: `${(titleZone.x / previewLayout.canvasW) * 100}%`,
                  top: `${(titleZone.y / previewLayout.canvasH) * 100}%`,
                  width: `${(titleZone.w / previewLayout.canvasW) * 100}%`,
                  height: `${(titleZone.h / previewLayout.canvasH) * 100}%`,
                }}
                onClick={startInlineTitleEdit}
                title="点击直接修改标题"
                aria-label="点击直接修改标题"
              />
            )}
            {titleZone && editingTitle && (
              <input
                ref={titleInputRef}
                type="text"
                className={`inline-title-input ${titleZone.isDarkBg ? 'on-dark' : 'on-light'}`}
                style={{
                  left: `${(titleZone.x / previewLayout.canvasW) * 100}%`,
                  top: `${(titleZone.y / previewLayout.canvasH) * 100}%`,
                  width: `${(titleZone.w / previewLayout.canvasW) * 100}%`,
                  height: `${(titleZone.h / previewLayout.canvasH) * 100}%`,
                  fontSize: `${Math.max(12, titleZone.fontSize * cssScale)}px`,
                  fontFamily: titleZone.fontFamily,
                  color: titleZone.color,
                  letterSpacing: `${titleZone.letterSpacingEm}em`,
                  backgroundColor: settings.bgColor || '#FFFFFF',
                }}
                placeholder="输入标题…"
                value={currentTitleValue}
                onChange={(e) => onTitleChange(e.target.value)}
                onBlur={commitInlineTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitInlineTitle();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cancelInlineTitle();
                  }
                }}
              />
            )}
            {filterActive && (
              <button
                type="button"
                className={`compare-pill ${comparingOriginal ? 'active' : ''}`}
                onPointerDown={() => setComparingOriginal(true)}
                onPointerUp={() => setComparingOriginal(false)}
                onPointerLeave={() => setComparingOriginal(false)}
                onPointerCancel={() => setComparingOriginal(false)}
                title="按住临时查看未套用滤镜的原片"
              >
                <Eye size={13} />
                {comparingOriginal ? '原片对比中' : '按住对比原片'}
              </button>
            )}
          </div>
        ) : (
          <div className="empty-stage">
            <div className="empty-icon">
              <ImagePlus size={22} />
            </div>
            <h2 className="empty-title">拖入照片或文件夹开始排版</h2>
            <p className="empty-desc">
              支持 JPG / PNG / WebP，全程浏览器本地处理、零上传。自动读取 Lumix 与主流微单 EXIF
              参数，精准适配 4 / 5 / 6 寸冲印相纸。
            </p>
            <div className="empty-actions">
              <button className="btn btn-primary" onClick={onImportClick}>
                <FolderOpen size={15} />
                选择照片
              </button>
              <button className="btn" onClick={onLoadDemo}>
                <Sparkles size={15} />
                加载 3:2 样张体验
              </button>
            </div>
          </div>
        )}
      </div>

      {photo && print300Layout && (
        <div className="stage-meta">
          <span className="stage-meta-item">
            <strong>{getPaperLabel(settings)}</strong>
            {print300Layout.hasPaperSpec && (
              <span>
                {Math.round(print300Layout.paperWmm)}×{Math.round(print300Layout.paperHmm)}mm ·{' '}
                {print300Layout.isLandscape ? '横' : '竖'}
              </span>
            )}
          </span>
          <span className="stage-meta-dot" />
          <span className="stage-meta-item">
            300 DPI: {print300Layout.canvasW}×{print300Layout.canvasH} px
          </span>
          <span className="stage-meta-dot" />
          <span className="stage-meta-item">
            原片 {photo.naturalWidth}×{photo.naturalHeight} ({formatRatioName(photo.naturalWidth, photo.naturalHeight)})
          </span>
          <span className="stage-meta-dot" />
          <span className="stage-meta-item">
            {print300Layout.cropRatioPercent > 0.2 ? (
              <span className={print300Layout.cropRatioPercent <= 3.5 ? 'badge-ok' : 'badge-warn'}>
                {print300Layout.cropRatioPercent <= 3.5
                  ? `微裁 ${print300Layout.cropRatioPercent}% 锁定等宽`
                  : `已裁切 ${print300Layout.cropRatioPercent}%`}
              </span>
            ) : (
              <span className="badge-ok">无裁切完整保留</span>
            )}
          </span>
          {print300Layout.maximizePlacement && (
            <>
              <span className="stage-meta-dot" />
              <span className="stage-meta-item">
                {print300Layout.maximizePlacement === 'overlay'
                  ? '照片内悬浮底条'
                  : print300Layout.maximizePlacement === 'side'
                    ? '右侧竖排边条'
                    : '底部余量栏'}
              </span>
            </>
          )}
          {canPan && <span className="stage-hint">· 可直接在画布上拖动构图</span>}
        </div>
      )}
    </main>
  );
};
