import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  LayoutGrid,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  FRAME_COLOR_PRESETS,
  PAPER_ORDER,
  PAPER_SPECS,
  TEMPLATE_META,
} from '../constants/papers';
import type {
  BrandLogoId,
  CropState,
  FilterId,
  FontStyleId,
  FrameSettings,
  OverlayStyleId,
  PaperId,
  PhotoItem,
  SavedPreset,
  TemplateId,
} from '../types';
import { BRAND_OPTIONS } from '../utils/brandMarks';
import {
  FILTER_PRESETS,
  generateFilterThumbnails,
  getCubeLut,
  parseCubeLut,
  registerCubeLut,
  removeCubeLut,
} from '../utils/filterEngine';
import { BUILTIN_PRESETS } from '../utils/presetStorage';

type InspectorTab = 'layout' | 'filter' | 'style' | 'caption';

interface InspectorProps {
  open: boolean;
  onClose: () => void;
  photo: PhotoItem | null;
  effectiveSettings: FrameSettings;
  editScope: 'global' | 'single';
  onScopeChange: (scope: 'global' | 'single') => void;
  hasSingleOverride: boolean;
  onClearSingleOverride: () => void;
  onPatchSettings: (patch: Partial<FrameSettings>) => void;
  onCropChange: (crop: CropState) => void;
  onResetCrop: () => void;
  onPatchExif: (patch: Partial<PhotoItem['exifOverride']>) => void;
  onResetExif: () => void;
  userPresets: SavedPreset[];
  onSavePreset: (name: string) => void;
  onApplyPreset: (preset: SavedPreset) => void;
  onDeletePreset: (id: string) => void;
  onSyncCurrentToAll: () => void;
  totalPhotos: number;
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
          style={{ position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'flex-end' }}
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
            <span className="mini-line" style={{ width: '32%', background: 'rgba(255,255,255,0.9)' }} />
            <span className="mini-line" style={{ width: '34%', background: 'rgba(255,255,255,0.72)' }} />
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

export const Inspector: React.FC<InspectorProps> = ({
  open,
  onClose,
  photo,
  effectiveSettings,
  editScope,
  onScopeChange,
  hasSingleOverride,
  onClearSingleOverride,
  onPatchSettings,
  onCropChange,
  onResetCrop,
  onPatchExif,
  onResetExif,
  userPresets,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
  onSyncCurrentToAll,
  totalPhotos,
}) => {
  const [tab, setTab] = useState<InspectorTab>('layout');
  const [presetName, setPresetName] = useState('');
  const [filterThumbs, setFilterThumbs] = useState<Record<string, string>>({});
  const [lutError, setLutError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const lutInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tab !== 'filter' || !photo) return;
    const thumbs = generateFilterThumbnails(photo.image, effectiveSettings.customLutId, 136);
    setFilterThumbs(thumbs);
  }, [tab, photo, effectiveSettings.customLutId]);

  const activeCubeLut = useMemo(
    () => getCubeLut(effectiveSettings.customLutId),
    [effectiveSettings.customLutId]
  );

  const handleSelectFilterPreset = (id: FilterId) => {
    if (id === 'cube') {
      onPatchSettings({ filterId: 'cube', filterIntensity: 100 });
      return;
    }
    const meta = FILTER_PRESETS.find((f) => f.id === id);
    if (!meta) return;
    onPatchSettings({
      filterId: id,
      filterIntensity: id === 'none' ? 100 : 100,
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
      if (effectiveSettings.customLutId) {
        removeCubeLut(effectiveSettings.customLutId);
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
    removeCubeLut(effectiveSettings.customLutId);
    onPatchSettings({
      filterId: effectiveSettings.filterId === 'cube' ? 'none' : effectiveSettings.filterId,
      customLutId: null,
      customLutName: '',
    });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onPatchSettings({
          logoMode: 'custom',
          customLogoDataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSavePresetClick = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setPresetName('');
  };

  const s = effectiveSettings;

  return (
    <aside className={`inspector ${open ? 'open' : ''}`}>
      {/* Scope switch: Global vs Single photo override */}
      <div className="scope-banner">
        <div className="scope-segmented">
          <button
            className={`scope-btn ${editScope === 'global' ? 'active' : ''}`}
            onClick={() => onScopeChange('global')}
          >
            全局默认{totalPhotos > 1 ? ` (${totalPhotos})` : ''}
          </button>
          <button
            className={`scope-btn ${editScope === 'single' ? 'active' : ''}`}
            onClick={() => onScopeChange('single')}
            disabled={!photo}
          >
            仅当前照片{hasSingleOverride ? ' •' : ''}
          </button>
        </div>
        {editScope === 'single' && hasSingleOverride && (
          <button
            className="btn btn-sm btn-ghost"
            onClick={onClearSingleOverride}
            title="恢复跟随全局设置"
          >
            <RotateCcw size={12} />
          </button>
        )}
        <button className="btn btn-sm btn-ghost mobile-only" onClick={onClose} title="收起面板">
          <X size={15} />
        </button>
      </div>

      {/* Tabs */}
      <div className="inspector-tabs inspector-tabs-4">
        <button
          className={`tab-btn ${tab === 'layout' ? 'active' : ''}`}
          onClick={() => setTab('layout')}
        >
          <LayoutGrid size={13} />
          排版
        </button>
        <button
          className={`tab-btn ${tab === 'filter' ? 'active' : ''}`}
          onClick={() => setTab('filter')}
        >
          <Sparkles size={13} />
          滤镜
        </button>
        <button
          className={`tab-btn ${tab === 'style' ? 'active' : ''}`}
          onClick={() => setTab('style')}
        >
          <Palette size={13} />
          样式
        </button>
        <button
          className={`tab-btn ${tab === 'caption' ? 'active' : ''}`}
          onClick={() => setTab('caption')}
        >
          <SlidersHorizontal size={13} />
          参数
        </button>
      </div>

      <div className="inspector-body">
        {tab === 'layout' && (
          <>
            <section className="section">
              <div className="section-header">
                <span className="section-title">相框模板</span>
              </div>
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
                    <div>
                      <div className="template-name">{tpl.name}</div>
                      <div className="template-desc">{tpl.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="section">
              <div className="section-header">
                <span className="section-title">目标相纸（横竖自动翻转）</span>
              </div>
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
                  <span className="paper-btn-sub">任意物理尺寸</span>
                </button>
                <button
                  className={`paper-btn ${s.paperId === 'free' ? 'active' : ''}`}
                  onClick={() => onPatchSettings({ paperId: 'free' })}
                >
                  <span className="paper-btn-title">自由画幅</span>
                  <span className="paper-btn-sub">贴合原片分享</span>
                </button>
              </div>
              {s.paperId === 'custom' && (
                <div className="field-grid">
                  <div className="field-item">
                    <label>短边 / 宽 (mm)</label>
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
                    <label>长边 / 高 (mm)</label>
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
            </section>

            <section className="section">
              <div className="section-header">
                <span className="section-title">比例适配与构图微调</span>
                {photo && (photo.crop.scale > 1 || photo.crop.offsetX !== 0 || photo.crop.offsetY !== 0) && (
                  <button className="btn btn-sm btn-ghost" onClick={onResetCrop}>
                    <RotateCcw size={11} />
                    重置构图
                  </button>
                )}
              </div>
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

              {s.template === 'maximize' && (
                <>
                  <div className="field-item">
                    <label>悬浮文字底衬（余量极小时生效）</label>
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
                  <Switch
                    checked={s.allowMicroCrop}
                    onChange={(v) => onPatchSettings({ allowMicroCrop: v })}
                    label="微幅裁切锁定四边等宽"
                    sub="比例差 ≤3% 时（如 6 寸 + 3:2）微裁 1%~2%"
                  />
                </>
              )}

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
            </section>

            <section className="section">
              <div className="section-header">
                <span className="section-title">冲印防吃边（裁切安全区）</span>
              </div>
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
                sub="导出文件不会包含辅助线"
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
            </section>
          </>
        )}

        {tab === 'filter' && (
          <>
            {s.template === 'polaroid' && (
              <div className="polaroid-filter-banner">
                <Sparkles size={13} />
                <span>已选「拍立得宽底」，推荐搭配 SX-70 / 600 / Instax 胶片滤镜</span>
              </div>
            )}

            <section className="section">
              <div className="section-header">
                <span className="section-title">拍立得与胶片滤镜</span>
                {(s.filterId !== 'none' || s.filterGrain > 0 || s.filterVignette > 0) && (
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() =>
                      onPatchSettings({
                        filterId: 'none',
                        filterIntensity: 100,
                        filterGrain: 0,
                        filterVignette: 0,
                      })
                    }
                  >
                    <RotateCcw size={11} />
                    还原原片
                  </button>
                )}
              </div>

              <div className="filter-grid">
                {FILTER_PRESETS.map((fp) => {
                  const thumb = filterThumbs[fp.id];
                  const isActive = s.filterId === fp.id;
                  return (
                    <button
                      key={fp.id}
                      className={`filter-card ${isActive ? 'active' : ''}`}
                      onClick={() => handleSelectFilterPreset(fp.id)}
                    >
                      <div
                        className="filter-thumb"
                        style={thumb ? undefined : { background: fp.swatch }}
                      >
                        {thumb && <img src={thumb} alt={fp.name} />}
                      </div>
                      <div className="filter-name">{fp.name}</div>
                      <div className="filter-desc">{fp.desc}</div>
                    </button>
                  );
                })}

                {activeCubeLut && (
                  <button
                    className={`filter-card ${s.filterId === 'cube' ? 'active' : ''}`}
                    onClick={() => handleSelectFilterPreset('cube')}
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
                    <div className="filter-desc">{activeCubeLut.title}</div>
                  </button>
                )}
              </div>
            </section>

            <section className="section">
              <div className="section-header">
                <span className="section-title">微调（仅作用于画面，不影响白边文字）</span>
              </div>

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
            </section>

            <section className="section">
              <div className="section-header">
                <span className="section-title">导入 .cube 3D LUT</span>
              </div>
              <p className="filter-note">
                兼容 Lumix 实时 LUT 与开源胶片 .cube 文件，全程浏览器本地运算、不上传。
              </p>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => lutInputRef.current?.click()}
                >
                  <Upload size={13} />
                  {activeCubeLut ? '更换 .cube 文件' : '选择 .cube 文件'}
                </button>
                {activeCubeLut && (
                  <button className="btn btn-sm btn-ghost" onClick={handleRemoveCube}>
                    <Trash2 size={12} />
                    移除
                  </button>
                )}
              </div>
              {lutError && <div className="filter-error">{lutError}</div>}
              <input
                ref={lutInputRef}
                type="file"
                accept=".cube,text/plain"
                hidden
                onChange={(e) => void handleCubeUpload(e)}
              />
            </section>
          </>
        )}

        {tab === 'style' && (
          <>
            <section className="section">
              <div className="section-header">
                <span className="section-title">相纸底色</span>
                <span className="control-value">{s.bgColor.toUpperCase()}</span>
              </div>
              <div className="swatch-grid">
                {FRAME_COLOR_PRESETS.map((p) => (
                  <button
                    key={p.color}
                    className={`color-swatch ${
                      s.bgColor.toUpperCase() === p.color.toUpperCase() ? 'active' : ''
                    }`}
                    style={{ background: p.color }}
                    title={p.label}
                    onClick={() => onPatchSettings({ bgColor: p.color })}
                  />
                ))}
                <label className="color-picker-wrap" title="自定义底色">
                  <input
                    type="color"
                    value={s.bgColor}
                    onChange={(e) => onPatchSettings({ bgColor: e.target.value })}
                  />
                </label>
              </div>
              <div className="field-item" style={{ marginTop: 4 }}>
                <label>文字明暗</label>
                <div className="segmented">
                  {(
                    [
                      ['auto', '自动对比'],
                      ['dark', '深色字'],
                      ['light', '浅色字'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      className={`seg-btn ${s.textTone === val ? 'active' : ''}`}
                      onClick={() => onPatchSettings({ textTone: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="section">
              <div className="section-header">
                <span className="section-title">字体与质感</span>
              </div>
              <div className="segmented">
                {(
                  [
                    ['sans', '现代'],
                    ['condensed', '铭牌'],
                    ['serif', '人文衬线'],
                    ['mono', '胶片等宽'],
                  ] as Array<[FontStyleId, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    className={`seg-btn ${s.fontStyle === id ? 'active' : ''}`}
                    onClick={() => onPatchSettings({ fontStyle: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="control-row">
                <div className="control-label-row">
                  <span>文字大小</span>
                  <span className="control-value">{Math.round(s.textScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  value={s.textScale}
                  onChange={(e) => onPatchSettings({ textScale: Number(e.target.value) })}
                />
              </div>

              <div className="control-row">
                <div className="control-label-row">
                  <span>徽标大小</span>
                  <span className="control-value">{Math.round(s.logoScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1.35}
                  step={0.05}
                  value={s.logoScale}
                  onChange={(e) => onPatchSettings({ logoScale: Number(e.target.value) })}
                />
              </div>

              <Switch
                checked={s.showHairline}
                onChange={(v) => onPatchSettings({ showHairline: v })}
                label="极细内描边"
                sub="浅色照片与白底之间增加清晰边界"
              />
              <Switch
                checked={s.showShadow}
                onChange={(v) => onPatchSettings({ showShadow: v })}
                label="画面轻微投影"
                sub="实体冲印建议关闭，电子分享更立体"
              />
              <Switch
                checked={s.showAccent}
                onChange={(v) => onPatchSettings({ showAccent: v })}
                label="品牌点缀色（如红标/底线）"
              />
              {s.showAccent && (
                <div className="switch-row">
                  <span style={{ color: 'var(--text-secondary)' }}>点缀颜色</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {['#D9382E', '#C89B54', '#1F2937', '#2563EB'].map((c) => (
                      <button
                        key={c}
                        className={`color-swatch ${
                          s.accentColor.toUpperCase() === c ? 'active' : ''
                        }`}
                        style={{ width: 20, height: 20, background: c }}
                        onClick={() => onPatchSettings({ accentColor: c })}
                      />
                    ))}
                    <label className="color-picker-wrap" style={{ width: 20, height: 20 }}>
                      <input
                        type="color"
                        value={s.accentColor}
                        onChange={(e) => onPatchSettings({ accentColor: e.target.value })}
                      />
                    </label>
                  </div>
                </div>
              )}
            </section>

            <section className="section">
              <div className="section-header">
                <span className="section-title">常用预设（本地保存）</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="input"
                  placeholder="预设名称，如：6寸人文白底"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSavePresetClick();
                  }}
                />
                <button
                  className="btn btn-sm"
                  style={{ height: 31 }}
                  onClick={handleSavePresetClick}
                  disabled={!presetName.trim()}
                >
                  <BookmarkPlus size={13} />
                  保存
                </button>
              </div>
              <div className="preset-list">
                {userPresets.map((p) => (
                  <div className="preset-item" key={p.id}>
                    <button className="preset-apply-btn" onClick={() => onApplyPreset(p)}>
                      <span
                        className="preset-color-dot"
                        style={{ background: p.settings.bgColor ?? '#FFFFFF' }}
                      />
                      <span>{p.name}</span>
                    </button>
                    <button
                      className="btn btn-sm btn-ghost"
                      style={{ height: 24, padding: '0 5px' }}
                      onClick={() => onDeletePreset(p.id)}
                      title="删除预设"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
                {BUILTIN_PRESETS.map((p) => (
                  <div className="preset-item" key={p.id}>
                    <button className="preset-apply-btn" onClick={() => onApplyPreset(p)}>
                      <span
                        className="preset-color-dot"
                        style={{ background: p.settings.bgColor ?? '#FFFFFF' }}
                      />
                      <span>{p.name}</span>
                    </button>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>内置</span>
                  </div>
                ))}
              </div>
              {totalPhotos > 1 && editScope === 'single' && (
                <button className="btn btn-sm" onClick={onSyncCurrentToAll}>
                  将当前照片样式同步到全部 {totalPhotos} 张
                </button>
              )}
            </section>
          </>
        )}

        {tab === 'caption' && (
          <>
            <section className="section">
              <div className="section-header">
                <span className="section-title">品牌徽标</span>
              </div>
              <select
                className="select"
                value={s.logoMode}
                onChange={(e) => onPatchSettings({ logoMode: e.target.value as BrandLogoId })}
              >
                {BRAND_OPTIONS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>

              {s.logoMode === 'custom' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <div className="field-item">
                    <label>自定义文字徽标（未上传图片时使用）</label>
                    <input
                      className="input"
                      placeholder="例如：LUMIX / MY STUDIO"
                      value={s.customBrandLabel}
                      onChange={(e) => onPatchSettings({ customBrandLabel: e.target.value })}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <Upload size={13} />
                      上传透明底 Logo (PNG/SVG)
                    </button>
                    {s.customLogoDataUrl && (
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => onPatchSettings({ customLogoDataUrl: null })}
                      >
                        清除
                      </button>
                    )}
                  </div>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/svg+xml,image/webp,image/jpeg"
                    hidden
                    onChange={handleLogoUpload}
                  />
                </div>
              )}

              <Switch
                checked={s.showDivider}
                onChange={(v) => onPatchSettings({ showDivider: v })}
                label="显示徽标与机型竖分隔线"
              />
            </section>

            <section className="section">
              <div className="section-header">
                <span className="section-title">显示字段</span>
              </div>
              <div className="chip-grid">
                {(
                  [
                    ['showModel', '机型'],
                    ['showLens', '镜头'],
                    ['showFocalLength', '焦距'],
                    ['showAperture', '光圈'],
                    ['showShutter', '快门'],
                    ['showIso', 'ISO'],
                    ['showDate', '日期'],
                    ['showTitle', '标题'],
                    ['useEquivFocal', '等效35mm'],
                  ] as Array<[keyof FrameSettings, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    className={`chip-btn ${s[key] ? 'active' : ''}`}
                    onClick={() => onPatchSettings({ [key]: !s[key] } as Partial<FrameSettings>)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>

            <section className="section">
              <div className="section-header">
                <span className="section-title">
                  {photo ? '当前照片文案微调' : '默认标题'}
                </span>
                {photo && Object.keys(photo.exifOverride).length > 0 && (
                  <button className="btn btn-sm btn-ghost" onClick={onResetExif}>
                    <RotateCcw size={11} />
                    还原 EXIF
                  </button>
                )}
              </div>

              {!photo ? (
                <div className="field-item">
                  <label>拍立得 / 画廊默认标题</label>
                  <input
                    className="input"
                    placeholder="导入照片后也可逐张修改"
                    value={s.defaultTitle}
                    onChange={(e) => onPatchSettings({ defaultTitle: e.target.value })}
                  />
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="field-item">
                    <label>标题（拍立得 / 画廊模板展示）</label>
                    <input
                      className="input"
                      placeholder="例如：京都暮色 / 冬日海边"
                      value={photo.exifOverride.title ?? ''}
                      onChange={(e) => onPatchExif({ title: e.target.value })}
                    />
                  </div>
                  <div className="field-item">
                    <label>相机机型</label>
                    <input
                      className="input"
                      placeholder={photo.exif.model || '未读取到机型'}
                      value={photo.exifOverride.model ?? ''}
                      onChange={(e) => onPatchExif({ model: e.target.value })}
                    />
                  </div>
                  <div className="field-item">
                    <label>镜头名称</label>
                    <input
                      className="input"
                      placeholder={photo.exif.lens || '未读取到镜头'}
                      value={photo.exifOverride.lens ?? ''}
                      onChange={(e) => onPatchExif({ lens: e.target.value })}
                    />
                  </div>
                  <div className="field-grid">
                    <div className="field-item">
                      <label>焦距</label>
                      <input
                        className="input"
                        placeholder={photo.exif.focalLengthMm ? `${Math.round(photo.exif.focalLengthMm)}mm` : '如 50mm'}
                        value={photo.exifOverride.focalText ?? ''}
                        onChange={(e) => onPatchExif({ focalText: e.target.value })}
                      />
                    </div>
                    <div className="field-item">
                      <label>光圈</label>
                      <input
                        className="input"
                        placeholder={photo.exif.fNumber ? `f/${photo.exif.fNumber}` : '如 f/1.8'}
                        value={photo.exifOverride.apertureText ?? ''}
                        onChange={(e) => onPatchExif({ apertureText: e.target.value })}
                      />
                    </div>
                    <div className="field-item">
                      <label>快门</label>
                      <input
                        className="input"
                        placeholder="如 1/250s"
                        value={photo.exifOverride.shutterText ?? ''}
                        onChange={(e) => onPatchExif({ shutterText: e.target.value })}
                      />
                    </div>
                    <div className="field-item">
                      <label>ISO</label>
                      <input
                        className="input"
                        placeholder={photo.exif.iso ? `ISO ${photo.exif.iso}` : '如 ISO 400'}
                        value={photo.exifOverride.isoText ?? ''}
                        onChange={(e) => onPatchExif({ isoText: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="field-item">
                    <label>拍摄日期</label>
                    <input
                      className="input"
                      placeholder={photo.exif.dateTaken || '如 2027.01.01'}
                      value={photo.exifOverride.dateText ?? ''}
                      onChange={(e) => onPatchExif({ dateText: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </aside>
  );
};
