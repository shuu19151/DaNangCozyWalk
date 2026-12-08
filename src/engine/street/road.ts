import { InstancedMesh, Mesh, Object3D, PlaneGeometry } from 'three';
import type { BufferGeometry, Group, Material } from 'three';
import type { RoadProfile } from '../../data/roadProfiles';
import { buildRoadStrip } from './roadStrip';
import type { RoadCenterline, RoadStripPoint, StripUV } from './roadStrip';

export interface RoadStripSamples {
  stations: readonly number[];
  projectUV: StripUV;
}

interface LaneDashes {
  offsets: readonly number[];
  interval: number;
  width: number;
  length: number;
  height: number;
}

type TrackGeometry = <T extends BufferGeometry>(geometry: T) => T;

/** Build the runs of a road profile in the caller's order, leaving junction geometry to the caller. */
export function buildRoad<Band extends string, Surface extends string>(
  centerline: RoadCenterline,
  profile: RoadProfile<Band, Surface>,
  group: Group,
  materials: Readonly<Record<Surface, Material>>,
  trackGeometry: TrackGeometry,
) {
  function createBand(name: Band, { stations, projectUV }: RoadStripSamples): BufferGeometry {
    const { edges: [a, b], height } = profile.bands[name];
    // Some roads orient the texture from the outer edge toward the median.
    // Use ascending offsets for upward winding, and reverse V's edge index to match.
    const geometry = a <= b
      ? buildRoadStrip(stations, centerline, [a, b], height, projectUV)
      : buildRoadStrip(stations, centerline, [b, a], height,
        (point, i, edge, uv) => projectUV(point, i, edge === 0 ? 1 : 0, uv));
    return trackGeometry(geometry);
  }

  function addBand(name: Band, samples: RoadStripSamples, receiveShadow = false) {
    const mesh = new Mesh(createBand(name, samples), materials[profile.bands[name].surface]);
    mesh.receiveShadow = receiveShadow;
    group.add(mesh);
  }

  function addLaneDashes(
    { offsets, interval, width, length, height }: LaneDashes,
    from: number,
    to: number,
    material: Material,
    accepts: (point: RoadStripPoint) => boolean,
  ) {
    const marks: RoadStripPoint[] = [];
    const point = { x: 0, z: 0, heading: 0 };
    for (let station = from; station < to; station += interval) {
      for (const offset of offsets) {
        centerline(station, offset, point);
        if (accepts(point)) marks.push({ ...point });
      }
    }
    const mesh = new InstancedMesh(
      trackGeometry(new PlaneGeometry(width, length).rotateX(-Math.PI / 2)), material, marks.length,
    );
    const transform = new Object3D();
    marks.forEach(({ x, z, heading }, index) => {
      transform.position.set(x, height, z);
      transform.rotation.y = -heading;
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  return { createBand, addBand, addLaneDashes };
}
