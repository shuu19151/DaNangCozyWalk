import { useEffect, useMemo, useRef, useState } from 'react';
import { Compass } from 'lucide-react';
import { LOCAL_MAP_VIEW, projectMapPoint, toLocalMapPoint } from '../data/mapProjection';
import { mapToWorldXZ } from '../data/worldMap';
import { getMapWaypoint, type WorldMapPlayer, type WorldMapProgress } from '../data/worldMapState';
import { decodeDiscoveryMask, drawDiscoveryFogCanvas } from '../map/discovery';
import type { LocalMapImage } from '../map/mapRenderer';
import { computeEdgeCompassArrow } from '../map/mapUI';

interface MinimapProps {
  bakedMap: LocalMapImage | null;
  player: WorldMapPlayer | null;
  progress: WorldMapProgress;
  onToggleRotate: () => void;
  onOpenMap: () => void;
}

/**
 * Compact corner HUD minimap sharing the exact cached runtime-generated map texture
 * and fog-of-war discovery mask with the full map screen. Supports North-up or
 * rotate-with-camera (Q/E) orientation.
 */
export function Minimap({
  bakedMap,
  player,
  progress,
  onToggleRotate,
  onOpenMap,
}: MinimapProps) {
  const fogCanvasRef = useRef<HTMLCanvasElement>(null);
  const rotateWithCamera = Boolean(progress.minimapRotate);
  const point = player?.point ? toLocalMapPoint(player.point) : undefined;
  const hasMap = Boolean(bakedMap && point);

  // Paint the fog when the map image arrives, then when the revealed area changes.
  useEffect(() => {
    const canvas = fogCanvasRef.current;
    if (!canvas) return;
    const mask = decodeDiscoveryMask(progress.revealedMask);
    drawDiscoveryFogCanvas(mask, canvas);
  }, [hasMap, progress.revealedMask]);

  const waypoint = getMapWaypoint(progress);
  const localWaypoint = waypoint ? toLocalMapPoint(waypoint) : null;
  const pose = player?.pose;
  const heading = player?.heading ?? 0;

  const boPoint = useMemo(() => {
    if (!pose?.boEnabled || typeof pose.boX !== 'number' || typeof pose.boZ !== 'number') {
      return null;
    }
    return projectMapPoint(LOCAL_MAP_VIEW, pose.boX, pose.boZ);
  }, [pose?.boEnabled, pose?.boX, pose?.boZ]);

  // Map size in CSS pixels inside the rounded frame (~2.25x zoom on local area)
  const mapCssW = LOCAL_MAP_VIEW.width * 2.25;
  const mapCssH = LOCAL_MAP_VIEW.height * 2.25;

  const playerPxX = (point?.u ?? 0.56) * mapCssW;
  const playerPxY = (point?.v ?? 0.54) * mapCssH;

  // When rotating with camera, align the camera's XZ forward direction to UP (12 o'clock)
  const yaw = pose?.cameraYaw ?? 0;
  const cameraForwardDeg = (Math.atan2(-Math.cos(yaw), -Math.sin(yaw)) * 180) / Math.PI;
  const mapRotationDeg = rotateWithCamera ? -cameraForwardDeg : 0;

  if (!bakedMap || !player || !point) return null;

  return (
    <div className="pointer-events-auto relative select-none">
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenMap();
        }}
        aria-label="Mở bản đồ đầy đủ (M)"
        title="Bản đồ nhỏ — Nhấp để mở (M)"
        className="group relative block w-[112px] h-[112px] sm:w-[138px] sm:h-[138px] rounded-md overflow-hidden border-2 border-[#bfa267] bg-[#1a343d] shadow-[0_6px_22px_rgba(6,15,20,0.68)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f5da8f]"
      >
        {/* Inner parchment bevel */}
        <div
          className="absolute left-1/2 top-1/2 origin-top-left will-change-transform"
          style={{
            width: `${mapCssW}px`,
            height: `${mapCssH}px`,
            transform: `rotate(${mapRotationDeg.toFixed(2)}deg) translate(${(-playerPxX).toFixed(1)}px, ${(-playerPxY).toFixed(1)}px)`,
          }}
        >
          <img
            src={bakedMap.imageUrl}
            alt=""
            draggable={false}
            className="absolute inset-0 w-full h-full block"
            style={{ imageRendering: 'pixelated' }}
          />
          <canvas
            ref={fogCanvasRef}
            width={LOCAL_MAP_VIEW.width}
            height={LOCAL_MAP_VIEW.height}
            className="absolute inset-0 w-full h-full block pointer-events-none"
            style={{ imageRendering: 'pixelated' }}
          />

          {/* Companion Bơ dot */}
          {boPoint && (
            <span
              className="absolute w-2.5 h-2.5 rounded-full bg-[#52b377] border border-[#eefcf2] shadow"
              style={{
                left: `${boPoint.u * 100}%`,
                top: `${boPoint.v * 100}%`,
                transform: 'translate(-50%, -50%)',
              }}
            />
          )}

          {/* Tracked destination star */}
          {localWaypoint && (
            <svg
              viewBox="-12 -12 24 24"
              className="absolute w-4 h-4 overflow-visible"
              style={{
                left: `${localWaypoint.u * 100}%`,
                top: `${localWaypoint.v * 100}%`,
                transform: `translate(-50%, -50%) rotate(${(-mapRotationDeg).toFixed(1)}deg)`,
              }}
              aria-hidden="true"
            >
              <path
                d="M0-9 2.6-3 9-2.3 4.2 2 5.7 8.4 0 5-5.7 8.4-4.2 2-9-2.3-2.6-3Z"
                fill="#ffd44f"
                stroke="#3a2810"
                strokeWidth="1.8"
              />
            </svg>
          )}
        </div>

        {/* Center player dot + facing arrow */}
        <svg
          viewBox="-16 -16 32 32"
          className="absolute left-1/2 top-1/2 w-6 h-6 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <circle r="11" fill="#5ed0ff" opacity="0.28" />
          <circle r="5.5" fill="#167cb8" stroke="#e8fbff" strokeWidth="1.6" />
          <path
            d="M0-10 5 4 0 1.8-5 4Z"
            transform={`rotate(${(heading + mapRotationDeg).toFixed(1)})`}
            fill="#4bc6f8"
            stroke="#ffffff"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </svg>

        {/* North badge orbiting around the rim when rotating */}
        <span
          className="absolute top-1 left-1.5 px-1 rounded-[2px] text-[9px] font-extrabold leading-tight bg-[#122229cc] text-[#f7da88] border border-[#7d6840]/80 pointer-events-none"
        >
          {rotateWithCamera ? 'XOAY' : 'B ↑'}
        </span>

        {/* Key hint badge */}
        <span className="absolute bottom-1 left-1.5 px-1 rounded-[2px] text-[9px] font-bold leading-tight bg-[#122229cc] text-[#eadfbd] border border-[#5f6b69]/70 pointer-events-none">
          M
        </span>

        {/* Soft edge vignette */}
        <div className="absolute inset-0 rounded-md ring-1 ring-inset ring-[#fff1cc]/25 shadow-[inset_0_0_14px_rgba(9,20,25,0.55)] pointer-events-none" />
      </button>

      <div className="hd2d-panel-soft mt-1 w-[112px] sm:w-[138px] rounded-sm px-1 text-center text-[10px] leading-tight text-[#fff3d1]">
        {player.location}
      </div>

      {/* North-up / Rotate-with-camera toggle button */}
      <button
        type="button"
        tabIndex={-1}
        aria-pressed={rotateWithCamera}
        aria-label={rotateWithCamera ? 'Khóa hướng Bắc cho bản đồ nhỏ' : 'Xoay bản đồ nhỏ theo camera'}
        title={rotateWithCamera ? 'Đang xoay theo camera (nhấp để cố định Bắc)' : 'Đang cố định hướng Bắc (nhấp để xoay theo camera)'}
        onClick={(e) => {
          e.stopPropagation();
          e.currentTarget.blur();
          onToggleRotate();
        }}
        className={`absolute -top-2 -right-2 w-6 h-6 rounded-full flex items-center justify-center border shadow cursor-pointer transition-colors ${
          rotateWithCamera
            ? 'bg-[#e8c670] text-[#1c1a12] border-[#fff0c4]'
            : 'bg-[#172b33] text-[#f2dfb0] border-[#9e8658] hover:border-[#f4d892]'
        }`}
      >
        <Compass size={13} aria-hidden="true" />
      </button>
    </div>
  );
}

interface ScreenEdgeCompassProps {
  player: WorldMapPlayer | null;
  progress: WorldMapProgress;
}

/**
 * Faint cozy compass arrow at the screen edge pointing toward the player's
 * tracked map destination ("Đặt làm điểm đến").
 */
export function ScreenEdgeCompass({ player, progress }: ScreenEdgeCompassProps) {
  const [screen, setScreen] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => setScreen({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const waypoint = getMapWaypoint(progress);
  if (!player || !waypoint) return null;
  const target = mapToWorldXZ(waypoint);
  const arrow = computeEdgeCompassArrow(
    player.pose.x,
    player.pose.z,
    target.x,
    target.z,
    player.pose.cameraYaw ?? 0,
    screen.w,
    screen.h,
  );

  if (!arrow.visible) return null;

  return (
    <div
      className="fixed pointer-events-none z-10 flex flex-col items-center gap-0.5 opacity-65 transition-opacity"
      style={{
        left: `${Math.round(arrow.x)}px`,
        top: `${Math.round(arrow.y)}px`,
        transform: 'translate(-50%, -50%)',
      }}
      aria-hidden="true"
    >
      <svg
        viewBox="-14 -14 28 28"
        className="w-7 h-7 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
        style={{ transform: `rotate(${arrow.angleDeg.toFixed(1)}deg)` }}
      >
        <path
          d="M0-11 8 7 0 3-8 7Z"
          fill="#ffd86b"
          stroke="#2d200c"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
      <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold tabular-nums bg-[#112028b8] text-[#ffebb2] border border-[#c9a857]/60 leading-none">
        {Math.round(arrow.distanceTiles)}m
      </span>
    </div>
  );
}
