import { COASTAL_ROAD_EDGES } from './roadDimensions';

export const AVENUE_START_Z = COASTAL_ROAD_EDGES.landRoadZ;
export const AVENUE_SECOND_JUNCTION_Z = -108;

export const AVENUE_BEND_START = 112;
export const AVENUE_BEND_ANGLE = Math.PI / 4;
export const AVENUE_BEND_RADIUS = 52;
export const AVENUE_BEND_END = AVENUE_BEND_START + AVENUE_BEND_RADIUS * AVENUE_BEND_ANGLE;

export const AVENUE_JUNCTION_DISTANCE = AVENUE_BEND_END + 24;

const bendEndX = AVENUE_BEND_RADIUS * (1 - Math.cos(AVENUE_BEND_ANGLE));
const bendEndZ =
  AVENUE_START_Z - AVENUE_BEND_START - AVENUE_BEND_RADIUS * Math.sin(AVENUE_BEND_ANGLE);
const straightAfterBend = AVENUE_JUNCTION_DISTANCE - AVENUE_BEND_END;

export const NGO_QUYEN_JUNCTION = {
  x: bendEndX + straightAfterBend * Math.sin(AVENUE_BEND_ANGLE),
  z: bendEndZ - straightAfterBend * Math.cos(AVENUE_BEND_ANGLE),
  heading: AVENUE_BEND_ANGLE,
};

export const AVENUE_ROUTE_LENGTH = AVENUE_JUNCTION_DISTANCE + 28;
export const NGO_QUYEN_ARM_LENGTH = 56;
export const NGO_QUYEN_CROSSWALK_DISTANCE = 15.5;
export const NGO_QUYEN_STOP_DISTANCE = 18.5;
export const NGO_QUYEN_SIGNAL_OFFSET = 5;
