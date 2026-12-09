import { useMemo } from 'react';
import { getBoFriendshipLabel } from '../data/bo-dialogue';
import { BO_PALETTE, createBoPortraitDataUrl } from '../engine/characters/bo-sprite';
import type { QualityLevel } from '../types/game';

interface PauseModalProps {
  volume: number;
  muted: boolean;
  quality: QualityLevel;
  boEnabled: boolean;
  boFriendship: number;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onQualityChange: (q: QualityLevel) => void;
  onToggleBo: () => void;
  onResume: () => void;
  onOpenTutorial: () => void;
  onReturnTitle: () => void;
}

const QUALITY_OPTIONS: Array<{ value: QualityLevel; label: string; desc: string }> = [
  { value: 'low', label: 'Thấp', desc: 'Nhẹ nhàng, 60 FPS ổn định' },
  { value: 'medium', label: 'Trung bình', desc: 'Bóng đổ mềm & Tilt-Shift' },
  { value: 'high', label: 'Cao', desc: 'Đầy đủ hiệu ứng Bloom HD-2D' },
];

export function PauseModal({
  volume,
  muted,
  quality,
  boEnabled,
  boFriendship,
  onVolumeChange,
  onToggleMute,
  onQualityChange,
  onToggleBo,
  onResume,
  onOpenTutorial,
  onReturnTitle,
}: PauseModalProps) {
  const boPortraitUrl = useMemo(() => createBoPortraitDataUrl('smile'), []);

  return (
    <div className="fixed inset-0 z-40 bg-[#060d1a]/68 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menu tạm dừng và cài đặt"
        className="w-full max-w-md hd2d-panel rounded-sm p-6"
      >
        <div className="flex items-center justify-between mb-4 pb-2 border-b border-[#d4af37]/40">
          <h2 className="text-xl font-bold text-[#f7d87c]">Tạm dừng & Cài đặt</h2>
          <span className="text-xs text-[#a9cbe3]">Esc để tiếp tục</span>
        </div>

        {/* Companion Bơ toggle & cosmetic friendship counter */}
        <div className="mb-5 p-3 rounded-sm bg-[#0f221d]/80 border border-[#8fc1a2]/55 flex items-center gap-3">
          <div
            style={{ backgroundColor: BO_PALETTE.portraitBg }}
            className="w-12 h-12 shrink-0 rounded-sm border border-[#8fc1a2] flex items-center justify-center overflow-hidden"
          >
            <img
              src={boPortraitUrl}
              alt="Bơ"
              style={{ imageRendering: 'pixelated' }}
              className="w-11 h-11 object-contain"
            />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-bold text-[#d8f2e0]">Bơ</span>
              <span className="text-[11px] text-[#9ec5a8] truncate">
                {getBoFriendshipLabel(boFriendship)}
              </span>
            </div>
            <div className="text-xs text-[#bfd8c6] mt-0.5 tabular-nums">
              Thân thiết: <span className="font-semibold text-[#e6f7eb]">{boFriendship}</span>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={boEnabled}
            onClick={onToggleBo}
            className={`px-3 py-1.5 rounded-sm text-xs font-bold border cursor-pointer shrink-0 transition-colors ${
              boEnabled
                ? 'bg-[#6e967c] border-[#c8f0d4] text-[#0c1b13]'
                : 'bg-[#122647] border-[#8fc1a2]/50 text-[#cfe3d5] hover:bg-[#1a345c]'
            }`}
          >
            Bơ đi theo: {boEnabled ? 'BẬT' : 'TẮT'}
          </button>
        </div>

        {/* Volume & Mute */}
        <div className="mb-5">
          <div className="flex items-center justify-between mb-2">
            <label htmlFor="volume-slider" className="text-sm font-semibold text-[#fbf4de]">
              Âm lượng ({muted ? 'Đang tắt' : `${Math.round(volume * 100)}%`})
            </label>
            <button
              type="button"
              onClick={onToggleMute}
              className="hd2d-btn px-3 py-1 text-xs rounded-sm cursor-pointer"
            >
              {muted ? 'Bật tiếng' : 'Tắt tiếng'}
            </button>
          </div>
          <input
            id="volume-slider"
            type="range"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
            className="w-full hd2d-slider cursor-pointer"
          />
        </div>

        {/* Graphics Quality */}
        <div className="mb-6">
          <div className="text-sm font-semibold text-[#fbf4de] mb-2">
            Chất lượng đồ họa
          </div>
          <div className="grid grid-cols-3 gap-2">
            {QUALITY_OPTIONS.map((opt) => {
              const active = quality === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onQualityChange(opt.value)}
                  className={`px-2.5 py-2 rounded-sm text-center cursor-pointer border transition-colors ${
                    active
                      ? 'bg-[#c88d2c] border-[#ffe49c] text-[#161108] font-bold'
                      : 'bg-[#122647] border-[#d4af37]/60 text-[#efe6cf] hover:bg-[#1c3969]'
                  }`}
                >
                  <div className="text-sm">{opt.label}</div>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[#9ec2dc] mt-1.5">
            {QUALITY_OPTIONS.find((o) => o.value === quality)?.desc}
          </p>
        </div>

        {/* Primary Actions */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="hd2d-btn-primary w-full py-2.5 text-base font-bold rounded-sm cursor-pointer"
          >
            Tiếp tục dạo biển
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenTutorial}
              className="hd2d-btn py-2 text-sm rounded-sm cursor-pointer"
            >
              Hướng dẫn
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="hd2d-btn py-2 text-sm rounded-sm cursor-pointer"
            >
              Về màn hình chính
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
