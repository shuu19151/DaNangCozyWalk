import artworkUrl from '../data/danang-cozy-map.svg';
import { mapLandmarks, type MapLandmark } from '../data/mapLandmarks';
import { MAP_HEIGHT, MAP_WIDTH, playableMapAreas } from '../data/worldMap';

interface Props {
  selected: string | null;
  discovered: string[];
  placing: boolean;
  onSelect: (landmark: MapLandmark) => void;
}

export function WorldMapArtwork({ selected, discovered, placing, onSelect }: Props) {
  const playablePolygons = playableMapAreas.map((points) =>
    points.map(({ u, v }) => `${u * MAP_WIDTH},${v * MAP_HEIGHT}`).join(' '),
  );

  return (
    <>
      <defs>
        <clipPath id="map-playable">
          {playablePolygons.map((points, index) => <polygon key={index} points={points} />)}
        </clipPath>
        <mask id="map-unavailable" maskUnits="userSpaceOnUse" x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT}>
          <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="white" />
          {playablePolygons.map((points, index) => <polygon key={index} points={points} fill="black" />)}
        </mask>
      </defs>
      <image id="map-artwork" href={artworkUrl} width={MAP_WIDTH} height={MAP_HEIGHT} pointerEvents="none" />
      <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="#192c36" opacity=".23" mask="url(#map-unavailable)" pointerEvents="none" />
      <g clipPath="url(#map-playable)" fill="none" stroke="#f6deb0" strokeWidth="2.6" opacity=".88" pointerEvents="none">
        {playablePolygons.map((points, index) => <polygon key={index} points={points} />)}
      </g>
      {mapLandmarks.map((landmark) => (
        <g
          key={landmark.id}
          role="button"
          tabIndex={placing ? -1 : 0}
          aria-label={landmark.name}
          aria-pressed={selected === landmark.id}
          className={`world-map-landmark ${placing ? 'world-map-landmark-inactive' : ''}`}
          transform={`translate(${landmark.hotspot.x} ${landmark.hotspot.y})`}
          onClick={(event) => {
            if (placing) return;
            event.stopPropagation();
            onSelect(landmark);
          }}
          onKeyDown={(event) => {
            if (!placing && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              onSelect(landmark);
            }
          }}
        >
          <rect className="world-map-landmark-target" x="-5" y="-12" width={landmark.hotspot.width} height="25" rx="4" />
          {discovered.includes(landmark.id) && <circle cx={landmark.hotspot.width - 4} cy="-8" r="4" fill="#f8d980" stroke="#395046" />}
        </g>
      ))}
    </>
  );
}
