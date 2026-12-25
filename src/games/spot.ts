import { trunk } from '../figure';
import { STAGE, clamp, middle, type Point } from '../stage';
import type { PlayerState } from '../tracking';

/** How players are shown in games that put everyone on a fixed spot, in the same size. */
export const SPOT = { ground: 765, torso: 150 };

/** Where a player stands when in the middle. */
export class Home {
  private x: number | null = null;

  /** `place` is where they should be, which is not always where they are. */
  constructor(private place = STAGE.w / 2) {}

  reset() {
    this.x = null;
  }

  /** How far the player is from the middle, in torsos. Leaning counts too. */
  offset({ joints, torso }: PlayerState) {
    if (!trunk(joints)) return 0;
    const { x } = middle(joints.leftShoulder!, joints.rightShoulder!);
    // Never far from the place, or stepping aside would leave the picture.
    this.x ??= clamp(x, this.place - 0.8 * torso, this.place + 0.8 * torso);
    const offset = (x - this.x) / torso;
    // Children drift. Small offsets become the new middle, real steps don't.
    if (Math.abs(offset) < 0.3) this.x += (x - this.x) * 0.004;
    return offset;
  }
}

/** Moves points of a body to a spot, so that the feet stand on its ground. Null without a body. */
export function toSpot({ joints, torso }: PlayerState, x: number): ((p: Point) => Point) | null {
  const body = trunk(joints);
  if (!body) return null;
  const scale = SPOT.torso / torso;
  const { leftAnkle, rightAnkle } = joints;
  const feet = leftAnkle && rightAnkle ? Math.max(leftAnkle.y, rightAnkle.y) : body.hips.y + 1.4 * torso;
  return (p) => ({ x: x + (p.x - body.hips.x) * scale, y: SPOT.ground + (p.y - feet) * scale });
}
