import { useEffect, useMemo } from 'react';
import {
  createCharacterPreviewDataUrl,
  PLAYER_HAIR_OPTIONS,
  PLAYER_OUTFIT_OPTIONS,
} from '../engine/characters/sprites';
import type { PlayerAppearance } from '../types/game';

interface TitleScreenProps {
  appearance: PlayerAppearance;
  onChangeAppearance: (patch: Partial<PlayerAppearance>) => void;
  onStartNewGame: () => void;
}

export function TitleScreen({
  appearance,
  onChangeAppearance,
  onStartNewGame,
}: TitleScreenProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStartNewGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStartNewGame]);

  const previewUrl = useMemo(
    () => createCharacterPreviewDataUrl(appearance),
    [appearance],
  );

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 sm:p-10">
      {/* Upper-left calm negative space anchor for bespoke SVG Title Emblem + Start CTA */}
      <div className="max-w-xl pointer-events-auto mt-1 sm:mt-2">
        <div className="hd2d-panel px-6 py-5 sm:px-7 sm:py-6 rounded-sm">
          {/* Bespoke inline SVG Title Lockup */}
          <svg
            viewBox="0 0 460 118"
            className="w-full max-w-[410px] h-auto mb-2.5"
            role="img"
            aria-label="Đà Nẵng - Hội An Cozy Walk"
          >
            {/* Ornamental gold corner frame lines */}
            <path
              d="M4 18 L4 4 L22 4 M456 18 L456 4 L438 4 M4 100 L4 114 L22 114 M456 100 L456 114 L438 114"
              fill="none"
              stroke="#d4af37"
              strokeWidth="2.5"
            />
            {/* Stylized coastal sun + lantern wave crest */}
            <circle cx="42" cy="48" r="18" fill="#e69b3a" stroke="#ffe59e" strokeWidth="2" />
            <path
              d="M18 55 Q30 48 42 55 T66 55"
              fill="none"
              stroke="#0c182c"
              strokeWidth="2.5"
            />
            <path
              d="M22 62 Q34 56 46 62 T64 62"
              fill="none"
              stroke="#7fe0d8"
              strokeWidth="2"
            />
            {/* Main Title */}
            <text
              x="74"
              y="47"
              fill="#fff3d1"
              fontFamily="Pixelify Sans, sans-serif"
              fontWeight="700"
              fontSize="29"
              letterSpacing="0.5"
            >
              ĐÀ NẴNG - HỘI AN
            </text>
            {/* Subtitle */}
            <text
              x="76"
              y="76"
              fill="#f0c869"
              fontFamily="Pixelify Sans, sans-serif"
              fontWeight="600"
              fontSize="20"
              letterSpacing="3.5"
            >
              COZY WALK
            </text>
            {/* Region divider line */}
            <line x1="78" y1="90" x2="438" y2="90" stroke="#d4af37" strokeOpacity="0.45" strokeWidth="1.5" />
            <text
              x="78"
              y="106"
              fill="#b8d8eb"
              fontFamily="Pixelify Sans, sans-serif"
              fontWeight="400"
              fontSize="14"
            >
              Chương 1 · Bãi biển Mỹ Khê
            </text>
          </svg>

          <p className="text-sm text-[#dbe7f7] leading-relaxed mb-3.5">
            Thong thả dạo bước trên bờ cát vàng, lắng nghe tiếng sóng vỗ dịu êm và trò chuyện cùng người dân phố biển.
          </p>

          {/* Compact Character Appearance Customization */}
          <div className="mb-4 p-2.5 rounded-sm bg-[#081224]/80 border border-[#d4af37]/35 flex items-center gap-3.5">
            <div className="w-14 h-20 shrink-0 rounded-sm bg-[#162b4d] border border-[#d4af37]/60 flex items-center justify-center overflow-hidden">
              <img
                src={previewUrl}
                alt="Xem trước nhân vật"
                style={{ imageRendering: 'pixelated' }}
                className="w-12 h-18 object-contain"
              />
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <div className="text-[11px] text-[#f0c869] font-semibold mb-1">
                  Kiểu tóc
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PLAYER_HAIR_OPTIONS.map((opt) => {
                    const active = appearance.hairStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        tabIndex={-1}
                        aria-pressed={active}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onChangeAppearance({ hairStyle: opt.id });
                        }}
                        className={`px-2 py-0.5 text-xs rounded-sm border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#c88d2c] border-[#ffe49c] text-[#161108] font-bold'
                            : 'bg-[#122647] border-[#d4af37]/50 text-[#e6edf7] hover:bg-[#1b3663]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-[#f0c869] font-semibold mb-1">
                  Màu áo linen
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PLAYER_OUTFIT_OPTIONS.map((opt) => {
                    const active = appearance.outfitColor === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        tabIndex={-1}
                        aria-pressed={active}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onChangeAppearance({ outfitColor: opt.id });
                        }}
                        className={`px-2 py-0.5 text-xs rounded-sm border cursor-pointer flex items-center gap-1.5 transition-colors ${
                          active
                            ? 'bg-[#c88d2c] border-[#ffe49c] text-[#161108] font-bold'
                            : 'bg-[#122647] border-[#d4af37]/50 text-[#e6edf7] hover:bg-[#1b3663]'
                        }`}
                      >
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-xs border border-[#0b1628]"
                          style={{ backgroundColor: opt.swatch }}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartNewGame();
              }}
              className="hd2d-btn-primary px-7 py-2.5 text-lg font-bold tracking-wide rounded-sm cursor-pointer"
            >
              Chơi mới
            </button>
          </div>
        </div>
      </div>

      {/* Single flat borderless control-hint line in bottom safe margin */}
      <div className="text-center">
        <p className="inline-block px-4 py-1.5 rounded-sm bg-[#0b182e]/80 border border-[#d4af37]/50 text-xs sm:text-sm text-[#f4e7c3] tracking-wide pixel-text-shadow">
          WASD Di chuyển · Giữ Shift để chạy · Q/E Xoay góc nhìn · Cuộn chuột Thu phóng · E Trò chuyện · Esc Tạm dừng
        </p>
      </div>
    </div>
  );
}
