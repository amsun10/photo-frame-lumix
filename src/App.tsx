import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FolderOpen,
  LayoutGrid,
  PanelLeft,
  PanelRight,
  Printer,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  UploadCloud,
} from 'lucide-react';
import { CanvasStage } from './components/CanvasStage';
import { ExportModal, type ModalTab } from './components/ExportModal';
import { Filmstrip } from './components/Filmstrip';
import { Inspector } from './components/Inspector';
import { LeftPanel } from './components/LeftPanel';
import { DEFAULT_SETTINGS } from './constants/papers';
import type {
  BackdropId,
  CropState,
  ExportOptions,
  FrameSettings,
  PhotoItem,
  SavedPreset,
} from './types';
import { resolveEffectiveSettings } from './utils/frameRenderer';
import {
  createDemoPhoto,
  extractFilesFromDataTransfer,
  isSupportedImageFile,
  loadPhotoFile,
} from './utils/photoLoader';
import {
  createPresetSnapshot,
  loadUserPresets,
  saveUserPresets,
} from './utils/presetStorage';

const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  mode: 'print',
  printDpi: 300,
  digitalLongEdge: 'original',
  format: 'image/jpeg',
  quality: 0.95,
  includePaperSuffix: true,
};

const BACKDROPS: Array<{ id: BackdropId; label: string; color: string }> = [
  { id: 'dark', label: '暗房黑灰背景', color: '#141519' },
  { id: 'gray', label: '中立灰背景', color: '#6f7278' },
  { id: 'light', label: '浅白背景（便于检查黑框）', color: '#ececef' },
];

export const App: React.FC = () => {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [globalSettings, setGlobalSettings] = useState<FrameSettings>(DEFAULT_SETTINGS);
  const [editScope, setEditScope] = useState<'global' | 'single'>('global');
  const [backdrop, setBackdrop] = useState<BackdropId>('dark');
  const [exportOptions, setExportOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [exportOpen, setExportOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<ModalTab>('export');
  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 1024 : true
  );
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 1024 : true
  );
  const [dragging, setDragging] = useState(false);
  const [userPresets, setUserPresets] = useState<SavedPreset[]>(() => loadUserPresets());
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const photosRef = useRef<PhotoItem[]>([]);

  photosRef.current = photos;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Load initial demo photo once so visitors immediately see the 3:2 -> 4/5/6-inch studio
  useEffect(() => {
    let cancelled = false;
    createDemoPhoto()
      .then((demo) => {
        if (cancelled) {
          URL.revokeObjectURL(demo.objectUrl);
          return;
        }
        setPhotos((prev) => (prev.length === 0 ? [demo] : prev));
        setActiveId((prev) => prev ?? demo.id);
      })
      .catch(() => {
        // Silently remain on empty state if procedural demo fails
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Cleanup object URLs when app unmounts
  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.objectUrl));
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const activePhoto = useMemo(
    () => photos.find((p) => p.id === activeId) ?? photos[0] ?? null,
    [photos, activeId]
  );

  const effectiveSettings = useMemo(() => {
    if (!activePhoto) return globalSettings;
    return resolveEffectiveSettings(globalSettings, activePhoto);
  }, [globalSettings, activePhoto]);

  const hasSingleOverride = Boolean(activePhoto && Object.keys(activePhoto.override).length > 0);

  const importFiles = useCallback(
    async (files: File[]) => {
      const supported = files.filter(isSupportedImageFile);
      if (supported.length === 0) {
        showToast('未检测到支持的 JPG / PNG / WebP 图片');
        return;
      }

      const loaded: PhotoItem[] = [];
      for (const file of supported) {
        try {
          loaded.push(await loadPhotoFile(file));
        } catch {
          // Skip unreadable file cleanly
        }
      }

      if (loaded.length === 0) {
        showToast('图片解析失败，请确认文件未损坏');
        return;
      }

      setPhotos((prev) => {
        // Automatically replace untouched demo sample when importing real photos
        const onlyDemo = prev.length === 1 && prev[0].id === 'demo-lumix-3x2';
        if (onlyDemo) {
          URL.revokeObjectURL(prev[0].objectUrl);
          return loaded;
        }
        return [...prev, ...loaded];
      });
      setActiveId(loaded[0].id);
      showToast(`已导入 ${loaded.length} 张照片`);
    },
    [showToast]
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) {
      void importFiles(files);
    }
    e.target.value = '';
  };

  const handleLoadDemo = async () => {
    try {
      const demo = await createDemoPhoto();
      setPhotos((prev) => {
        if (prev.some((p) => p.id === demo.id)) return prev;
        return [...prev, demo];
      });
      setActiveId(demo.id);
    } catch {
      showToast('样张加载失败');
    }
  };

  const handleRemovePhoto = useCallback((id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.objectUrl);
      const next = prev.filter((p) => p.id !== id);
      setActiveId((curr) => {
        if (curr !== id) return curr;
        return next[0]?.id ?? null;
      });
      return next;
    });
  }, []);

  const handlePatchSettings = useCallback(
    (patch: Partial<FrameSettings>) => {
      if (editScope === 'single' && activePhoto) {
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === activePhoto.id ? { ...p, override: { ...p.override, ...patch } } : p
          )
        );
      } else {
        setGlobalSettings((prev) => ({ ...prev, ...patch }));
      }
    },
    [editScope, activePhoto]
  );

  const handleClearSingleOverride = useCallback(() => {
    if (!activePhoto) return;
    setPhotos((prev) =>
      prev.map((p) => (p.id === activePhoto.id ? { ...p, override: {} } : p))
    );
    showToast('已恢复跟随全局默认设置');
  }, [activePhoto, showToast]);

  const handleSyncCurrentToAll = useCallback(() => {
    if (!activePhoto) return;
    const merged = resolveEffectiveSettings(globalSettings, activePhoto);
    setGlobalSettings(merged);
    setPhotos((prev) => prev.map((p) => ({ ...p, override: {} })));
    setEditScope('global');
    showToast(`已将当前样式同步至全部 ${photos.length} 张照片`);
  }, [activePhoto, globalSettings, photos.length, showToast]);

  const handleCropChange = useCallback(
    (crop: CropState) => {
      if (!activePhoto) return;
      setPhotos((prev) =>
        prev.map((p) => (p.id === activePhoto.id ? { ...p, crop } : p))
      );
    },
    [activePhoto]
  );

  const handleResetCrop = useCallback(() => {
    if (!activePhoto) return;
    setPhotos((prev) =>
      prev.map((p) =>
        p.id === activePhoto.id ? { ...p, crop: { scale: 1, offsetX: 0, offsetY: 0 } } : p
      )
    );
  }, [activePhoto]);

  const handlePatchExif = useCallback(
    (patch: Partial<PhotoItem['exifOverride']>) => {
      if (!activePhoto) return;
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === activePhoto.id
            ? { ...p, exifOverride: { ...p.exifOverride, ...patch } }
            : p
        )
      );
    },
    [activePhoto]
  );

  const handleResetExif = useCallback(() => {
    if (!activePhoto) return;
    setPhotos((prev) =>
      prev.map((p) => (p.id === activePhoto.id ? { ...p, exifOverride: {} } : p))
    );
    showToast('已还原原始 EXIF 文案');
  }, [activePhoto, showToast]);

  const handleSavePreset = useCallback(
    (name: string) => {
      const preset = createPresetSnapshot(name, effectiveSettings);
      setUserPresets((prev) => {
        const next = [preset, ...prev];
        saveUserPresets(next);
        return next;
      });
      showToast(`已保存预设「${preset.name}」`);
    },
    [effectiveSettings, showToast]
  );

  const handleApplyPreset = useCallback(
    (preset: SavedPreset) => {
      handlePatchSettings(preset.settings);
      showToast(`已应用预设「${preset.name}」`);
    },
    [handlePatchSettings, showToast]
  );

  const handleDeletePreset = useCallback(
    (id: string) => {
      setUserPresets((prev) => {
        const next = prev.filter((p) => p.id !== id);
        saveUserPresets(next);
        return next;
      });
      showToast('已删除预设');
    },
    [showToast]
  );

  // Global window drag & drop supporting files and folders
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragging(false);
    };
    const onDrop = async (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragging(false);
      const files = await extractFilesFromDataTransfer(e.dataTransfer);
      void importFiles(files);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [importFiles]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (e.key === 'Escape') {
        setExportOpen(false);
        if (window.innerWidth <= 1024) {
          setLeftOpen(false);
          setRightOpen(false);
        }
        return;
      }
      if (inInput) return;

      if (e.key === 'g' || e.key === 'G') {
        setGlobalSettings((prev) => ({
          ...prev,
          showSafeMarginGuide: !prev.showSafeMarginGuide,
        }));
      } else if (e.key === 'ArrowRight' && photos.length > 1) {
        const idx = photos.findIndex((p) => p.id === activePhoto?.id);
        const next = photos[(idx + 1) % photos.length];
        if (next) setActiveId(next.id);
      } else if (e.key === 'ArrowLeft' && photos.length > 1) {
        const idx = photos.findIndex((p) => p.id === activePhoto?.id);
        const prev = photos[(idx - 1 + photos.length) % photos.length];
        if (prev) setActiveId(prev.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photos, activePhoto]);

  const toggleLeftPanel = () => {
    setLeftOpen((v) => {
      const next = !v;
      if (next && typeof window !== 'undefined' && window.innerWidth <= 1024) {
        setRightOpen(false);
      }
      return next;
    });
  };

  const toggleRightPanel = () => {
    setRightOpen((v) => {
      const next = !v;
      if (next && typeof window !== 'undefined' && window.innerWidth <= 1024) {
        setLeftOpen(false);
      }
      return next;
    });
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <div className="brand-mark">
              <div className="brand-mark-inner" />
            </div>
            <span className="brand-title">LUMIX FRAME</span>
            <span className="brand-sub desktop-wide-only">4 / 5 / 6 寸冲印相框</span>
          </div>
          <button
            className={`btn btn-sm btn-icon desktop-only ${leftOpen ? 'btn-panel-active' : 'btn-ghost'}`}
            onClick={toggleLeftPanel}
            title={leftOpen ? '收起左栏（模板 / 相纸 / 滤镜）' : '展开左栏（模板 / 相纸 / 滤镜）'}
            aria-label={leftOpen ? '收起左栏' : '展开左栏'}
          >
            <PanelLeft size={15} />
          </button>
        </div>

        <div className="topbar-center desktop-only">
          <div className="scope-topbar-wrap">
            <div className="scope-segmented scope-segmented-topbar" role="group" aria-label="编辑作用域">
              <button
                className={`scope-btn ${editScope === 'global' ? 'active' : ''}`}
                onClick={() => setEditScope('global')}
              >
                全局默认{photos.length > 1 ? ` (${photos.length})` : ''}
              </button>
              <button
                className={`scope-btn ${editScope === 'single' ? 'active' : ''}`}
                onClick={() => setEditScope('single')}
                disabled={!activePhoto}
              >
                仅当前照片{hasSingleOverride ? ' •' : ''}
              </button>
            </div>
            {editScope === 'single' && hasSingleOverride && (
              <button
                className="btn btn-sm btn-ghost btn-icon"
                style={{ height: 26, width: 26 }}
                onClick={handleClearSingleOverride}
                title="恢复跟随全局设置"
              >
                <RotateCcw size={12} />
              </button>
            )}
          </div>

          <div className="topbar-divider" />

          <div className="backdrop-switcher" role="group" aria-label="预览背景色">
            {BACKDROPS.map((b) => (
              <button
                key={b.id}
                className={`backdrop-dot-btn ${backdrop === b.id ? 'active' : ''}`}
                title={b.label}
                onClick={() => setBackdrop(b.id)}
              >
                <span className="backdrop-swatch" style={{ background: b.color }} />
              </button>
            ))}
          </div>

          <button
            className={`btn btn-sm ${effectiveSettings.showSafeMarginGuide ? 'btn-toggle-active' : ''}`}
            onClick={() =>
              handlePatchSettings({
                showSafeMarginGuide: !effectiveSettings.showSafeMarginGuide,
              })
            }
            title="显示/隐藏冲印裁切安全线 (快捷键 G)"
          >
            <Scan size={13} />
            安全线
          </button>
        </div>

        <div className="topbar-right">
          <button
            className="btn btn-sm desktop-only"
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderOpen size={14} />
            导入
          </button>
          <button
            className={`btn btn-sm mobile-only ${leftOpen ? 'btn-toggle-active' : ''}`}
            onClick={toggleLeftPanel}
          >
            <LayoutGrid size={14} />
            选择
          </button>
          <button
            className={`btn btn-sm mobile-only ${rightOpen ? 'btn-toggle-active' : ''}`}
            onClick={toggleRightPanel}
          >
            <SlidersHorizontal size={14} />
            精调
          </button>
          <button
            className="btn btn-sm"
            onClick={() => {
              setModalInitialTab('print');
              setExportOpen(true);
            }}
            disabled={photos.length === 0}
            title="调用本地打印机直打 4/5/6 寸或 A4 拼版"
          >
            <Printer size={14} />
            打印
          </button>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => {
              setModalInitialTab('export');
              setExportOpen(true);
            }}
            disabled={photos.length === 0}
          >
            <Download size={14} />
            导出
          </button>
          <button
            className={`btn btn-sm btn-icon desktop-only ${rightOpen ? 'btn-panel-active' : 'btn-ghost'}`}
            onClick={toggleRightPanel}
            title={rightOpen ? '收起右栏（构图 / 样式 / 参数）' : '展开右栏（构图 / 样式 / 参数）'}
            aria-label={rightOpen ? '收起右栏' : '展开右栏'}
          >
            <PanelRight size={15} />
          </button>
        </div>
      </header>

      <div className="workspace">
        <LeftPanel
          open={leftOpen}
          onCloseMobile={() => setLeftOpen(false)}
          photo={activePhoto}
          effectiveSettings={effectiveSettings}
          onPatchSettings={handlePatchSettings}
        />

        <CanvasStage
          photo={activePhoto}
          settings={effectiveSettings}
          backdrop={backdrop}
          onCropChange={handleCropChange}
          onTitleChange={(title) => handlePatchExif({ title })}
          onImportClick={() => fileInputRef.current?.click()}
          onLoadDemo={() => void handleLoadDemo()}
        />

        {(leftOpen || rightOpen) && (
          <div
            className="mobile-scrim mobile-only"
            onClick={() => {
              setLeftOpen(false);
              setRightOpen(false);
            }}
          />
        )}

        <Inspector
          open={rightOpen}
          onCloseMobile={() => setRightOpen(false)}
          photo={activePhoto}
          effectiveSettings={effectiveSettings}
          editScope={editScope}
          onPatchSettings={handlePatchSettings}
          onCropChange={handleCropChange}
          onResetCrop={handleResetCrop}
          onPatchExif={handlePatchExif}
          onResetExif={handleResetExif}
          userPresets={userPresets}
          onSavePreset={handleSavePreset}
          onApplyPreset={handleApplyPreset}
          onDeletePreset={handleDeletePreset}
          onSyncCurrentToAll={handleSyncCurrentToAll}
          totalPhotos={photos.length}
        />
      </div>

      <Filmstrip
        photos={photos}
        activeId={activePhoto?.id ?? null}
        globalSettings={globalSettings}
        onSelect={setActiveId}
        onRemove={handleRemovePhoto}
        onImportClick={() => fileInputRef.current?.click()}
      />

      <ExportModal
        open={exportOpen}
        initialTab={modalInitialTab}
        onClose={() => setExportOpen(false)}
        photos={photos}
        activePhoto={activePhoto}
        globalSettings={globalSettings}
        options={exportOptions}
        onOptionsChange={setExportOptions}
        onToast={showToast}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onChange={handleFileInputChange}
      />

      {dragging && (
        <div className="drop-overlay">
          <div className="drop-box">
            <UploadCloud size={42} color="#d9382e" />
            <div style={{ fontSize: 16, fontWeight: 600 }}>松开以导入照片或文件夹</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              仅在浏览器本地处理，支持 JPG / PNG / WebP 批量导入
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};

export default App;
