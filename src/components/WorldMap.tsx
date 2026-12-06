import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Crosshair, Map as MapIcon, MapPin, Minus, Plus, X } from 'lucide-react';
import type { MapLandmark } from '../data/mapLandmarks';
import { isPlayableMapPoint, MAP_HEIGHT, MAP_WIDTH, type MapPoint } from '../data/worldMap';
import type { WorldMapPlayer, WorldMapProgress } from '../data/worldMapState';
import { WorldMapArtwork } from './WorldMapArtwork';
import './worldMap.css';

type View = { x: number; y: number; zoom: number };

interface Props {
  player: WorldMapPlayer;
  progress: WorldMapProgress;
  onWaypoint: (waypoint: MapPoint | null) => void;
  isWaypointClear: (point: MapPoint) => boolean;
  onClose: () => void;
}

const MIN_ZOOM = 0.65;
const MAX_ZOOM = 5;
const INITIAL_ZOOM = 0.83;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function clampView(view: View): View {
  return { x: clamp(view.x, 0, MAP_WIDTH), y: clamp(view.y, 0, MAP_HEIGHT), zoom: view.zoom };
}

function baseSize(width: number, height: number) {
  const scale = Math.max(MAP_WIDTH / width, MAP_HEIGHT / height);
  return { width: width * scale, height: height * scale };
}

export function WorldMap({ player, progress, onWaypoint, isWaypointClear, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const [size, setSize] = useState({ width: MAP_WIDTH, height: MAP_HEIGHT });
  const [selected, setSelected] = useState<MapLandmark | null>(null);
  const [placing, setPlacing] = useState(false);
  const [notice, setNotice] = useState('');
  const { point, location, heading, pose } = player;
  const playerX = (point?.u ?? 0.5) * MAP_WIDTH;
  const playerY = (point?.v ?? 0.5) * MAP_HEIGHT;
  const [view, setView] = useState<View>(() => ({ x: playerX, y: playerY, zoom: INITIAL_ZOOM }));

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    modal.showModal();
    closeButton.current?.focus();
    return () => modal.close();
  }, []);

  useEffect(() => {
    const stage = viewport.current;
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize(baseSize(width, height));
    });
    observer.observe(stage);
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!event.deltaY) return;
      const rect = stage.getBoundingClientRect();
      const fit = baseSize(rect.width, rect.height);
      const offsetX = (event.clientX - rect.left) / rect.width - 0.5;
      const offsetY = (event.clientY - rect.top) / rect.height - 0.5;
      setView((current) => {
        const zoom = clamp(current.zoom * (event.deltaY > 0 ? 1 / 1.18 : 1.18), MIN_ZOOM, MAX_ZOOM);
        const shift = 1 / current.zoom - 1 / zoom;
        return clampView({ x: current.x + offsetX * fit.width * shift, y: current.y + offsetY * fit.height * shift, zoom });
      });
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      stage.removeEventListener('wheel', onWheel);
    };
  }, []);

  const width = size.width / view.zoom;
  const height = size.height / view.zoom;

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    ignoreClick.current = false;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      drag.current = null;
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 5) return;
    if (!start.moved) {
      start.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      ignoreClick.current = true;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setView((current) => clampView({
      ...current, x: current.x - dx * size.width / (rect.width * current.zoom),
      y: current.y - dy * size.height / (rect.height * current.zoom),
    }));
    start.x = event.clientX;
    start.y = event.clientY;
  }

  function zoomBy(factor: number) {
    setView((current) => ({ ...current, zoom: clamp(current.zoom * factor, MIN_ZOOM, MAX_ZOOM) }));
  }

  function placeWaypoint(point: MapPoint) {
    if (!isPlayableMapPoint(point)) {
      setNotice('Khu vực này chưa mở khóa. Hãy chọn vùng có viền sáng.');
      return;
    }
    if (!isWaypointClear(point)) {
      setNotice('Vị trí này có vật cản. Hãy chọn chỗ trống gần đó.');
      return;
    }
    onWaypoint(point);
    setPlacing(false);
    setNotice('Đã đánh dấu điểm đến.');
  }

  return (
    <dialog
      ref={dialog}
      className="world-map-dialog"
      aria-labelledby="world-map-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="world-map-frame">
        <header className="world-map-header">
          <div className="world-map-title">
            <MapIcon size={21} aria-hidden="true" />
            <h1 id="world-map-title">Bản đồ Đà Nẵng</h1>
          </div>
          <button ref={closeButton} type="button" className="world-map-icon" aria-label="Đóng bản đồ" title="Đóng (M / Esc)" onClick={onClose}><X size={19} /></button>
        </header>

        <div className="world-map-content">
          <div className="world-map-field">
            <div className={`world-map-viewport ${placing ? 'is-placing' : ''}`} ref={viewport}>
              <svg
                ref={svg}
                viewBox={`${view.x - width / 2} ${view.y - height / 2} ${width} ${height}`}
                aria-label="Bản đồ tương tác Đà Nẵng"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={() => { drag.current = null; }}
                onPointerCancel={() => { drag.current = null; }}
                onLostPointerCapture={() => { drag.current = null; }}
                onClick={(event) => {
                  if (!placing || ignoreClick.current) return;
                  const matrix = svg.current?.getScreenCTM();
                  if (!matrix) return;
                  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
                  placeWaypoint({ u: point.x / MAP_WIDTH, v: point.y / MAP_HEIGHT });
                }}
              >
                <WorldMapArtwork selected={selected?.id ?? null} discovered={progress.discovered} placing={placing} onSelect={setSelected} />
                {progress.waypoint && (
                  <g data-testid="map-waypoint" transform={`translate(${progress.waypoint.u * MAP_WIDTH} ${progress.waypoint.v * MAP_HEIGHT}) scale(${1 / view.zoom})`} pointerEvents="none">
                    <path d="m0-10 8 8-8 12-8-12z" fill="#f5b75c" stroke="#3a2d2c" strokeWidth="2" />
                    <circle cy="-2" r="2.2" fill="#fff3d5" />
                  </g>
                )}
                {point && (
                  <g data-testid="map-player" data-world-x={pose.x} data-world-z={pose.z} data-heading={heading}
                    transform={`translate(${playerX} ${playerY}) scale(${1 / view.zoom})`} pointerEvents="none" aria-label={`Bạn đang ở đây · ${location}`}>
                    <circle r="16" fill="#6dd3ff" opacity=".29" />
                    <circle r="9.5" fill="#167cb8" stroke="#e8fbff" strokeWidth="2" />
                    <path d="M0-14 8 7 0 3-8 7Z" transform={`rotate(${heading})`} fill="#3ebaf3" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
                  </g>
                )}
              </svg>
            </div>
            <div className="world-map-tools">
              <button type="button" className="world-map-icon" aria-label="Phóng to" disabled={view.zoom >= MAX_ZOOM} onClick={() => zoomBy(1.27)}><Plus size={18} /></button>
              <button type="button" className="world-map-icon" aria-label="Thu nhỏ" disabled={view.zoom <= MIN_ZOOM} onClick={() => zoomBy(1 / 1.27)}><Minus size={18} /></button>
              <button type="button" className="world-map-icon" aria-label="Về vị trí người chơi" disabled={!point} onClick={() => setView((current) => ({ ...current, x: playerX, y: playerY }))}><Crosshair size={18} /></button>
            </div>
          </div>

          <aside className="world-map-details">
            <div className="world-map-current">
              <span className="world-map-current-dot" />
              <div><span>Bạn đang ở đây</span><strong>{location}</strong></div>
            </div>
            {selected && (
              <section className="world-map-landmark-details" aria-live="polite">
                <h2>{selected.name}</h2>
                <p className="world-map-status">{selected.anchor
                  ? progress.discovered.includes(selected.id) ? 'Đã khám phá' : 'Có thể khám phá'
                  : 'Chưa mở khóa'}</p>
                <p>{selected.description}</p>
              </section>
            )}
            <div className="world-map-legend">
              <span><i className="legend-open" /> Khu vực có thể khám phá</span>
              <span><i className="legend-locked" /> Khu vực chưa mở khóa</span>
              {progress.waypoint && <span><i className="legend-waypoint" /> Điểm đánh dấu</span>}
            </div>
            <div className="world-map-waypoint-actions">
              <button type="button" className="hd2d-btn" aria-pressed={placing}
                onClick={() => { setPlacing(!placing); setNotice(''); }}>
                <MapPin size={16} /> {placing ? 'Hủy đặt điểm' : 'Đặt điểm đánh dấu'}
              </button>
              {progress.waypoint && <button type="button" className="world-map-remove" onClick={() => {
                onWaypoint(null);
                setNotice('Đã xóa điểm đánh dấu.');
              }}>Xóa điểm</button>}
            </div>
            <p className="world-map-notice" role="status">{notice || (placing ? 'Chọn một vị trí trong vùng có viền sáng.' : '')}</p>
          </aside>
        </div>
        <footer className="world-map-footer"><span>Kéo để di chuyển · Cuộn để thu phóng</span><kbd>M / Esc</kbd></footer>
      </div>
    </dialog>
  );
}
