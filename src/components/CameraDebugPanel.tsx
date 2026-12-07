import type { CameraTuning, RenderStats } from '../types/game';

interface CameraDebugPanelProps {
  tuning: CameraTuning;
  renderStats: RenderStats | null;
  onChange: (next: CameraTuning) => void;
  onReset: () => void;
  onClose: () => void;
}

export function CameraDebugPanel({
  tuning,
  renderStats,
  onChange,
  onReset,
  onClose,
}: CameraDebugPanelProps) {
  const updateField = <K extends keyof CameraTuning>(key: K, value: number) => {
    onChange({ ...tuning, [key]: value });
  };

  return (
    <aside
      role="region"
      aria-label="Tinh chỉnh góc nhìn camera"
      data-testid="camera-debug-panel"
      className="fixed top-16 right-4 z-30 w-72 hd2d-panel rounded-sm p-3.5 text-[#fdf6e2]"
    >
      <div className="flex items-center justify-between mb-2.5 pb-1.5 border-b border-[#d4af37]/40">
        <h2 className="text-sm font-bold text-[#f7d87c]">Tinh chỉnh góc nhìn (F2)</h2>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="hd2d-btn px-2 py-0.5 text-[11px] rounded-sm cursor-pointer"
        >
          Đóng
        </button>
      </div>

      <dl className="mb-3 grid grid-cols-2 gap-x-3 gap-y-1 border-b border-[#d4af37]/30 pb-2 text-xs tabular-nums">
        <dt>Lệnh vẽ</dt><dd className="text-right" data-testid="render-draw-calls">{renderStats?.drawCalls ?? '–'}</dd>
        <dt>Tam giác</dt><dd className="text-right" data-testid="render-triangles">{renderStats?.triangles ?? '–'}</dd>
        <dt>Hình học</dt><dd className="text-right" data-testid="render-geometries">{renderStats?.geometries ?? '–'}</dd>
        <dt>Kết cấu</dt><dd className="text-right" data-testid="render-textures">{renderStats?.textures ?? '–'}</dd>
      </dl>

      <div className="space-y-2.5 text-xs">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="cam-pitch" className="text-[#dce9f6]">
              Độ nghiêng (Pitch)
            </label>
            <span className="tabular-nums font-bold text-[#f7d87c]">
              {Math.round(tuning.pitchDeg)}°
            </span>
          </div>
          <input
            id="cam-pitch"
            type="range"
            min={20}
            max={60}
            step={1}
            value={tuning.pitchDeg}
            onChange={(e) => updateField('pitchDeg', Number(e.target.value))}
            className="w-full hd2d-slider cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="cam-fov" className="text-[#dce9f6]">
              Góc mở (FOV)
            </label>
            <span className="tabular-nums font-bold text-[#f7d87c]">
              {Math.round(tuning.fovDeg)}°
            </span>
          </div>
          <input
            id="cam-fov"
            type="range"
            min={15}
            max={45}
            step={1}
            value={tuning.fovDeg}
            onChange={(e) => updateField('fovDeg', Number(e.target.value))}
            className="w-full hd2d-slider cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="cam-distance" className="text-[#dce9f6]">
              Khoảng cách
            </label>
            <span className="tabular-nums font-bold text-[#f7d87c]">
              {tuning.distance.toFixed(1)}
            </span>
          </div>
          <input
            id="cam-distance"
            type="range"
            min={16}
            max={44}
            step={0.5}
            value={tuning.distance}
            onChange={(e) => updateField('distance', Number(e.target.value))}
            className="w-full hd2d-slider cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="cam-height" className="text-[#dce9f6]">
              Độ cao tâm
            </label>
            <span className="tabular-nums font-bold text-[#f7d87c]">
              {tuning.heightOffset.toFixed(2)}
            </span>
          </div>
          <input
            id="cam-height"
            type="range"
            min={-0.5}
            max={3.0}
            step={0.05}
            value={tuning.heightOffset}
            onChange={(e) => updateField('heightOffset', Number(e.target.value))}
            className="w-full hd2d-slider cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="cam-tiltshift" className="text-[#dce9f6]">
              Làm mờ Tilt-Shift
            </label>
            <span className="tabular-nums font-bold text-[#f7d87c]">
              {tuning.tiltShiftStrength.toFixed(1)}
            </span>
          </div>
          <input
            id="cam-tiltshift"
            type="range"
            min={0}
            max={6}
            step={0.1}
            value={tuning.tiltShiftStrength}
            onChange={(e) => updateField('tiltShiftStrength', Number(e.target.value))}
            className="w-full hd2d-slider cursor-pointer"
          />
        </div>
      </div>

      <div className="mt-3 pt-2 border-t border-[#d4af37]/30 flex items-center justify-between gap-2">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onReset();
          }}
          className="hd2d-btn flex-1 py-1 text-xs rounded-sm cursor-pointer"
        >
          Mặc định
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="hd2d-btn flex-1 py-1 text-xs rounded-sm cursor-pointer"
        >
          Ẩn bảng (F2)
        </button>
      </div>
    </aside>
  );
}
