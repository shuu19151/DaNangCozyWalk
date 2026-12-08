/**
 * One scene unit is approximately 1 m (see buildings/scale.ts).
 * The GPS projection uses map tiles (40 m each, one per base map pixel).
 * Scene metres are the common coordinate system. Base map pixels are a
 * viewport resolution and do not change the scale of the scene.
 */
export const SCENE_METERS_PER_UNIT = 1;
export const MAP_METERS_PER_UNIT = 40;
