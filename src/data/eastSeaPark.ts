export const EAST_SEA_PARK = {
  halfWidth: 17,
  bridgeX: -48,
  rearZ: -16.2,
  avenueHalfWidth: 7,
  avenueEndZ: -67,
  sideStreetXs: [-59, -13],
  boulevardBlocks: [
    { x: -17.5, z: -37.7, width: 3.8, depth: 4.2, floors: 3, wall: '#d8ae92' },
    { x: 12.3, z: -37.0, width: 4.5, depth: 3.6, floors: 3, wall: '#ccba95' },
    { x: -18.7, z: -61.9, width: 4.6, depth: 3.5, floors: 4, wall: '#c0c8ae' },
    { x: 13.5, z: -61.6, width: 5.8, depth: 3.8, floors: 5, wall: '#b2c5cb' },
  ],
  towers: [
    { x: -43, z: -52, width: 17, depth: 19, floors: 27, glass: '#436179' },
    { x: -24, z: -50, width: 15, depth: 20, floors: 32, glass: '#385b75' },
    { x: 18, z: -49, width: 15, depth: 18, floors: 25, glass: '#446782' },
    { x: 38, z: -51, width: 21, depth: 21, floors: 34, glass: '#366580' },
  ],
  coastalHotels: [
    // X follows the boulevard. Setbacks are measured from the same curve as the road.
    { x: 55, setback: 48, width: 10, depth: 15, floors: 24, bays: 3, balcony: 0.12, glass: '#6295b4' },
    { x: 71, setback: 52, width: 17, depth: 20, floors: 33, bays: 6, balcony: 0.46, glass: '#59818f' },
    { x: 90, setback: 53, width: 18, depth: 21, floors: 36, bays: 7, balcony: 0.18, glass: '#516c7d' },
    { x: 102, setback: 80, width: 11, depth: 16, floors: 22, bays: 4, balcony: 0.32, glass: '#718ea1' },
  ],
};
