import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraDebugPanel } from './components/CameraDebugPanel';
import { DialogueBox } from './components/DialogueBox';
import { HudOverlay } from './components/HudOverlay';
import { WorldMap } from './components/WorldMap';
import { TravelJournal } from './components/TravelJournal';
import { loadPlayer } from './data/playerSave';
import { addTravelPhoto, loadTravelJournal, saveTravelJournal } from './data/travelJournal';
import { MY_KHE_ZONE } from './data/zones';
import type { MapPoint } from './data/worldMap';
import { loadWorldMap, saveWorldMap } from './data/worldMapSave';
import { discoverLandmarks, getWorldMapPlayer, type WorldMapPlayer } from './data/worldMapState';
import {
  createCustomMarker,
  MAX_CUSTOM_MARKERS,
  type CustomMapMarker,
  type MarkerCategory,
} from './map/mapMarkers';
import type { LocalMapImage } from './map/mapRenderer';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { TutorialModal } from './components/TutorialModal';
import { DEFAULT_REGION_ID, getRegionById } from './data/regions';
import { DEFAULT_CAMERA_TUNING } from './engine/cameraRig';
import { GameEngine } from './engine/GameEngine';
import { clamp } from './engine/math';
import { loadRoadTextureImages } from './engine/textures';
import {
  DEFAULT_PLAYER_APPEARANCE,
  PLAYER_HAIR_OPTIONS,
  PLAYER_OUTFIT_OPTIONS,
} from './engine/characters/sprites';
import type {
  CameraTuning,
  DialogueState,
  GameHudSnapshot,
  GamePhase,
  PlayerAppearance,
  QualityLevel,
  RenderStats,
} from './types/game';

const INITIAL_HUD: GameHudSnapshot = {
  zone: MY_KHE_ZONE,
  zoneEntry: null,
  zoneDebug: false,
  timeText: '17:08',
  periodLabel: MY_KHE_ZONE.wording.sunset,
  dayProgress: 17.13 / 24,
  cameraQuarterTurn: 0,
  nearbyPrompt: null,
  nearbyNpcTags: [],
};

const TUTORIAL_STORAGE_KEY = 'dn_ha_cozy_walk_tutorial_seen_v1';
const CAMERA_TUNING_STORAGE_KEY = 'dn_ha_camera_tuning_v1';
const PLAYER_APPEARANCE_STORAGE_KEY = 'dn_ha_player_appearance_v1';
const PLAYER_LOCATOR_STORAGE_KEY = 'dn_ha_player_locator_v1';
const BO_ENABLED_STORAGE_KEY = 'dn_ha_bo_enabled_v1';
const BO_FRIENDSHIP_STORAGE_KEY = 'dn_ha_bo_friendship_v1';

function loadSavedBoEnabled(): boolean {
  try {
    const raw = window.localStorage?.getItem(BO_ENABLED_STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

function saveBoEnabled(enabled: boolean) {
  try {
    window.localStorage?.setItem(BO_ENABLED_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

function loadSavedBoFriendship() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(BO_FRIENDSHIP_STORAGE_KEY) ?? '0');
    const points = typeof saved === 'number' ? saved : saved?.points;
    const rewardedIds: string[] = Array.isArray(saved?.rewardedIds)
      ? saved.rewardedIds.filter((id: unknown) => typeof id === 'string') : [];
    return { points: Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0, rewardedIds };
  } catch {
    return { points: 0, rewardedIds: [] };
  }
}

function saveBoFriendship(points: number, rewardedIds: string[]) {
  try {
    window.localStorage.setItem(BO_FRIENDSHIP_STORAGE_KEY, JSON.stringify({ points, rewardedIds }));
  } catch {
    // Storage may be unavailable.
  }
}

function loadSavedLocatorVisible(): boolean {
  try {
    const raw = window.localStorage?.getItem(PLAYER_LOCATOR_STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

function saveLocatorVisible(visible: boolean) {
  try {
    window.localStorage?.setItem(PLAYER_LOCATOR_STORAGE_KEY, visible ? '1' : '0');
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

function loadSavedPlayerAppearance(): PlayerAppearance {
  try {
    const raw = window.localStorage?.getItem(PLAYER_APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_PLAYER_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<PlayerAppearance>;
    const validHair = PLAYER_HAIR_OPTIONS.some((h) => h.id === parsed.hairStyle);
    const validOutfit = PLAYER_OUTFIT_OPTIONS.some((o) => o.id === parsed.outfitColor);
    return {
      hairStyle: validHair ? parsed.hairStyle! : DEFAULT_PLAYER_APPEARANCE.hairStyle,
      outfitColor: validOutfit ? parsed.outfitColor! : DEFAULT_PLAYER_APPEARANCE.outfitColor,
    };
  } catch {
    return DEFAULT_PLAYER_APPEARANCE;
  }
}

function savePlayerAppearance(appearance: PlayerAppearance) {
  try {
    window.localStorage?.setItem(PLAYER_APPEARANCE_STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

function loadSavedCameraTuning(): CameraTuning {
  try {
    const raw = window.localStorage?.getItem(CAMERA_TUNING_STORAGE_KEY);
    if (!raw) return DEFAULT_CAMERA_TUNING;
    const parsed = JSON.parse(raw) as Partial<CameraTuning>;
    return {
      pitchDeg:
        typeof parsed.pitchDeg === 'number'
          ? clamp(parsed.pitchDeg, 20, 60)
          : DEFAULT_CAMERA_TUNING.pitchDeg,
      fovDeg:
        typeof parsed.fovDeg === 'number'
          ? clamp(parsed.fovDeg, 15, 45)
          : DEFAULT_CAMERA_TUNING.fovDeg,
      distance:
        typeof parsed.distance === 'number'
          ? clamp(parsed.distance, 16, 44)
          : DEFAULT_CAMERA_TUNING.distance,
      heightOffset:
        typeof parsed.heightOffset === 'number'
          ? clamp(parsed.heightOffset, -0.5, 3.0)
          : DEFAULT_CAMERA_TUNING.heightOffset,
      tiltShiftStrength:
        typeof parsed.tiltShiftStrength === 'number'
          ? clamp(parsed.tiltShiftStrength, 0, 6)
          : DEFAULT_CAMERA_TUNING.tiltShiftStrength,
    };
  } catch {
    return DEFAULT_CAMERA_TUNING;
  }
}

function saveCameraTuning(tuning: CameraTuning) {
  try {
    window.localStorage?.setItem(CAMERA_TUNING_STORAGE_KEY, JSON.stringify(tuning));
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [quality, setQuality] = useState<QualityLevel>('low');
  const [volume, setVolume] = useState<number>(0.65);
  const [muted, setMuted] = useState<boolean>(false);
  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [mapProgress, setMapProgress] = useState(loadWorldMap);
  const [mapPlayer, setMapPlayer] = useState<WorldMapPlayer | null>(null);
  const [bakedMap, setBakedMap] = useState<LocalMapImage | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [journal, setJournal] = useState(loadTravelJournal);
  const [photoStatus, setPhotoStatus] = useState('');
  const photoStatusTimer = useRef<number | undefined>(undefined);
  const [dialogue, setDialogue] = useState<DialogueState | null>(null);
  const [showTutorial, setShowTutorial] = useState<boolean>(false);
  const [showCameraDebug, setShowCameraDebug] = useState<boolean>(false);
  const [renderStats, setRenderStats] = useState<RenderStats | null>(null);
  const [cameraTuning, setCameraTuning] = useState<CameraTuning>(() => loadSavedCameraTuning());
  const [playerAppearance, setPlayerAppearance] = useState<PlayerAppearance>(() =>
    loadSavedPlayerAppearance(),
  );
  const [boEnabled, setBoEnabled] = useState<boolean>(() => loadSavedBoEnabled());
  const [boFriendship, setBoFriendship] = useState<number>(() => loadSavedBoFriendship().points);

  const startRequested = useRef(false);

  const handleStartNewGame = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) {
      startRequested.current = true;
      return;
    }
    startRequested.current = false;
    engine.setPhase('playing');
    const seen = window.localStorage?.getItem(TUTORIAL_STORAGE_KEY) === '1';
    if (!seen) {
      setShowTutorial(true);
    }
  }, []);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    document.body.dataset.state = autostart ? 'playing' : 'title';

    let active = true;
    let engine: GameEngine | undefined;
    void loadRoadTextureImages().then((roadImages) => {
      if (!active) return;
      const initialTuning = loadSavedCameraTuning();
      const initialAppearance = loadSavedPlayerAppearance();
      const initialLocatorVisible = loadSavedLocatorVisible();
      const initialBoEnabled = loadSavedBoEnabled();
      const initialBoFriendship = loadSavedBoFriendship();
      document.body.dataset.locator = initialLocatorVisible ? 'on' : 'off';

      const savedPlayer = loadPlayer();
      engine = new GameEngine(
        container,
        savedPlayer?.regionId ?? DEFAULT_REGION_ID,
        'low',
        {
          onPhaseChange: (next) => setPhase(next),
          onHudUpdate: setHud,
          onRenderStats: setRenderStats,
          onPlayerPose: (pose) => {
            setMapPlayer(getWorldMapPlayer(pose));
            setMapProgress((current) => discoverLandmarks(current, pose));
          },
          onMapReady: (nextMap) => setBakedMap(nextMap),
          onDialogueChange: (d) => setDialogue(d),
          onMuteChange: (m) => setMuted(m),
          onCameraDistanceChange: (dist) => {
            setCameraTuning((prev) => {
              if (Math.abs(prev.distance - dist) < 0.05) return prev;
              const next = { ...prev, distance: dist };
              saveCameraTuning(next);
              return next;
            });
          },
          onLocatorToggle: (visible) => {
            document.body.dataset.locator = visible ? 'on' : 'off';
            saveLocatorVisible(visible);
          },
          onBoFriendshipChange: (points, rewardedIds) => {
            setBoFriendship(points);
            saveBoFriendship(points, rewardedIds);
          },
        },
        initialTuning,
        initialAppearance,
        initialLocatorVisible,
        initialBoEnabled,
        initialBoFriendship.points,
        initialBoFriendship.rewardedIds,
        savedPlayer,
        roadImages,
      );
      engineRef.current = engine;

      if (autostart) {
        engine.setPhase('playing');
      } else if (startRequested.current) {
        handleStartNewGame();
      }
    });

    return () => {
      active = false;
      window.clearTimeout(photoStatusTimer.current);
      engine?.dispose();
      engineRef.current = null;
    };
  }, [handleStartNewGame]);

  const changeMapVisibility = useCallback((open: boolean) => {
    if (open && (phase !== 'playing' || showTutorial || journalOpen)) return;
    engineRef.current?.setWorldSuspended(open);
    setMapOpen(open);
  }, [phase, showTutorial, journalOpen]);

  const changeJournalVisibility = (open: boolean) => {
    if (open && (phase !== 'playing' || showTutorial || mapOpen || dialogue)) return;
    engineRef.current?.setWorldSuspended(open);
    setJournalOpen(open);
  };

  const handleCapturePhoto = () => {
    const photo = engineRef.current?.capturePhoto();
    if (!photo) return;
    const next = addTravelPhoto(journal, photo);
    setJournal(next);
    setPhotoStatus(saveTravelJournal(next) ? 'Đã lưu ảnh vào album' : 'Ảnh chỉ lưu trong phiên này');
    window.clearTimeout(photoStatusTimer.current);
    photoStatusTimer.current = window.setTimeout(() => setPhotoStatus(''), 2000);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (journalOpen) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target !== null &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const mapKey = e.code === 'KeyM' && !isTyping;
      if ((mapOpen && (mapKey || e.code === 'Escape')) ||
          (phase === 'playing' && !showTutorial && mapKey)) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) changeMapVisibility(!mapOpen);
        return;
      }
      if (e.code === 'F2' && !mapOpen) {
        e.preventDefault();
        setShowCameraDebug((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [changeMapVisibility, journalOpen, mapOpen, phase, showTutorial]);

  useEffect(() => { saveWorldMap(mapProgress); }, [mapProgress]);

  const handleCameraTuningChange = useCallback((next: CameraTuning) => {
    setCameraTuning(next);
    engineRef.current?.setCameraTuning(next);
    saveCameraTuning(next);
  }, []);

  const handleCameraTuningReset = useCallback(() => {
    setCameraTuning(DEFAULT_CAMERA_TUNING);
    engineRef.current?.setCameraTuning(DEFAULT_CAMERA_TUNING);
    saveCameraTuning(DEFAULT_CAMERA_TUNING);
  }, []);

  const handleAppearanceChange = useCallback((patch: Partial<PlayerAppearance>) => {
    setPlayerAppearance((prev) => {
      const next = { ...prev, ...patch };
      engineRef.current?.setPlayerAppearance(next);
      savePlayerAppearance(next);
      return next;
    });
  }, []);

  const handleCloseTutorial = useCallback(() => {
    setShowTutorial(false);
    try {
      window.localStorage?.setItem(TUTORIAL_STORAGE_KEY, '1');
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, []);

  const handleQualityChange = useCallback((nextQ: QualityLevel) => {
    setQuality(nextQ);
    engineRef.current?.setQuality(nextQ);
  }, []);

  const handleVolumeChange = useCallback((nextV: number) => {
    setVolume(nextV);
    engineRef.current?.setVolume(nextV);
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleToggleBo = useCallback(() => {
    setBoEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setBoEnabled(next);
      saveBoEnabled(next);
      return next;
    });
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setPhase('playing');
  }, []);

  const handleReturnTitle = useCallback(() => {
    setShowTutorial(false);
    engineRef.current?.setPhase('title');
  }, []);

  const handleToggleMinimapRotate = useCallback(() => {
    setMapProgress((current) => ({ ...current, minimapRotate: !current.minimapRotate }));
  }, []);

  const handleSetDestination = useCallback(
    (waypoint: MapPoint | null, landmarkId?: string | null) => {
      setMapProgress((current) => ({
        ...current,
        waypoint: landmarkId ? null : waypoint,
        trackedLandmarkId: landmarkId ?? null,
      }));
    },
    [],
  );

  const handleAddCustomMarker = useCallback(
    (point: MapPoint, name?: string): CustomMapMarker | null => {
      const existing = mapProgress.customMarkers ?? [];
      if (existing.length >= MAX_CUSTOM_MARKERS) return null;
      const marker = createCustomMarker(
        point,
        existing.length,
        mapPlayer?.pose.regionId ?? DEFAULT_REGION_ID,
        name,
      );
      setMapProgress((current) => {
        const list = current.customMarkers ?? [];
        if (list.length >= MAX_CUSTOM_MARKERS) return current;
        return { ...current, customMarkers: [...list, marker] };
      });
      return marker;
    },
    [mapPlayer?.pose.regionId, mapProgress.customMarkers],
  );

  const handleRenameCustomMarker = useCallback((id: string, name: string) => {
    const trimmed = name.trim().slice(0, 32);
    if (!trimmed) return;
    setMapProgress((current) => ({
      ...current,
      customMarkers: (current.customMarkers ?? []).map((m) =>
        m.id === id ? { ...m, name: trimmed } : m,
      ),
    }));
  }, []);

  const handleDeleteCustomMarker = useCallback((id: string) => {
    setMapProgress((current) => ({
      ...current,
      customMarkers: (current.customMarkers ?? []).filter((m) => m.id !== id),
    }));
  }, []);

  const handleToggleMapCategory = useCallback((category: MarkerCategory) => {
    setMapProgress((current) => {
      const list = current.hiddenCategories ?? [];
      const exists = list.includes(category);
      return {
        ...current,
        hiddenCategories: exists ? list.filter((c) => c !== category) : [...list, category],
      };
    });
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b1628]">
      {/* Isolated WebGL canvas mount */}
      <div
        ref={canvasMountRef}
        data-testid="game-canvas-mount"
        className="fixed inset-0 z-0"
      />

      {phase === 'title' && (
        <TitleScreen
          appearance={playerAppearance}
          onChangeAppearance={handleAppearanceChange}
          onStartNewGame={handleStartNewGame}
        />
      )}

      {phase === 'playing' && !mapOpen && !journalOpen && (
        <HudOverlay
          hud={hud}
          muted={muted}
          dialogueOpen={dialogue !== null}
          bakedMap={bakedMap}
          mapPlayer={mapPlayer}
          mapProgress={mapProgress}
          onToggleMinimapRotate={handleToggleMinimapRotate}
          onRotateCamera={(steps) => engineRef.current?.rotateCamera(steps)}
          onToggleMute={handleToggleMute}
          onOpenTutorial={() => setShowTutorial(true)}
          onOpenPause={() => engineRef.current?.setPhase('paused')}
          onOpenMap={() => changeMapVisibility(true)}
          onCapturePhoto={handleCapturePhoto}
          onOpenJournal={() => changeJournalVisibility(true)}
          photoStatus={photoStatus}
          onInteract={() => engineRef.current?.triggerInteract()}
          onJoystickMove={(x, y) => engineRef.current?.setVirtualJoystick(x, y)}
        />
      )}

      {showCameraDebug && !mapOpen && (
        <CameraDebugPanel
          tuning={cameraTuning}
          renderStats={renderStats}
          onChange={handleCameraTuningChange}
          onReset={handleCameraTuningReset}
          onClose={() => setShowCameraDebug(false)}
        />
      )}

      {phase === 'playing' && !mapOpen && dialogue && (
        <DialogueBox
          dialogue={dialogue}
          onAdvance={() => engineRef.current?.triggerInteract()}
          onClose={() => engineRef.current?.closeDialogue()}
        />
      )}

      {mapOpen && mapPlayer && (
        <WorldMap
          bakedMap={bakedMap}
          region={getRegionById(mapPlayer.pose.regionId)}
          player={mapPlayer}
          progress={mapProgress}
          onSetDestination={handleSetDestination}
          onAddCustomMarker={handleAddCustomMarker}
          onRenameCustomMarker={handleRenameCustomMarker}
          onDeleteCustomMarker={handleDeleteCustomMarker}
          onToggleCategory={handleToggleMapCategory}
          onClose={() => changeMapVisibility(false)}
        />
      )}

      {journalOpen && <TravelJournal journal={journal} onClose={() => changeJournalVisibility(false)} />}

      {showTutorial && <TutorialModal onClose={handleCloseTutorial} />}

      {phase === 'paused' && !showTutorial && (
        <PauseModal
          volume={volume}
          muted={muted}
          quality={quality}
          boEnabled={boEnabled}
          boFriendship={boFriendship}
          onVolumeChange={handleVolumeChange}
          onToggleMute={handleToggleMute}
          onQualityChange={handleQualityChange}
          onToggleBo={handleToggleBo}
          onResume={handleResume}
          onOpenTutorial={() => setShowTutorial(true)}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </div>
  );
}
