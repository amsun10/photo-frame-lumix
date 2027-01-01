import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, RotateCcw, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { PAPER_ORDER, PAPER_SPECS, TEMPLATE_META } from '../constants/papers';
import type { FilterId, FrameSettings, PaperId, PhotoItem, TemplateId } from '../types';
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
}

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
}) => {
  const [secTemplate, setSecTemplate] = useState(true);
  const [secPaper, setSecPaper] = useState(true);
  const [secFilter, setSecFilter] = useState(true);
  const [showFilterTune, setShowFilterTune] = useState(false);
  const [filterThumbs, setFilterThumbs] = useState<Record<string, string>>({});
  const [lutError, setLutError] = useState<string | null>(null);
  const lutInputRef = useRef<HTMLInputElement>(null);

  const s = effectiveSettings;
  const hasFilterTweaks =
    s.filterId !== 'none' || s.filterGrain > 0 || s.filterVignette > 0;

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
    <aside className={`sidebar sidebar-left ${open ? 'open' : 'collapsed'}`} aria-label="模板、相纸与滤镜">
      <div className="sidebar-header mobile-drawer-header">
        <span className="sidebar-header-title">模板 · 相纸 · 滤镜</span>
        <button className="btn btn-sm btn-ghost" onClick={onCloseMobile} title="收起左栏">
          <X size={15} />
        </button>
      </div>

      <div className="sidebar-body">
        {/* 1. Templates */}
        <section className="accordion-section">
          <button
            type="button"
            className="accordion-trigger"
            onClick={() => setSecTemplate((v) => !v)}
          >
            <span className="accordion-title">
              {secTemplate ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              相框模板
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
            </div>
          )}
        </section>

        {/* 2. Target Paper */}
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

              {/* Auto-expand fine-tuning sliders when a filter or grain/vignette is active */}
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
