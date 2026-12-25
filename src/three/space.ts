import { PerspectiveCamera, Vector3 } from 'three';
import { STAGE, type Point } from '../stage';

/** Stage pixels in one world unit. */
export const UNIT = 100;
const DISTANCE = 14;

/** Places a stage point in the world, on the plane z = 0 unless told otherwise. */
export const toWorld = (p: Point, z = 0) =>
  new Vector3((p.x - STAGE.w / 2) / UNIT, (STAGE.h / 2 - p.y) / UNIT, z);

/**
 * A camera that shows the plane z = 0 exactly as the stage. Whatever the child
 * touches there in the game logic is what they see their hand on.
 */
export function stageCamera(): PerspectiveCamera {
  const half = STAGE.h / UNIT / 2;
  const fov = (Math.atan(half / DISTANCE) * 360) / Math.PI;
  const camera = new PerspectiveCamera(fov, STAGE.w / STAGE.h, 0.5, 150);
  camera.position.z = DISTANCE;
  return camera;
}

/** How much larger something at depth z must be to cover the same view. */
export const coverAt = (z: number) => (DISTANCE - z) / DISTANCE;
