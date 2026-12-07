import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;

interface StaticBox {
  width: number;
  height: number;
  depth: number;
  x: number;
  y: number;
  z: number;
}

const CELL_SIZE = 40;
const SOURCE_BOUNDS = 'staticBoxSourceBounds';

export function getStaticBoxSourceBounds(geometry: THREE.BufferGeometry): readonly THREE.Box3[] | undefined {
  return geometry.userData[SOURCE_BOUNDS];
}

/** Batch nearby opaque boxes so a single object can still be culled per block. */
export function createStaticBoxBatch(group: THREE.Group, trackGeo: TrackGeometry) {
  const buckets = new Map<THREE.Material, Map<string, { castShadow: boolean; boxes: StaticBox[] }>>();

  function add(
    width: number, height: number, depth: number,
    x: number, y: number, z: number, material: THREE.Material, castShadow = false,
  ) {
    const cells = buckets.get(material) ?? new Map();
    const key = `${Math.floor(x / CELL_SIZE)}:${Math.floor(z / CELL_SIZE)}:${castShadow}`;
    const bucket = cells.get(key) ?? { castShadow, boxes: [] };
    bucket.boxes.push({ width, height, depth, x, y, z });
    cells.set(key, bucket);
    buckets.set(material, cells);
  }

  function flush() {
    for (const [material, cells] of buckets) {
      for (const { boxes, castShadow } of cells.values()) {
        if (boxes.length === 1) {
          const { width, height, depth, x, y, z } = boxes[0];
          const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width, height, depth)), material);
          mesh.position.set(x, y, z);
          mesh.castShadow = castShadow;
          mesh.receiveShadow = true;
          group.add(mesh);
          continue;
        }

        const parts = boxes.map(({ width, height, depth, x, y, z }) => {
          const geometry = new THREE.BoxGeometry(width, height, depth).translate(x, y, z);
          geometry.computeBoundingBox();
          return geometry;
        });
        // A single material draws the full buffer. The map capture uses groups and
        // source bounds to classify each original box independently.
        const geometry = trackGeo(mergeGeometries(parts, true));
        geometry.userData[SOURCE_BOUNDS] = parts.map((part) => part.boundingBox!);
        geometry.computeBoundingSphere();
        for (const part of parts) part.dispose();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
    buckets.clear();
  }

  return { add, flush };
}
