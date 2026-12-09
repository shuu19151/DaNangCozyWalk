import type { ColliderAABB } from '../../types/game';
import type { VehicleInstance } from './vehicles';

interface Pedestrian {
  x: number;
  z: number;
  radius: number;
}

interface VehiclePose {
  x: number;
  z: number;
  yaw: number;
}

type SamplePose<T> = (path: T, distance: number, out: VehiclePose) => void;

export class PedestrianTraffic {
  readonly pedestrians: Pedestrian[] = [];
  readonly colliders: ColliderAABB[] = [];

  private readonly player = { x: 0, z: 0, radius: 0.42 };
  private readonly companion = { x: 0, z: 0, radius: 0.38 };
  private readonly pose = { x: 0, z: 0, yaw: 0 };
  private readonly bodies = new WeakMap<VehicleInstance, ColliderAABB>();
  private nextId = 0;

  beginFrame(playerX?: number, playerZ?: number, boX?: number, boZ?: number) {
    this.pedestrians.length = 0;
    this.colliders.length = 0;
    if (playerX !== undefined && playerZ !== undefined) {
      this.player.x = playerX;
      this.player.z = playerZ;
      this.pedestrians.push(this.player);
    }
    if (boX !== undefined && boZ !== undefined) {
      this.companion.x = boX;
      this.companion.z = boZ;
      this.pedestrians.push(this.companion);
    }
  }

  isClear(vehicle: Pick<VehicleInstance, 'width' | 'length'>, x: number, z: number, yaw: number, margin = 0): boolean {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    for (const pedestrian of this.pedestrians) {
      const dx = pedestrian.x - x;
      const dz = pedestrian.z - z;
      const lateral = Math.max(0, Math.abs(cos * dx - sin * dz) - vehicle.width / 2);
      const longitudinal = Math.max(0, Math.abs(sin * dx + cos * dz) - vehicle.length / 2);
      if (lateral * lateral + longitudinal * longitudinal < (pedestrian.radius + margin) ** 2) return false;
    }
    return true;
  }

  speedLimit<T>(vehicle: Pick<VehicleInstance, 'width' | 'length'>, speed: number, path: T, sample: SamplePose<T>): number {
    if (!this.pedestrians.length) return speed;
    const lookAhead = Math.min(12, Math.max(2, speed * speed / 12 + 1));
    sample(path, 0, this.pose);
    const { x, z } = this.pose;
    const range = lookAhead * 1.4 + vehicle.length + 2;
    if (!this.pedestrians.some((ped) => Math.abs(ped.x - x) < range && Math.abs(ped.z - z) < range)) return speed;
    for (let d = 0.5; d <= lookAhead; d += 0.5) {
      sample(path, d, this.pose);
      if (!this.isClear(vehicle, this.pose.x, this.pose.z, this.pose.yaw, 0.45)) {
        return Math.min(speed, Math.sqrt(12 * Math.max(0, d - 0.85)));
      }
    }
    return speed;
  }

  limitTravel<T>(vehicle: Pick<VehicleInstance, 'width' | 'length'>, distance: number, path: T, sample: SamplePose<T>): number {
    if (!this.pedestrians.length || distance <= 0) return distance;
    // Check the midpoint as well as the endpoint so a vehicle can't step
    // through a pedestrian around the inside of a turn.
    for (let step = 1; step <= 2; step++) {
      sample(path, distance * step * 0.5, this.pose);
      if (!this.isClear(vehicle, this.pose.x, this.pose.z, this.pose.yaw, 0.08)) return 0;
    }
    return distance;
  }

  record(vehicle: VehicleInstance) {
    if (!vehicle.group.visible) return;
    let collider = this.bodies.get(vehicle);
    if (!collider) {
      collider = { id: 'traffic-' + this.nextId++, minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
      this.bodies.set(vehicle, collider);
    }
    const { x, z } = vehicle.group.position;
    collider.minX = x - vehicle.width / 2;
    collider.maxX = x + vehicle.width / 2;
    collider.minZ = z - vehicle.length / 2;
    collider.maxZ = z + vehicle.length / 2;
    collider.yaw = vehicle.group.rotation.y;
    this.colliders.push(collider);
  }
}
