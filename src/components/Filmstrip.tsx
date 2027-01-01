import React from 'react';
import { ImagePlus, X } from 'lucide-react';
import { getPaperLabel } from '../constants/papers';
import type { FrameSettings, PhotoItem } from '../types';
import { resolveEffectiveSettings } from '../utils/frameRenderer';

interface FilmstripProps {
  photos: PhotoItem[];
  activeId: string | null;
  globalSettings: FrameSettings;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onImportClick: () => void;
}

export const Filmstrip: React.FC<FilmstripProps> = ({
  photos,
  activeId,
  globalSettings,
  onSelect,
  onRemove,
  onImportClick,
}) => {
  return (
    <footer className="filmstrip">
      <button className="filmstrip-add" onClick={onImportClick} title="导入多张照片">
        <ImagePlus size={18} />
        <span>导入照片</span>
      </button>

      <div className="filmstrip-track">
        {photos.map((photo) => {
          const eff = resolveEffectiveSettings(globalSettings, photo);
          const hasOverride = Object.keys(photo.override).length > 0;
          return (
            <div
              key={photo.id}
              className={`thumb-card ${photo.id === activeId ? 'active' : ''}`}
              onClick={() => onSelect(photo.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onSelect(photo.id);
              }}
              title={photo.fileName}
            >
              <img src={photo.thumbnailUrl || photo.objectUrl} alt={photo.fileName} />
              {hasOverride && <span className="thumb-override-dot" title="已单独微调样式" />}
              <span className="thumb-badge">{getPaperLabel(eff)}</span>
              <button
                className="thumb-remove"
                aria-label="移除照片"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(photo.id);
                }}
              >
                <X size={11} />
              </button>
            </div>
          );
        })}
        {photos.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', paddingLeft: 8 }}>
            队列为空 · 支持拖入多张照片或整个文件夹（键盘 ←/→ 切换，G 切换安全线）
          </div>
        )}
      </div>
    </footer>
  );
};
