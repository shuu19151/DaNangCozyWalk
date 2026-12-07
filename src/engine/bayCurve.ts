/**
 * Gentle bay curve offset along +Z for x > 24 so the Võ Nguyên Giáp coastline,
 * sandy beach, palm median, and sea curve naturally toward Sơn Trà peninsula.
 * Playable region (x in [-18.5..18.5]) remains 100% straight and unchanged.
 */
export function getBayCurveOffsetZ(x: number): number {
  if (x <= 24) return 0;
  const t = Math.min(1, (x - 24) / 76);
  return t * t * 28;
}

export function getBayCurveSlope(x: number): number {
  if (x <= 24 || x >= 100) return 0;
  const t = (x - 24) / 76;
  return (2 * t * 28) / 76;
}
