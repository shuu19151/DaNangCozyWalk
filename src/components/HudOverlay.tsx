import { Camera, Images, Map as MapIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import type { WorldMapPlayer, WorldMapProgress } from '../data/worldMapState';
import type { BakedWorldMap } from '../map/mapRenderer';
import type { GameHudSnapshot } from '../types/game';
import { Minimap, ScreenEdgeCompass } from './Minimap';

interface HudOverlayProps {
  hud: GameHudSnapshot;
  muted: boolean;
  dialogueOpen: boolean;
  bakedMap: BakedWorldMap | null;
  mapPlayer: WorldMapPlayer | null;
  mapProgress: WorldMapProgress;
  onToggleMinimapRotate: () => void;
  onRotateCamera: (steps: number) => void;
  onToggleMute: () => void;
  onOpenTutorial: () => void;
  onOpenPause: () => void;
  onOpenMap: () => void;
  onCapturePhoto: () => void;
  onOpenJournal: () => void;
  photoStatus: string;
  onInteract: () => void;
  onJoystickMove: (x: number, y: number) => void;
}

export function HudOverlay({
  hud,
  muted,
  dialogueOpen,
  bakedMap,
  mapPlayer,
  mapProgress,
  onToggleMinimapRotate,
  onRotateCamera,
  onToggleMute,
  onOpenTutorial,
  onOpenPause,
  onOpenMap,
  onCapturePhoto,
  onOpenJournal,
  photoStatus,
  onInteract,
  onJoystickMove,
}: HudOverlayProps) {
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnobOffset({ x: dx, y: dy });
    onJoystickMove(dx / maxR, -dy / maxR);
  };

  const resetJoystick = () => {
    activePointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onJoystickMove(0, 0);
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Top-left compact Region & Day-Night plaque */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 pointer-events-auto">
        <div className="hd2d-panel-soft px-3.5 py-2 rounded-sm flex items-center gap-3">
          <svg
            viewBox="0 0 24 24"
            className="w-6 h-6 shrink-0"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" fill="#173058" stroke="#d4af37" strokeWidth="1.6" />
            <circle cx="12" cy="10" r="4" fill="#f2b84b" />
            <path d="M5 16 Q9 13 12 16 T19 16" fill="none" stroke="#7fe0d8" strokeWidth="1.6" />
          </svg>
          <div>
            <div className="text-sm sm:text-base font-bold text-[#fff3d1] leading-tight">
              {hud.zone.name}
            </div>
            <div className="text-xs text-[#d6c28f] flex items-center gap-2 tabular-nums">
              <span>{hud.timeText}</span>
              <span>·</span>
              <span>{hud.periodLabel}</span>
            </div>
          </div>
        </div>
      </div>

      {hud.zoneEntry !== null && (
        <div key={hud.zoneEntry} role="status"
          className="zone-entry-banner hd2d-panel-soft absolute top-32 sm:top-16 left-1/2 -translate-x-1/2 rounded-sm px-4 py-2 text-center text-[#fff3d1]">
          <div className="text-sm font-bold">{hud.zone.name}</div>
          <div className="text-xs text-[#d6c28f]">{hud.zone.subtitle}</div>
        </div>
      )}
      {hud.zoneDebug && (
        <output className="absolute left-4 bottom-4 rounded bg-black/80 px-2 py-1 font-mono text-sm text-white">
          F3 · {hud.zone.id}
        </output>
      )}
      {photoStatus && (
        <output className="hd2d-panel-soft absolute right-3 top-48 sm:top-28 rounded-sm px-3 py-2 text-sm text-[#fff3d1]">
          {photoStatus}
        </output>
      )}

      {/* Top-right compact utility icon cluster */}
      <div className="absolute top-[76px] right-3 sm:top-4 sm:right-4 flex items-center gap-1 sm:gap-2 pointer-events-auto max-sm:[&>button]:w-8">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Xoay góc nhìn sang trái (Q)"
          title="Xoay trái (Q)"
          onClick={(e) => {
            e.currentTarget.blur();
            onRotateCamera(-1);
          }}
          className="hd2d-btn w-9 h-9 rounded-sm flex items-center justify-center cursor-pointer text-sm font-bold"
        >
          Q
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Xoay góc nhìn sang phải (E)"
          title="Xoay phải (E)"
          onClick={(e) => {
            e.currentTarget.blur();
            onRotateCamera(1);
          }}
          className="hd2d-btn w-9 h-9 rounded-sm flex items-center justify-center cursor-pointer text-sm font-bold"
        >
          E
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={muted ? 'Bật âm thanh (V)' : 'Tắt âm thanh (V)'}
          title={muted ? 'Bật tiếng (V)' : 'Tắt tiếng (V)'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="hd2d-btn w-9 h-9 rounded-sm flex items-center justify-center cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
            <path
              d="M4 9 H8 L13 5 V19 L8 15 H4 Z"
              fill="#f8e8be"
              stroke="#122038"
              strokeWidth="1.2"
            />
            {muted ? (
              <path d="M16 9 L21 15 M21 9 L16 15" stroke="#ef7a68" strokeWidth="2.2" />
            ) : (
              <path
                d="M16 8.5 Q19 12 16 15.5 M18.5 6 Q23 12 18.5 18"
                fill="none"
                stroke="#f4d36c"
                strokeWidth="1.8"
              />
            )}
          </svg>
        </button>
        <button
          type="button"
          aria-label="Mở bản đồ (M)"
          title="Bản đồ (M)"
          onClick={onOpenMap}
          className="hd2d-btn w-9 h-9 rounded-sm flex items-center justify-center cursor-pointer"
        >
          <MapIcon size={19} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Chụp ảnh" title="Chụp ảnh"
          onClick={onCapturePhoto} disabled={dialogueOpen}
          className="hd2d-btn w-9 h-9 rounded-sm flex items-center justify-center cursor-pointer disabled:opacity-50">
          <Camera size={18} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Mở sổ ảnh" title="Sổ ảnh"
          onClick={onOpenJournal} disabled={dialogueOpen}
          className="hd2d-btn w-9 h-9 rounded-sm flex items-center justify-center cursor-pointer disabled:opacity-50">
          <Images size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Mở hướng dẫn"
          title="Hướng dẫn"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenTutorial();
          }}
          className="hd2d-btn w-9 h-9 rounded-sm flex items-center justify-center cursor-pointer text-base font-bold"
        >
          ?
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Tạm dừng và cài đặt (Esc)"
          title="Tạm dừng (Esc)"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenPause();
          }}
          className="hd2d-btn w-9 h-9 rounded-sm flex items-center justify-center cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1" fill="#f8e8be" />
            <rect x="14" y="5" width="4" height="14" rx="1" fill="#f8e8be" />
          </svg>
        </button>
      </div>

      {/* Nearby NPC & Companion floating name tags */}
      {!dialogueOpen &&
        hud.nearbyNpcTags.map((tag) => {
          const isPromptTarget = hud.nearbyPrompt?.id === tag.id;
          const isCompanion = tag.variant === 'companion';
          return (
            <div
              key={tag.id}
              style={{
                left: `${Math.round(tag.screenX)}px`,
                top: `${Math.round(tag.screenY - (isPromptTarget ? 34 : 10))}px`,
                transform: 'translate(-50%, -100%)',
              }}
              className={`absolute px-2.5 py-0.5 rounded-sm text-xs font-semibold whitespace-nowrap pixel-text-shadow border ${
                isCompanion
                  ? 'bg-[#10261e]/86 border-[#8fc1a2]/85 text-[#d8f2e0]'
                  : 'bg-[#0b182e]/88 border-[#d4af37]/80 text-[#fff3d1]'
              }`}
            >
              {tag.name}
            </div>
          );
        })}

      {/* Floating pixel-style "E" interaction prompt */}
      {!dialogueOpen && hud.nearbyPrompt && hud.nearbyPrompt.visible && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Trò chuyện hoặc xem ${hud.nearbyPrompt.label}`}
          onClick={(e) => {
            e.currentTarget.blur();
            onInteract();
          }}
          style={{
            left: `${Math.round(hud.nearbyPrompt.screenX)}px`,
            top: `${Math.round(hud.nearbyPrompt.screenY)}px`,
            transform: 'translate(-50%, -100%)',
          }}
          className={`absolute pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 rounded-sm border-2 shadow-lg cursor-pointer hover:scale-105 transition-transform ${
            hud.nearbyPrompt.kind === 'companion'
              ? 'bg-[#10261e]/94 border-[#8fc1a2]'
              : 'bg-[#0d1d38]/94 border-[#f4d36c]'
          }`}
        >
          <span
            className={`inline-flex items-center justify-center w-5 h-5 rounded-[2px] font-bold text-xs border ${
              hud.nearbyPrompt.kind === 'companion'
                ? 'bg-[#769982] text-[#0c1d15] border-[#d8f2e0]'
                : 'bg-[#e2a43b] text-[#17120a] border-[#fff2c2]'
            }`}
          >
            E
          </span>
          <span className="text-xs font-semibold text-[#fff3d1] whitespace-nowrap">
            {hud.nearbyPrompt.kind === 'sign' ? 'Đọc bảng' : 'Trò chuyện'}
          </span>
        </button>
      )}

      {/* Mobile / Touch Virtual Joystick (shown on touch/small viewports) */}
      {!dialogueOpen && (
        <div className="sm:hidden absolute bottom-5 left-5 pointer-events-auto">
          <div
            ref={joyBaseRef}
            onPointerDown={(e) => {
              activePointerId.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              updateJoystick(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (activePointerId.current === e.pointerId) {
                updateJoystick(e.clientX, e.clientY);
              }
            }}
            onPointerUp={resetJoystick}
            onPointerCancel={resetJoystick}
            className="w-28 h-28 rounded-full bg-[#0b182e]/75 border-2 border-[#d4af37]/80 relative flex items-center justify-center touch-none"
          >
            <div
              style={{
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
              }}
              className="w-11 h-11 rounded-full bg-[#dfaa46] border-2 border-[#fff0bd] shadow-md"
            />
          </div>
        </div>
      )}
      {/* Faint screen-edge compass arrow pointing to tracked destination */}
      {!dialogueOpen && (
        <ScreenEdgeCompass player={mapPlayer} progress={mapProgress} />
      )}

      {/* Compact corner HUD minimap sharing the cached runtime world map & fog mask */}
      {!dialogueOpen && (
        <div className="absolute bottom-4 right-3 sm:bottom-5 sm:right-5">
          <Minimap
            bakedMap={bakedMap}
            player={mapPlayer}
            progress={mapProgress}
            onToggleRotate={onToggleMinimapRotate}
            onOpenMap={onOpenMap}
          />
        </div>
      )}
    </div>
  );
}
