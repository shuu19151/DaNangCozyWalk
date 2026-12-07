export const EAST_SEA_PARK = {
  halfWidth: 17,
  bridgeX: -48,
  rearZ: -16.2,
  /** Half-width of the grand inland boulevard (27 tiles total: 3-4 lanes each way + wide planted median). */
  avenueHalfWidth: 13.5,
  /** Far inland reach of the straight boulevard toward the horizon haze. */
  avenueEndZ: -210,
  /** Second major signalized intersection (roundabout island + crosswalks). */
  secondJunctionZ: -108,
  sideStreetXs: [-59, 59],
  /** Near-junction low/mid-rise blocks are now built directly with setbacks inside cityBoulevard.ts. */
  boulevardBlocks: [] as Array<{
    x: number;
    z: number;
    width: number;
    depth: number;
    floors: number;
    wall: string;
  }>,
  /** Relocated farther down the avenue behind wide setbacks with gaps between them. */
  towers: [
    { x: -42, z: -138, width: 14, depth: 15, floors: 18, glass: '#4c6d85' },
    { x: 40, z: -146, width: 15, depth: 16, floors: 20, glass: '#446782' },
    { x: -46, z: -178, width: 16, depth: 16, floors: 25, glass: '#567891' },
    { x: 44, z: -186, width: 16, depth: 17, floors: 27, glass: '#4d718a' },
  ],
  coastalHotels: [
    // X follows the boulevard. Setbacks are measured from the same curve as the road.
    { x: 55, setback: 48, width: 10, depth: 15, floors: 24, bays: 3, balcony: 0.12, glass: '#6295b4' },
    { x: 71, setback: 52, width: 17, depth: 20, floors: 33, bays: 6, balcony: 0.46, glass: '#59818f' },
    { x: 90, setback: 53, width: 18, depth: 21, floors: 36, bays: 7, balcony: 0.18, glass: '#516c7d' },
    { x: 102, setback: 80, width: 11, depth: 16, floors: 22, bays: 4, balcony: 0.32, glass: '#718ea1' },
  ],
};
