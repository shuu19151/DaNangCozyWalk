import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Crosshair,
  Globe,
  Lock,
  Map as MapIcon,
  MapPin,
  Minus,
  Navigation,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  LOCKED_REGIONS,
  MAP_HEIGHT,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  MAP_WIDTH,
} from '../data/mapRegions';
import {
  mapDistanceMeters,
  playableMapAreas,
  worldXZToMap,
  worldToMap,
  type MapPoint,
} from '../data/worldMap';
import type { WorldMapPlayer, WorldMapProgress } from '../data/worldMapState';
import { decodeDiscoveryMask, drawDiscoveryFogCanvas } from '../map/discovery';
import {
  buildMapMarkers,
  MARKER_CATEGORY_META,
  MAX_CUSTOM_MARKERS,
  type CustomMapMarker,
  type MapMarkerItem,
  type MarkerCategory,
} from '../map/mapMarkers';
import type { BakedWorldMap } from '../map/mapRenderer';
import {
  centerMapOnPoint,
  clampMapView,
  clampZoom,
  computeBaseFitSize,
  ENABLE_REAL_MAP_LAYER,
  getOsmOverlayTiles,
  INITIAL_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  OSM_ATTRIBUTION,
  zoomAroundPoint,
  type MapView,
} from '../map/mapUI';
import type { RegionDefinition } from '../types/game';
import './worldMap.css';

interface Props {
  bakedMap: BakedWorldMap | null;
  region: RegionDefinition;
  player: WorldMapPlayer;
  progress: WorldMapProgress;
  onSetDestination: (waypoint: MapPoint | null, landmarkId?: string | null) => void;
  onAddCustomMarker: (point: MapPoint, name?: string) => CustomMapMarker | null;
  onRenameCustomMarker: (id: string, name: string) => void;
  onDeleteCustomMarker: (id: string) => void;
  onToggleCategory: (category: MarkerCategory) => void;
  onClose: () => void;
}

function renderMarkerGlyph(icon: MapMarkerItem['icon'], locked?: boolean) {
  if (locked) {
    return (
      <g>
        <circle r="9" fill="#35403d" stroke="#9aa596" strokeWidth="1.6" />
        <rect x="-4" y="-1" width="8" height="6" rx="1" fill="#d8d4be" />
        <path d="M-2.5-1V-3.2a2.5 2.5 0 0 1 5 0V-1" fill="none" stroke="#d8d4be" strokeWidth="1.6" />
      </g>
    );
  }
  switch (icon) {
    case 'food':
      return (
        <g>
          <circle r="8.5" fill="#c95b34" stroke="#fff2d6" strokeWidth="1.5" />
          <path d="M-4.5 0.5h9a4.5 4.5 0 0 1-9 0Z" fill="#fff2d6" />
          <path d="M-2-3.5v2M1-4v2.5M3.5-3.2v1.7" stroke="#ffd89c" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      );
    case 'quest':
      return (
        <g>
          <circle r="8.5" fill="#e6a825" stroke="#2c1f0e" strokeWidth="1.6" />
          <text
            y="4"
            textAnchor="middle"
            fontSize="12"
            fontWeight="900"
            fill="#1f1407"
            fontFamily="system-ui, sans-serif"
          >
            !
          </text>
        </g>
      );
    case 'board':
      return (
        <g>
          <rect x="-7.5" y="-6.5" width="15" height="12" rx="1.5" fill="#466c49" stroke="#f2e6c4" strokeWidth="1.5" />
          <path d="M-4.5-2.5h9M-4.5 0.5h9M-4.5 3h5.5" stroke="#e9f3df" strokeWidth="1.3" />
        </g>
      );
    case 'bus':
      return (
        <g>
          <rect x="-7.5" y="-7.5" width="15" height="15" rx="2.5" fill="#2c7ea6" stroke="#e6f8ff" strokeWidth="1.5" />
          <text
            y="4"
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="800"
            fill="#ffffff"
            fontFamily="system-ui, sans-serif"
          >
            B
          </text>
        </g>
      );
    case 'pin':
      return (
        <g>
          <path d="m0-12 7 7-7 10-7-10z" fill="#f5b75c" stroke="#2b1e10" strokeWidth="1.8" />
          <circle cy="-5" r="2.2" fill="#fff7e2" />
        </g>
      );
    case 'bridge':
      return (
        <g>
          <circle r="9.5" fill="#3a6073" stroke="#f4d47c" strokeWidth="1.6" />
          <path d="M-5.5 2Q0-4.5 5.5 2M-6 2.5h12" fill="none" stroke="#f7e3a1" strokeWidth="1.6" />
        </g>
      );
    case 'peak':
    case 'pagoda':
    case 'statue':
      return (
        <g>
          <circle r="9.5" fill="#355d42" stroke="#e7d9a7" strokeWidth="1.6" />
          <path d="M-5.5 3.5 0-4.5l5.5 8Z" fill="#cde5bc" />
        </g>
      );
    case 'park':
      return (
        <g>
          <circle r="9.5" fill="#457a48" stroke="#f6e6b4" strokeWidth="1.7" />
          <circle cx="0" cy="-1.5" r="3.8" fill="#bfe8a7" />
          <rect x="-1" y="1.8" width="2" height="3.2" fill="#6b4a2e" />
        </g>
      );
    case 'beach':
      return (
        <g>
          <circle r="9.5" fill="#2b7f96" stroke="#f6e6b4" strokeWidth="1.7" />
          <path d="M-5 1.5Q-2.5-1 0 1.5T5 1.5" fill="none" stroke="#e8fbff" strokeWidth="1.7" />
          <circle cx="2" cy="-2.8" r="2" fill="#ffd977" />
        </g>
      );
    case 'boats':
      return (
        <g>
          <circle r="9.5" fill="#238ea1" stroke="#dcfaff" strokeWidth="1.7" />
          <path d="M-5 1.5h10l-1.5 3h-7Z" fill="#f2d6a2" />
          <path d="M0 1V-4.5l4 3.5Z" fill="#ffffff" />
        </g>
      );
    case 'avenue':
      return (
        <g>
          <circle r="9.5" fill="#6d6452" stroke="#f6e6b4" strokeWidth="1.6" />
          <path d="M-4.5 4.5-1.8-4.5M4.5 4.5 1.8-4.5" stroke="#efe2c2" strokeWidth="1.4" />
          <path d="M0 3.5v-2M0-0.5v-2" stroke="#ffd977" strokeWidth="1.3" />
        </g>
      );
    case 'lighthouse':
    case 'market':
    case 'district':
    case 'airport':
    default:
      return (
        <g>
          <circle r="9" fill="#5e5a44" stroke="#f6e6b4" strokeWidth="1.6" />
          <circle r="3" fill="#fff0c2" />
        </g>
      );
  }
}

export function WorldMap({
  bakedMap,
  region,
  player,
  progress,
  onSetDestination,
  onAddCustomMarker,
  onRenameCustomMarker,
  onDeleteCustomMarker,
  onToggleCategory,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const fogCanvasRef = useRef<HTMLCanvasElement>(null);

  const [viewportSize, setViewportSize] = useState({ width: 780, height: 560 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [notice, setNotice] = useState('');
  const [realMapOn, setRealMapOn] = useState(false);
  const [osmFailedCount, setOsmFailedCount] = useState(0);
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [editingPinName, setEditingPinName] = useState('');

  const { point, location, heading, pose } = player;
  const playerU = point?.u ?? 0.56;
  const playerV = point?.v ?? 0.54;

  const boPoint = useMemo(() => {
    if (!pose.boEnabled || typeof pose.boX !== 'number' || typeof pose.boZ !== 'number') {
      return null;
    }
    return worldToMap(pose.regionId, pose.boX, pose.boZ);
  }, [pose.boEnabled, pose.boX, pose.boZ]);

  const [view, setView] = useState<MapView>(() =>
    centerMapOnPoint(playerU, playerV, INITIAL_ZOOM, { width: 780, height: 560 }),
  );
  const targetViewRef = useRef<MapView | null>(null);
  const rafRef = useRef<number | null>(null);
  const hasInitializedView = useRef(false);

  // Pointer drag + two-finger pinch state
  const activePointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ dist: number; zoom: number; midX: number; midY: number } | null>(null);
  const dragState = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const ignoreClickRef = useRef(false);

  const customMarkers = progress.customMarkers ?? [];
  const hiddenCategories = useMemo(
    () => new Set<MarkerCategory>(progress.hiddenCategories ?? []),
    [progress.hiddenCategories],
  );

  const allMarkers = useMemo(
    () => buildMapMarkers(region, progress.discovered, customMarkers),
    [region, progress.discovered, customMarkers],
  );

  const visibleMarkers = useMemo(
    () => allMarkers.filter((m) => !hiddenCategories.has(m.category)),
    [allMarkers, hiddenCategories],
  );

  const selectedMarker = useMemo(
    () => allMarkers.find((m) => m.id === selectedId) ?? null,
    [allMarkers, selectedId],
  );

  const fitSize = useMemo(() => computeBaseFitSize(viewportSize), [viewportSize]);

  const osmTiles = useMemo(() => {
    if (!ENABLE_REAL_MAP_LAYER || !realMapOn) return [];
    return getOsmOverlayTiles(view.zoom);
  }, [realMapOn, view.zoom]);

  const animateToView = useCallback((next: MapView) => {
    targetViewRef.current = next;
    if (rafRef.current !== null) return;
    const step = () => {
      const target = targetViewRef.current;
      if (!target) {
        rafRef.current = null;
        return;
      }
      setView((curr) => {
        const dx = target.x - curr.x;
        const dy = target.y - curr.y;
        const dz = target.zoom - curr.zoom;
        if (Math.abs(dx) < 0.35 && Math.abs(dy) < 0.35 && Math.abs(dz) < 0.005) {
          targetViewRef.current = null;
          rafRef.current = null;
          return target;
        }
        return {
          x: curr.x + dx * 0.28,
          y: curr.y + dy * 0.28,
          zoom: curr.zoom + dz * 0.28,
        };
      });
      if (targetViewRef.current) {
        rafRef.current = requestAnimationFrame(step);
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Open native modal dialog
  useEffect(() => {
    const modal = dialogRef.current;
    if (!modal) return;
    modal.showModal();
    closeButtonRef.current?.focus();
    return () => modal.close();
  }, []);

  // Redraw low-res fog-of-war canvas ONLY when revealedMask changes
  useEffect(() => {
    const canvas = fogCanvasRef.current;
    if (!canvas) return;
    const mask = decodeDiscoveryMask(progress.revealedMask);
    drawDiscoveryFogCanvas(mask, canvas, MAP_PIXEL_WIDTH, MAP_PIXEL_HEIGHT);
  }, [progress.revealedMask]);

  // Observe viewport size & smooth mouse wheel zoom
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width <= 0 || height <= 0) return;
      const nextSize = { width, height };
      setViewportSize(nextSize);
      if (!hasInitializedView.current) {
        hasInitializedView.current = true;
        setView(centerMapOnPoint(playerU, playerV, INITIAL_ZOOM, nextSize));
      } else {
        setView((curr) => clampMapView(curr, nextSize));
      }
    });
    observer.observe(el);

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!event.deltaY) return;
      const rect = el.getBoundingClientRect();
      const vp = { width: rect.width, height: rect.height };
      const focalX = event.clientX - rect.left;
      const focalY = event.clientY - rect.top;
      const factor = event.deltaY > 0 ? 1 / 1.2 : 1.2;

      setView((curr) => {
        const base = targetViewRef.current ?? curr;
        const target = zoomAroundPoint(base, base.zoom * factor, focalX, focalY, vp);
        animateToView(target);
        return curr;
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  }, [animateToView, playerU, playerV]);

  const handleRecenter = useCallback(() => {
    animateToView(centerMapOnPoint(playerU, playerV, Math.max(view.zoom, INITIAL_ZOOM), viewportSize));
  }, [animateToView, playerU, playerV, view.zoom, viewportSize]);

  const handleZoomBy = useCallback(
    (factor: number) => {
      const base = targetViewRef.current ?? view;
      const next = zoomAroundPoint(
        base,
        base.zoom * factor,
        viewportSize.width / 2,
        viewportSize.height / 2,
        viewportSize,
      );
      animateToView(next);
    },
    [animateToView, view, viewportSize],
  );

  const clientToMapUV = useCallback(
    (clientX: number, clientY: number): MapPoint | null => {
      const el = viewportRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const u = (localX - view.x) / (fitSize.width * view.zoom);
      const v = (localY - view.y) / (fitSize.height * view.zoom);
      if (u < 0 || u > 1 || v < 0 || v > 1) return null;
      return { u, v };
    },
    [fitSize.height, fitSize.width, view.x, view.y, view.zoom],
  );

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    targetViewRef.current = null;
    activePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointers.current.size === 2) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = event.currentTarget.getBoundingClientRect();
      pinchStart.current = {
        dist: Math.max(10, dist),
        zoom: view.zoom,
        midX: (pts[0].x + pts[1].x) / 2 - rect.left,
        midY: (pts[0].y + pts[1].y) / 2 - rect.top,
      };
      dragState.current = null;
      ignoreClickRef.current = true;
      return;
    }

    ignoreClickRef.current = false;
    dragState.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointers.current.has(event.pointerId)) {
      activePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    // Two-finger pinch zoom
    if (activePointers.current.size === 2 && pinchStart.current) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const start = pinchStart.current;
      const nextZoom = clampZoom(start.zoom * (dist / start.dist));
      setView((curr) => zoomAroundPoint(curr, nextZoom, start.midX, start.midY, viewportSize));
      return;
    }

    const drag = dragState.current;
    if (!drag || drag.id !== event.pointerId) return;
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      dragState.current = null;
      return;
    }

    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      ignoreClickRef.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setView((curr) => clampMapView({ ...curr, x: curr.x + dx, y: curr.y + dy }, viewportSize));
    drag.x = event.clientX;
    drag.y = event.clientY;
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    activePointers.current.delete(event.pointerId);
    if (activePointers.current.size < 2) {
      pinchStart.current = null;
    }
    if (dragState.current?.id === event.pointerId) {
      dragState.current = null;
    }
  };

  const placePinAt = (pt: MapPoint) => {
    if (customMarkers.length >= MAX_CUSTOM_MARKERS) {
      setNotice(`Đã đạt tối đa ${MAX_CUSTOM_MARKERS} điểm đánh dấu. Hãy xóa bớt trước khi thêm.`);
      setPlacing(false);
      return;
    }
    const created = onAddCustomMarker(pt);
    if (created) {
      setSelectedId(created.id);
      setEditingPinId(created.id);
      setEditingPinName(created.name);
      setPlacing(false);
      setNotice(`Đã đặt "${created.name}".`);
    }
  };

  const handleStageClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (ignoreClickRef.current) {
      ignoreClickRef.current = false;
      return;
    }
    if (!placing) return;
    const pt = clientToMapUV(event.clientX, event.clientY);
    if (!pt) return;
    placePinAt(pt);
  };

  const handleDoubleClick = () => {
    if (placing) return;
    handleRecenter();
  };

  const scaledW = fitSize.width * view.zoom;
  const scaledH = fitSize.height * view.zoom;
  const invScale = 1 / Math.max(0.75, Math.pow(view.zoom, 0.72));

  const selectedDistance = useMemo(() => {
    if (!selectedMarker || !point) return null;
    return Math.round(mapDistanceMeters(point, { u: selectedMarker.u, v: selectedMarker.v }));
  }, [selectedMarker, point]);

  const isSelectedTracked = useMemo(() => {
    if (!selectedMarker || !progress.waypoint) return false;
    return (
      Math.hypot(progress.waypoint.u - selectedMarker.u, progress.waypoint.v - selectedMarker.v) <
      0.008
    );
  }, [selectedMarker, progress.waypoint]);

  const showOsmOfflineNotice = realMapOn && osmTiles.length > 0 && osmFailedCount >= osmTiles.length;

  return (
    <dialog
      ref={dialogRef}
      className="world-map-dialog"
      aria-labelledby="world-map-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="world-map-frame">
        <header className="world-map-header">
          <div className="world-map-title">
            <MapIcon size={21} aria-hidden="true" />
            <h1 id="world-map-title">Bản đồ Đà Nẵng</h1>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="world-map-icon"
            aria-label="Đóng bản đồ"
            title="Đóng (M / Esc)"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </header>

        <div className="world-map-content">
          <div className="world-map-field">
            <div
              ref={viewportRef}
              className={`world-map-viewport ${placing ? 'is-placing' : ''}`}
              aria-label="Bản đồ tương tác Đà Nẵng"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onClick={handleStageClick}
              onDoubleClick={handleDoubleClick}
            >
              <div
                className="world-map-stage"
                style={{
                  width: `${scaledW}px`,
                  height: `${scaledH}px`,
                  transform: `translate(${view.x}px, ${view.y}px)`,
                }}
              >
                {/* 1. Runtime world-generated pixel-art map texture */}
                {bakedMap ? (
                  <img
                    src={bakedMap.dataUrl}
                    alt="Bản đồ Đà Nẵng dựng từ thế giới game"
                    className="world-map-pixel-layer"
                    draggable={false}
                  />
                ) : (
                  <div className="world-map-fallback-bg" />
                )}

                {/* 2. Optional semi-transparent real OpenStreetMap layer (off by default) */}
                {ENABLE_REAL_MAP_LAYER && realMapOn && (
                  <div className="world-map-osm-layer" aria-hidden="true">
                    {osmTiles.map((tile) => (
                      <img
                        key={tile.key}
                        src={tile.url}
                        alt=""
                        loading="lazy"
                        draggable={false}
                        onError={() => setOsmFailedCount((c) => c + 1)}
                        style={{
                          left: `${tile.leftPct}%`,
                          top: `${tile.topPct}%`,
                          width: `${tile.widthPct}%`,
                          height: `${tile.heightPct}%`,
                        }}
                      />
                    ))}
                  </div>
                )}

                {/* 3. Discovery fog-of-war parchment overlay */}
                <canvas
                  ref={fogCanvasRef}
                  width={MAP_PIXEL_WIDTH}
                  height={MAP_PIXEL_HEIGHT}
                  className="world-map-fog-layer"
                  aria-hidden="true"
                />

                {/* 4. Crisp vector overlays: locked silhouettes, playable border, markers, player, Bơ */}
                <svg
                  className="world-map-svg-overlay"
                  viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                  preserveAspectRatio="none"
                >
                  {/* Faded locked region silhouettes with small lock icons & labels */}
                  <g pointerEvents="none">
                    {LOCKED_REGIONS.map((lr) => {
                      const pts = lr.polygon
                        .map(([wx, wz]) => {
                          const p = worldXZToMap(wx, wz);
                          return `${(p.u * MAP_WIDTH).toFixed(1)},${(p.v * MAP_HEIGHT).toFixed(1)}`;
                        })
                        .join(' ');
                      const lp = worldXZToMap(lr.labelX, lr.labelZ);
                      return (
                        <g key={lr.id} className="world-map-locked-region">
                          <polygon
                            points={pts}
                            fill="#3e4b45"
                            fillOpacity="0.16"
                            stroke="#d6ccae"
                            strokeOpacity="0.48"
                            strokeWidth="2"
                            strokeDasharray="7 6"
                          />
                          <g
                            transform={`translate(${lp.u * MAP_WIDTH} ${lp.v * MAP_HEIGHT}) scale(${invScale})`}
                          >
                            <rect
                              x="-68"
                              y="-14"
                              width="136"
                              height="24"
                              rx="4"
                              fill="#1c2728"
                              fillOpacity="0.72"
                              stroke="#9b947b"
                              strokeWidth="1.2"
                            />
                            <text
                              x="0"
                              y="2"
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="600"
                              fill="#e4d9be"
                              fontFamily="system-ui, sans-serif"
                            >
                              🔒 {lr.name}
                            </text>
                          </g>
                        </g>
                      );
                    })}
                  </g>

                  {/* Explorable playable region glowing outline */}
                  <g pointerEvents="none">
                    {playableMapAreas.map((area, idx) => (
                      <polygon
                        key={idx}
                        points={area
                          .map((p) => `${(p.u * MAP_WIDTH).toFixed(1)},${(p.v * MAP_HEIGHT).toFixed(1)}`)
                          .join(' ')}
                        fill="#f5e3a3"
                        fillOpacity="0.06"
                        stroke="#f6df96"
                        strokeWidth={Math.max(1.8, 3.2 * invScale)}
                        strokeLinejoin="round"
                      />
                    ))}
                  </g>

                  {/* Interactive Markers (Landmarks, Food, Quests, Boards, Bus stops, Custom pins) */}
                  {visibleMarkers.map((m) => {
                    const mx = m.u * MAP_WIDTH;
                    const my = m.v * MAP_HEIGHT;
                    const isSelected = m.id === selectedId;
                    const showLabel = isSelected || view.zoom >= m.minZoom;
                    return (
                      <g
                        key={m.id}
                        className={`world-map-landmark ${placing ? 'world-map-landmark-inactive' : ''}`}
                        transform={`translate(${mx} ${my}) scale(${invScale})`}
                        role="button"
                        tabIndex={placing ? -1 : 0}
                        aria-label={m.name}
                        aria-pressed={isSelected}
                        onClick={(e) => {
                          if (placing || ignoreClickRef.current) return;
                          e.stopPropagation();
                          setSelectedId(m.id);
                          setEditingPinId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(m.id);
                            setEditingPinId(null);
                          }
                        }}
                      >
                        <circle
                          r="15"
                          className="world-map-landmark-target"
                        />
                        {isSelected && (
                          <circle
                            r="13"
                            fill="none"
                            stroke="#ffe394"
                            strokeWidth="2.4"
                            strokeDasharray="4 3"
                          />
                        )}
                        {renderMarkerGlyph(m.icon, m.locked)}
                        {showLabel && (
                          <g transform="translate(0 18)" pointerEvents="none">
                            <text
                              textAnchor="middle"
                              fontSize="11.5"
                              fontWeight="700"
                              fill="#141d21"
                              stroke="#141d21"
                              strokeWidth="3.5"
                              strokeLinejoin="round"
                              fontFamily="system-ui, sans-serif"
                            >
                              {m.name}
                            </text>
                            <text
                              textAnchor="middle"
                              fontSize="11.5"
                              fontWeight="700"
                              fill={m.locked ? '#d2ccb8' : '#fff4d4'}
                              fontFamily="system-ui, sans-serif"
                            >
                              {m.name}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}

                  {/* Active tracked target / destination (gold star) */}
                  {progress.waypoint && (
                    <g
                      data-testid="map-waypoint"
                      transform={`translate(${progress.waypoint.u * MAP_WIDTH} ${progress.waypoint.v * MAP_HEIGHT}) scale(${invScale})`}
                      pointerEvents="none"
                    >
                      <circle r="15" fill="#ffd866" fillOpacity="0.22" />
                      <path
                        d="M0-11 3.1-3.6 11-2.8 5 2.4 6.8 10.2 0 6.1-6.8 10.2-5 2.4-11-2.8-3.1-3.6Z"
                        fill="#ffd44f"
                        stroke="#3a2810"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                    </g>
                  )}

                  {/* Companion Bơ (small sage-green dot) */}
                  {boPoint && (
                    <g
                      data-testid="map-companion-bo"
                      transform={`translate(${boPoint.u * MAP_WIDTH} ${boPoint.v * MAP_HEIGHT}) scale(${invScale})`}
                      pointerEvents="none"
                    >
                      <circle r="9.5" fill="#82cf9c" fillOpacity="0.28" />
                      <circle r="5.5" fill="#52b377" stroke="#eefcf2" strokeWidth="1.8" />
                      {view.zoom >= 1.5 && (
                        <text
                          y="15"
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="700"
                          fill="#d8f7e2"
                          stroke="#102418"
                          strokeWidth="3"
                          paintOrder="stroke"
                          fontFamily="system-ui, sans-serif"
                        >
                          Bơ
                        </text>
                      )}
                    </g>
                  )}

                  {/* Player marker (pulsing blue dot + facing arrow) */}
                  {point && (
                    <g
                      data-testid="map-player"
                      data-world-x={pose.x}
                      data-world-z={pose.z}
                      data-heading={heading}
                      transform={`translate(${point.u * MAP_WIDTH} ${point.v * MAP_HEIGHT}) scale(${invScale})`}
                      pointerEvents="none"
                      aria-label={`Bạn đang ở đây · ${location}`}
                    >
                      <circle r="17" fill="#5ed0ff" className="world-map-player-pulse" />
                      <circle r="8.5" fill="#167cb8" stroke="#e8fbff" strokeWidth="2" />
                      <path
                        d="M0-14 7 6 0 2.5-7 6Z"
                        transform={`rotate(${heading})`}
                        fill="#4bc6f8"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                        strokeLinejoin="round"
                      />
                    </g>
                  )}
                </svg>
              </div>
            </div>

            {/* Compass Rose (top-left) */}
            <div className="world-map-compass" aria-label="La bàn: Bắc ở trên, Đông là biển">
              <svg viewBox="0 0 56 56" width="52" height="52" aria-hidden="true">
                <circle cx="28" cy="28" r="24" fill="#172b32d9" stroke="#bfa46d" strokeWidth="1.5" />
                <polygon points="28,8 32,28 28,24 24,28" fill="#f0c96e" />
                <polygon points="28,48 32,28 28,32 24,28" fill="#899ca1" />
                <polygon points="48,28 28,24 32,28 28,32" fill="#899ca1" />
                <polygon points="8,28 28,24 24,28 28,32" fill="#899ca1" />
                <circle cx="28" cy="28" r="2.2" fill="#fff2cf" />
                <text x="28" y="18" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff0c6" dy="-11">
                  B
                </text>
              </svg>
              <span className="compass-n">B</span>
              <span className="compass-e">Đ</span>
              <span className="compass-s">N</span>
              <span className="compass-w">T</span>
            </div>

            {/* Zoom / Recenter / Optional Real-Map tools (top-right) */}
            <div className="world-map-tools">
              <button
                type="button"
                className="world-map-icon"
                aria-label="Phóng to"
                title="Phóng to (+)"
                disabled={view.zoom >= MAX_ZOOM - 0.01}
                onClick={() => handleZoomBy(1.32)}
              >
                <Plus size={18} />
              </button>
              <button
                type="button"
                className="world-map-icon"
                aria-label="Thu nhỏ"
                title="Thu nhỏ (-)"
                disabled={view.zoom <= MIN_ZOOM + 0.01}
                onClick={() => handleZoomBy(1 / 1.32)}
              >
                <Minus size={18} />
              </button>
              <button
                type="button"
                className="world-map-icon"
                aria-label="Về vị trí người chơi"
                title="Về vị trí của bạn (Nhấp đúp)"
                disabled={!point}
                onClick={handleRecenter}
              >
                <Crosshair size={18} />
              </button>
              {ENABLE_REAL_MAP_LAYER && (
                <button
                  type="button"
                  className={`world-map-real-toggle ${realMapOn ? 'is-active' : ''}`}
                  aria-pressed={realMapOn}
                  title="Bật/tắt lớp bản đồ OpenStreetMap mờ bên trên"
                  onClick={() => {
                    setOsmFailedCount(0);
                    setRealMapOn((v) => !v);
                  }}
                >
                  <Globe size={14} />
                  <span>Bản đồ thật</span>
                </button>
              )}
            </div>

            {/* OSM attribution & offline fallback badge */}
            {ENABLE_REAL_MAP_LAYER && realMapOn && (
              <div className="world-map-attribution">
                {showOsmOfflineNotice
                  ? 'Ngoại tuyến — đang hiển thị bản đồ game'
                  : OSM_ATTRIBUTION}
              </div>
            )}
          </div>

          <aside className="world-map-details">
            <div className="world-map-current">
              <span className="world-map-current-dot" />
              <div>
                <span>Bạn đang ở đây</span>
                <strong>{location}</strong>
              </div>
            </div>

            {selectedMarker && (
              <section className="world-map-landmark-details" aria-live="polite">
                {editingPinId === selectedMarker.id && selectedMarker.category === 'custom' ? (
                  <form
                    className="world-map-rename-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = editingPinName.trim();
                      if (trimmed) {
                        onRenameCustomMarker(selectedMarker.id, trimmed);
                        setNotice(`Đã đổi tên thành "${trimmed}".`);
                      }
                      setEditingPinId(null);
                    }}
                  >
                    <input
                      type="text"
                      maxLength={32}
                      value={editingPinName}
                      onChange={(e) => setEditingPinName(e.target.value)}
                      aria-label="Tên điểm đánh dấu"
                      autoFocus
                    />
                    <button type="submit" className="world-map-mini-btn">
                      Lưu
                    </button>
                  </form>
                ) : (
                  <h2>{selectedMarker.name}</h2>
                )}
                <p className="world-map-status">
                  {selectedMarker.locked ? (
                    <span className="inline-flex items-center gap-1">
                      <Lock size={11} /> Chưa mở khóa
                    </span>
                  ) : selectedMarker.category === 'landmarks' ? (
                    selectedMarker.discovered ? 'Đã khám phá' : 'Có thể khám phá'
                  ) : selectedMarker.category === 'custom' ? (
                    'Điểm đánh dấu của bạn'
                  ) : (
                    MARKER_CATEGORY_META.find((c) => c.id === selectedMarker.category)?.label
                  )}
                  {selectedDistance !== null && ` · ~${selectedDistance}m`}
                </p>
                <p>{selectedMarker.description}</p>

                <div className="world-map-detail-actions">
                  <button
                    type="button"
                    className="world-map-track-btn"
                    onClick={() => {
                      if (isSelectedTracked) {
                        onSetDestination(null, null);
                        setNotice('Đã hủy dẫn đường.');
                      } else {
                        onSetDestination(
                          { u: selectedMarker.u, v: selectedMarker.v },
                          selectedMarker.landmarkId ?? null,
                        );
                        setNotice(`Đã đặt "${selectedMarker.name}" làm điểm đến.`);
                      }
                    }}
                  >
                    <Navigation size={13} />
                    {isSelectedTracked ? 'Bỏ điểm đến' : 'Đặt làm điểm đến'}
                  </button>

                  {selectedMarker.category === 'custom' && editingPinId !== selectedMarker.id && (
                    <div className="world-map-pin-tools">
                      <button
                        type="button"
                        className="world-map-mini-btn"
                        title="Đổi tên"
                        onClick={() => {
                          setEditingPinId(selectedMarker.id);
                          setEditingPinName(selectedMarker.name);
                        }}
                      >
                        <Pencil size={12} /> Đổi tên
                      </button>
                      <button
                        type="button"
                        className="world-map-mini-btn is-danger"
                        title="Xóa điểm đánh dấu"
                        onClick={() => {
                          onDeleteCustomMarker(selectedMarker.id);
                          if (isSelectedTracked) onSetDestination(null, null);
                          setSelectedId(null);
                          setNotice('Đã xóa điểm đánh dấu.');
                        }}
                      >
                        <Trash2 size={12} /> Xóa
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Legend & category toggle buttons */}
            <div className="world-map-legend">
              <span>
                <i className="legend-open" /> Khu vực có thể khám phá
              </span>
              <span>
                <i className="legend-locked" /> Khu vực chưa mở khóa
              </span>
              <span>
                <i className="legend-bo" /> Bơ (bạn đồng hành)
              </span>
              {progress.waypoint && (
                <span>
                  <i className="legend-star" /> Điểm đến đang theo dõi
                </span>
              )}
              <div className="world-map-cat-toggles" role="group" aria-label="Lọc biểu tượng bản đồ">
                {MARKER_CATEGORY_META.map((cat) => {
                  const active = !hiddenCategories.has(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`world-map-cat-btn ${active ? 'is-on' : 'is-off'}`}
                      aria-pressed={active}
                      onClick={() => onToggleCategory(cat.id)}
                    >
                      <span
                        className="cat-swatch"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom marker actions (up to 10) */}
            <div className="world-map-waypoint-actions">
              <button
                type="button"
                className="hd2d-btn"
                aria-pressed={placing}
                onClick={() => {
                  setPlacing((v) => !v);
                  setNotice('');
                }}
              >
                <MapPin size={15} />{' '}
                {placing
                  ? 'Hủy đặt điểm'
                  : `Đặt điểm đánh dấu (${customMarkers.length}/${MAX_CUSTOM_MARKERS})`}
              </button>
              {point && (
                <button
                  type="button"
                  className="world-map-remove"
                  onClick={() => placePinAt(point)}
                >
                  Đặt tại vị trí mình
                </button>
              )}
              {progress.waypoint && (
                <button
                  type="button"
                  className="world-map-remove"
                  onClick={() => {
                    onSetDestination(null, null);
                    setNotice('Đã xóa điểm đến.');
                  }}
                >
                  Xóa điểm đến
                </button>
              )}
            </div>

            <p className="world-map-notice" role="status">
              {notice || (placing ? 'Nhấp lên bản đồ để đặt điểm đánh dấu mới.' : '')}
            </p>
          </aside>
        </div>

        <footer className="world-map-footer">
          <span>Kéo để di chuyển · Cuộn hoặc chụm để thu phóng · Nhấp đúp về vị trí mình</span>
          <kbd>M / Esc</kbd>
        </footer>
      </div>
    </dialog>
  );
}
