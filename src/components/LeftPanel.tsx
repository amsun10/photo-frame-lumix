import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, RotateCcw, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { PAPER_ORDER, PAPER_SPECS, TEMPLATE_META } from '../constants/papers';
import type {
  CropState,
  FilterId,
  FrameSettings,
  OverlayStyleId,
  PaperId,
  PhotoItem,
  TemplateId,
} from '../types';
import {
  FILTER_PRESETS,
  generateFilterThumbnails,
  getCubeLut,
  parseCubeLut,
  registerCubeLut,
  removeCubeLut,
} from '../utils/filterEngine';

interface LeftPanelProps {
  open: boolean;
  onCloseMobile: () => void;
  photo: PhotoItem | null;
  effectiveSettings: FrameSettings;
  onPatchSettings: (patch: Partial<FrameSettings>) => void;
  onCropChange: (crop: CropState) => void;
  onResetCrop: () => void;
}

const Switch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  sub?: string;
}> = ({ checked, onChange, label, sub }) => (
  <div className="switch-row">
    <div className="switch-label">
      <span>{label}</span>
      {sub && <span className="switch-sub">{sub}</span>}
    </div>
    <button
      type="button"
      className={`switch ${checked ? 'on' : ''}`}
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-knob" />
    </button>
  </div>
);

const TemplatePreview: React.FC<{ id: TemplateId }> = ({ id }) => {
  if (id === 'maximize') {
    return (
      <div className="template-thumb" style={{ padding: '4px' }}>
        <div
          className="template-thumb-photo"
          style={{
            position: 'relative',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'flex-end',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '26%',
              background: 'linear-gradient(to top, rgba(0,0,0,0.68), transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 3px',
            }}
          >
            <span
              className="mini-line"
              style={{ width: '32%', background: 'rgba(255,255,255,0.9)' }}
            />
            <span
              className="mini-line"
              style={{ width: '34%', background: 'rgba(255,255,255,0.72)' }}
            />
          </div>
        </div>
      </div>
    );
  }
  if (id === 'matte') {
    return (
      <div className="template-thumb" style={{ padding: '7px' }}>
        <div className="template-thumb-photo" />
      </div>
    );
  }
  if (id === 'gallery') {
    return (
      <div className="template-thumb">
        <div className="template-thumb-photo" />
        <div className="template-thumb-bar center">
          <span className="mini-line" style={{ width: '42%' }} />
          <span className="mini-line soft" style={{ width: '62%' }} />
        </div>
      </div>
    );
  }
  if (id === 'polaroid') {
    return (
      <div className="template-thumb">
        <div className="template-thumb-photo" />
        <div className="template-thumb-bar polaroid">
          <span className="mini-line" style={{ width: '50%' }} />
          <span className="mini-line soft" style={{ width: '34%' }} />
        </div>
      </div>
    );
  }
  return (
    <div className="template-thumb">
      <div className="template-thumb-photo" />
      <div className="template-thumb-bar">
        <span className="mini-line" style={{ width: '34%' }} />
        <span className="mini-line soft" style={{ width: '38%' }} />
      </div>
    </div>
  );
};

export const LeftPanel: React.FC<LeftPanelProps> = ({
  open,
  onCloseMobile,
  photo,
  effectiveSettings,
  onPatchSettings,
  onCropChange,
  onResetCrop,
}) => {
  const [secTemplate, setSecTemplate] = useState(true);
  const [secPaper, setSecPaper] = useState(true);
  const [secFilter, setSecFilter] = useState(true);
  const [showMoreCompose, setShowMoreCompose] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [showFilterTune, setShowFilterTune] = useState(false);
  const [filterThumbs, setFilterThumbs] = useState<Record<string, string>>({});
  const [lutError, setLutError] = useState<string | null>(null);
  const lutInputRef = useRef<HTMLInputElement>(null);

  const s = effectiveSettings;
  const hasFilterTweaks =
    s.filterId !== 'none' || s.filterGrain > 0 || s.filterVignette > 0;
  const hasCropTweaks = Boolean(
    photo && (photo.crop.scale > 1 || photo.crop.offsetX !== 0 || photo.crop.offsetY !== 0)
  );

  useEffect(() => {
    if (!open || !photo) return;
    const thumbs = generateFilterThumbnails(photo.image, s.customLutId, 116);
    setFilterThumbs(thumbs);
  }, [open, photo?.id, photo?.image, s.customLutId]);

  const activeCubeLut = useMemo(() => getCubeLut(s.customLutId), [s.customLutId]);

  const handleSelectFilterPreset = (id: FilterId) => {
    if (id === 'cube') {
      onPatchSettings({ filterId: 'cube', filterIntensity: 100 });
      return;
    }
    const meta = FILTER_PRESETS.find((f) => f.id === id);
    if (!meta) return;
    onPatchSettings({
      filterId: id,
      filterIntensity: 100,
      filterGrain: meta.defaultGrain,
      filterVignette: meta.defaultVignette,
    });
  };

  const handleCubeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLutError(null);
    try {
      const text = await file.text();
      const lut = parseCubeLut(text, file.name);
      if (s.customLutId) {
        removeCubeLut(s.customLutId);
      }
      registerCubeLut(lut);
      onPatchSettings({
        filterId: 'cube',
        customLutId: lut.id,
        customLutName: lut.title || file.name,
        filterIntensity: 100,
      });
    } catch (err) {
      setLutError(err instanceof Error ? err.message : '无法解析 .cube 文件');
    }
  };

  const handleRemoveCube = () => {
    removeCubeLut(s.customLutId);
    onPatchSettings({
      filterId: s.filterId === 'cube' ? 'none' : s.filterId,
      customLutId: null,
      customLutName: '',
    });
  };

  return (
    <aside
      className={`sidebar sidebar-left ${open ? 'open' : 'collapsed'}`}
      aria-label="模板构图、相纸与滤镜"
    >
      <div className="sidebar-header mobile-drawer-header">
        <span className="sidebar-header-title">模板构图 · 相纸 · 滤镜</span>
        <button className="btn btn-sm btn-ghost" onClick={onCloseMobile} title="收起左栏">
          <X size={15} />
        </button>
      </div>

      <div className="sidebar-body">
        {/* 1. Templates + Composition (merged) */}
        <section className="accordion-section">
          <button
            type="button"
            className="accordion-trigger"
            onClick={() => setSecTemplate((v) => !v)}
          >
            <span className="accordion-title">
              {secTemplate ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              模板与构图
            </span>
            <span className="accordion-meta">
              {TEMPLATE_META.find((t) => t.id === s.template)?.name}
            </span>
          </button>

          {secTemplate && (
            <div className="accordion-content">
              <div className="template-grid">
                {TEMPLATE_META.map((tpl) => (
                  <button
                    key={tpl.id}
                    className={`template-card ${tpl.id === 'maximize' ? 'template-card-wide' : ''} ${
                      s.template === tpl.id ? 'active' : ''
                    }`}
                    onClick={() => onPatchSettings({ template: tpl.id })}
                  >
                    <TemplatePreview id={tpl.id} />
                    <div className="template-copy">
                      <div className="template-name">{tpl.name}</div>
                      <div className="template-desc">{tpl.desc}</div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Primary Composition Controls (always visible right beneath templates) */}
              <div className="compose-block">
                <div className="segmented">
                  <button
                    className={`seg-btn ${s.fitMode === 'contain' ? 'active' : ''}`}
                    onClick={() => onPatchSettings({ fitMode: 'contain' })}
                  >
                    完整保留（无裁切）
                  </button>
                  <button
                    className={`seg-btn ${s.fitMode === 'cover' ? 'active' : ''}`}
                    onClick={() => onPatchSettings({ fitMode: 'cover' })}
                  >
                    填充裁切
                  </button>
                </div>

                <div className="control-row">
                  <div className="control-label-row">
                    <span>外留白边距</span>
                    <span className="control-value">{s.paddingPercent.toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={14}
                    step={0.2}
                    value={s.paddingPercent}
                    onChange={(e) => onPatchSettings({ paddingPercent: Number(e.target.value) })}
                  />
                </div>

                {s.template !== 'matte' && (
                  <div className="control-row">
                    <div className="control-label-row">
                      <span>{s.template === 'maximize' ? '文字条高度比例' : '底栏高度比例'}</span>
                      <span className="control-value">{Math.round(s.barHeightScale * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.6}
                      step={0.05}
                      value={s.barHeightScale}
                      onChange={(e) => onPatchSettings({ barHeightScale: Number(e.target.value) })}
                    />
                  </div>
                )}

                {s.template === 'maximize' && (
                  <div className="field-item">
                    <label>悬浮文字底衬</label>
                    <div className="segmented">
                      {(
                        [
                          ['gradient', '柔和渐变'],
                          ['transparent', '纯透明'],
                          ['frosted', '半透明条'],
                        ] as Array<[OverlayStyleId, string]>
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          className={`seg-btn ${s.overlayStyle === val ? 'active' : ''}`}
                          onClick={() => onPatchSettings({ overlayStyle: val })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Secondary Composition Tweaks (collapsible to keep sidebar concise) */}
                <div className="filter-tune-head">
                  <button
                    type="button"
                    className="filter-tune-toggle"
                    onClick={() => setShowMoreCompose((v) => !v)}
                  >
                    {showMoreCompose ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    更多构图微调
                  </button>
                  {hasCropTweaks && (
                    <button
                      className="btn btn-sm btn-ghost"
                      style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                      onClick={onResetCrop}
                    >
                      <RotateCcw size={10} />
                      重置
                    </button>
                  )}
                </div>

                {showMoreCompose && (
                  <div className="filter-tune-body">
                    {photo && (
                      <div className="control-row">
                        <div className="control-label-row">
                          <span>画面缩放（可拖动画布平移）</span>
                          <span className="control-value">{photo.crop.scale.toFixed(2)}×</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={3}
                          step={0.02}
                          value={photo.crop.scale}
                          onChange={(e) =>
                            onCropChange({ ...photo.crop, scale: Number(e.target.value) })
                          }
                        />
                      </div>
                    )}
                    {s.template === 'maximize' && (
                      <Switch
                        checked={s.allowMicroCrop}
                        onChange={(v) => onPatchSettings({ allowMicroCrop: v })}
                        label="微幅裁切锁定四边等宽"
                        sub="比例差 ≤3% 时微裁 1%~2%"
                      />
                    )}
                    {!photo && s.template !== 'maximize' && (
                      <div className="filter-note">导入照片后可调整画面缩放与平移。</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 2. Target Paper + Print Safe Margin */}
        <section className="accordion-section">
          <button
            type="button"
            className="accordion-trigger"
            onClick={() => setSecPaper((v) => !v)}
          >
            <span className="accordion-title">
              {secPaper ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              目标相纸
            </span>
            <span className="accordion-meta">
              {s.paperId === 'free'
                ? '自由画幅'
                : s.paperId === 'custom'
                  ? `${Math.round(Math.min(s.customWidthMm, s.customHeightMm))}×${Math.round(Math.max(s.customWidthMm, s.customHeightMm))}mm`
                  : PAPER_SPECS[s.paperId].shortLabel}
            </span>
          </button>

          {secPaper && (
            <div className="accordion-content">
              <div className="paper-grid">
                {PAPER_ORDER.slice(0, 3).map((pid) => {
                  const spec = PAPER_SPECS[pid as '4inch' | '5inch' | '6inch'];
                  return (
                    <button
                      key={pid}
                      className={`paper-btn ${s.paperId === pid ? 'active' : ''}`}
                      onClick={() => onPatchSettings({ paperId: pid as PaperId })}
                    >
                      <span className="paper-btn-title">{spec.shortLabel}</span>
                      <span className="paper-btn-sub">
                        {spec.widthMm}×{spec.heightMm}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="paper-grid-bottom">
                <button
                  className={`paper-btn ${s.paperId === 'custom' ? 'active' : ''}`}
                  onClick={() => onPatchSettings({ paperId: 'custom' })}
                >
                  <span className="paper-btn-title">自定义 mm</span>
                  <span className="paper-btn-sub">任意尺寸</span>
                </button>
                <button
                  className={`paper-btn ${s.paperId === 'free' ? 'active' : ''}`}
                  onClick={() => onPatchSettings({ paperId: 'free' })}
                >
                  <span className="paper-btn-title">自由画幅</span>
                  <span className="paper-btn-sub">贴合原片</span>
                </button>
              </div>
              {s.paperId === 'custom' && (
                <div className="field-grid">
                  <div className="field-item">
                    <label>短边 (mm)</label>
                    <input
                      className="input"
                      type="number"
                      min={20}
                      max={1200}
                      value={s.customWidthMm}
                      onChange={(e) =>
                        onPatchSettings({ customWidthMm: Number(e.target.value) || 102 })
                      }
                    />
                  </div>
                  <div className="field-item">
                    <label>长边 (mm)</label>
                    <input
                      className="input"
                      type="number"
                      min={20}
                      max={1200}
                      value={s.customHeightMm}
                      onChange={(e) =>
                        onPatchSettings({ customHeightMm: Number(e.target.value) || 152 })
                      }
                    />
                  </div>
                </div>
              )}

              {/* Print Safe Margin (grouped naturally under Target Paper, collapsed by default) */}
              <div className="filter-tune-head">
                <button
                  type="button"
                  className="filter-tune-toggle"
                  onClick={() => setShowSafeZone((v) => !v)}
                >
                  {showSafeZone ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  冲印防吃边（安全区 {s.safeMarginMm.toFixed(1)}mm）
                </button>
              </div>

              {showSafeZone && (
                <div className="filter-tune-body">
                  <Switch
                    checked={s.enforceSafeMargin}
                    onChange={(v) => onPatchSettings({ enforceSafeMargin: v })}
                    label="内容自动避开裁切区"
                    sub="防止冲印店切掉底栏文字或细白边"
                  />
                  <Switch
                    checked={s.showSafeMarginGuide}
                    onChange={(v) => onPatchSettings({ showSafeMarginGuide: v })}
                    label="预览显示安全辅助线"
                    sub="导出与打印成品不含辅助线"
                  />
                  <div className="control-row">
                    <div className="control-label-row">
                      <span>安全边距宽度</span>
                      <span className="control-value">{s.safeMarginMm.toFixed(1)} mm</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={0.5}
                      value={s.safeMarginMm}
                      onChange={(e) => onPatchSettings({ safeMarginMm: Number(e.target.value) })}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 3. Polaroid / Film Filters */}
        <section className="accordion-section">
          <button
            type="button"
            className="accordion-trigger"
            onClick={() => setSecFilter((v) => !v)}
          >
            <span className="accordion-title">
              {secFilter ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              拍立得与胶片滤镜
            </span>
            <span className="accordion-meta">
              {s.filterId === 'cube'
                ? 'LUT'
                : FILTER_PRESETS.find((f) => f.id === s.filterId)?.name ?? '原片'}
            </span>
          </button>

          {secFilter && (
            <div className="accordion-content">
              {s.template === 'polaroid' && (
                <div className="polaroid-filter-banner">
                  <Sparkles size={12} />
                  <span>推荐搭配 SX-70 / 600 / Instax</span>
                </div>
              )}

              <div className="filter-grid filter-grid-compact">
                {FILTER_PRESETS.map((fp) => {
                  const thumb = filterThumbs[fp.id];
                  const isActive = s.filterId === fp.id;
                  return (
                    <button
                      key={fp.id}
                      className={`filter-card ${isActive ? 'active' : ''}`}
                      onClick={() => handleSelectFilterPreset(fp.id)}
                      title={fp.desc}
                    >
                      <div
                        className="filter-thumb"
                        style={thumb ? undefined : { background: fp.swatch }}
                      >
                        {thumb && <img src={thumb} alt={fp.name} />}
                      </div>
                      <div className="filter-name">{fp.name}</div>
                    </button>
                  );
                })}

                {activeCubeLut && (
                  <button
                    className={`filter-card ${s.filterId === 'cube' ? 'active' : ''}`}
                    onClick={() => handleSelectFilterPreset('cube')}
                    title={activeCubeLut.title}
                  >
                    <div
                      className="filter-thumb"
                      style={
                        filterThumbs.cube
                          ? undefined
                          : { background: 'linear-gradient(135deg, #2b2d42, #d9382e)' }
                      }
                    >
                      {filterThumbs.cube && <img src={filterThumbs.cube} alt={activeCubeLut.title} />}
                    </div>
                    <div className="filter-name">自定义 LUT</div>
                  </button>
                )}
              </div>

              <div className="filter-tune-head">
                <button
                  type="button"
                  className="filter-tune-toggle"
                  onClick={() => setShowFilterTune((v) => !v)}
                >
                  {showFilterTune || hasFilterTweaks ? (
                    <ChevronDown size={12} />
                  ) : (
                    <ChevronRight size={12} />
                  )}
                  微调与 .cube 导入
                </button>
                {hasFilterTweaks && (
                  <button
                    className="btn btn-sm btn-ghost"
                    style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                    onClick={() =>
                      onPatchSettings({
                        filterId: 'none',
                        filterIntensity: 100,
                        filterGrain: 0,
                        filterVignette: 0,
                      })
                    }
                  >
                    <RotateCcw size={10} />
                    原片
                  </button>
                )}
              </div>

              {(showFilterTune || hasFilterTweaks) && (
                <div className="filter-tune-body">
                  <div className="control-row">
                    <div className="control-label-row">
                      <span>滤镜强度</span>
                      <span className="control-value">{s.filterIntensity}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      disabled={s.filterId === 'none'}
                      value={s.filterIntensity}
                      onChange={(e) => onPatchSettings({ filterIntensity: Number(e.target.value) })}
                    />
                  </div>
                  <div className="control-row">
                    <div className="control-label-row">
                      <span>胶片颗粒</span>
                      <span className="control-value">{s.filterGrain}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={s.filterGrain}
                      onChange={(e) => onPatchSettings({ filterGrain: Number(e.target.value) })}
                    />
                  </div>
                  <div className="control-row">
                    <div className="control-label-row">
                      <span>柔和暗角</span>
                      <span className="control-value">{s.filterVignette}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={s.filterVignette}
                      onChange={(e) => onPatchSettings({ filterVignette: Number(e.target.value) })}
                    />
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                    <button
                      className="btn btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => lutInputRef.current?.click()}
                    >
                      <Upload size={12} />
                      {activeCubeLut ? '更换 .cube LUT' : '导入 .cube LUT'}
                    </button>
                    {activeCubeLut && (
                      <button className="btn btn-sm btn-ghost" onClick={handleRemoveCube}>
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                  {lutError && <div className="filter-error">{lutError}</div>}
                </div>
              )}

              <input
                ref={lutInputRef}
                type="file"
                accept=".cube,text/plain"
                hidden
                onChange={(e) => void handleCubeUpload(e)}
              />
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};
