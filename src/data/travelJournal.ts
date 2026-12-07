import { MY_KHE_ZONE, getZoneById, type ZoneId, type ZonePeriod } from './zones';

export interface PhotoLocation {
  zoneId: ZoneId;
  time: string;
  period: ZonePeriod;
}

export interface TravelPhoto extends PhotoLocation {
  id: string;
  image: string;
}

interface Postcard extends PhotoLocation {
  image: string;
}

export interface TravelJournal {
  photos: TravelPhoto[];
  postcards: Postcard[];
  sunsetComplete: boolean;
}

const KEY = 'dn_ha_travel_journal_v1';
export const ALBUM_LIMIT = 24;
export const SUNSET_QUEST = {
  zoneId: MY_KHE_ZONE.id,
  period: 'sunset',
  label: 'Chụp một ảnh lúc hoàng hôn ở Bãi biển Mỹ Khê',
} as const;

export function photoCaption(location: PhotoLocation): string {
  const zone = getZoneById(location.zoneId)!;
  return `${zone.name} · ${location.time} · ${zone.wording[location.period]}`;
}

export function addTravelPhoto(journal: TravelJournal, photo: TravelPhoto): TravelJournal {
  return {
    photos: [photo, ...journal.photos].slice(0, ALBUM_LIMIT),
    postcards: journal.postcards.some(({ zoneId }) => zoneId === photo.zoneId)
      ? journal.postcards
      : [...journal.postcards, { zoneId: photo.zoneId, time: photo.time, period: photo.period, image: photo.image }],
    sunsetComplete: journal.sunsetComplete ||
      (photo.zoneId === SUNSET_QUEST.zoneId && photo.period === SUNSET_QUEST.period),
  };
}

function validImage(raw: unknown): boolean {
  return typeof raw === 'string' && raw.startsWith('data:image/jpeg;base64,');
}

function validLocation(raw: unknown): raw is PhotoLocation {
  if (!raw || typeof raw !== 'object') return false;
  const value = raw as Partial<PhotoLocation>;
  const zone = getZoneById(value.zoneId);
  return !!zone && typeof value.time === 'string' && /^\d\d:\d\d$/.test(value.time) &&
    typeof value.period === 'string' && Object.hasOwn(zone.wording, value.period);
}

export function loadTravelJournal(): TravelJournal {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    return {
      photos: Array.isArray(saved.photos) ? saved.photos.filter((photo: TravelPhoto) =>
        validLocation(photo) && typeof photo.id === 'string' &&
        validImage(photo.image),
      ).slice(0, ALBUM_LIMIT) : [],
      postcards: Array.isArray(saved.postcards) ? saved.postcards.filter((postcard: Postcard) =>
        validLocation(postcard) && validImage(postcard.image),
      ) : [],
      sunsetComplete: saved.sunsetComplete === true,
    };
  } catch {
    return { photos: [], postcards: [], sunsetComplete: false };
  }
}

export function saveTravelJournal(journal: TravelJournal): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(journal));
    return true;
  } catch {
    return false;
  }
}
