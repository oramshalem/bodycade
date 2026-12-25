import { figure, type ArmAngles, type FigureOptions, type JointName, type Joints } from './figure';
import type { Pose } from './pose/protocol';
import { clamp, videoRect, type Point } from './stage';
import { LANDMARKS } from './tracking';

// A simulated player. The tests use it to play every game, and the keyboard mode
// lets a person drive it. Both go through the same detection code as a camera.

export const ASPECT = 16 / 9;

/** What the model would report for these stage positions. Undoes the mirror. */
export function toPose(joints: Joints, hidden: JointName[] = [], shake: () => number = () => 0): Pose {
  const pose: Pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const r = videoRect(ASPECT);
  for (const [name, p] of Object.entries(joints) as [JointName, Point][]) {
    pose[LANDMARKS[name]] = {
      x: 1 - (p.x + shake() - r.x) / r.w,
      y: (p.y + shake() - r.y) / r.h,
      visibility: hidden.includes(name) ? 0.1 : 0.95,
    };
  }
  return pose;
}

const approach = (from: number, to: number, step: number) => from + clamp(to - from, -step, step);
export const REST: ArmAngles = [12, 6];

/** A child with limited speed, seen by a camera 0.8 m above the floor. */
export class Child {
  /** Metres from the camera, and stage position across. */
  distance = 2.5;
  x = 800;
  target = { x: 800, distance: 2.5, crouch: 0, lift: 0, left: REST, right: REST };
  private crouch = 0;
  private lift = 0;
  private arms: Record<'left' | 'right', ArmAngles> = { left: [...REST], right: [...REST] };
  private height = 0;
  private speed = 0;

  get torso() {
    return 375 / this.distance;
  }

  /** Jumps to a height in torsos. 0.4 is about 13 cm for a small child. */
  jump(height = 0.45) {
    if (this.height > 0) return;
    this.speed = Math.sqrt(2 * 29.7 * height); // Gravity is 29.7 child torsos per s².
    this.height = 1e-6;
  }

  move(dt: number) {
    const { target: t } = this;
    this.x = approach(this.x, t.x, 3 * this.torso * dt);
    this.distance = approach(this.distance, t.distance, 0.8 * dt);
    this.crouch = approach(this.crouch, t.crouch, 3.5 * dt);
    this.lift = approach(this.lift, t.lift, 3 * dt);
    for (const side of ['left', 'right'] as const) {
      this.arms[side] = this.arms[side].map((a, i) => approach(a, t[side][i]!, 500 * dt)) as ArmAngles;
    }
    if (this.height > 0) {
      this.speed -= 29.7 * dt;
      this.height = Math.max(0, this.height + this.speed * dt);
    }
  }

  get options(): FigureOptions {
    const { torso, crouch, lift } = this;
    return { x: this.x, ground: 380 + torso * 2.42, torso, crouch, lift, jump: this.height, ...this.arms };
  }

  get joints() {
    return figure(this.options);
  }

  rest() {
    Object.assign(this.target, { crouch: 0, lift: 0, left: REST, right: REST });
  }

  /** Bends the arm so that the palm reaches a stage point, or gets close. */
  reach(side: 'left' | 'right', to: Point) {
    const shoulder = this.joints[`${side}Shoulder`];
    const sign = side === 'left' ? -1 : 1;
    const [a, b] = [0.6, 0.55 * 1.25];
    const dx = (sign * (to.x - shoulder.x)) / this.torso;
    const dy = (to.y - shoulder.y) / this.torso;
    const d = clamp(Math.hypot(dx, dy), b - a + 0.01, a + b - 0.001);
    const direction = Math.atan2(dx, dy);
    const upper = direction - Math.acos((a * a + d * d - b * b) / (2 * a * d));
    const forearm = direction + Math.acos((b * b + d * d - a * a) / (2 * b * d));
    this.target[side] = [(upper * 180) / Math.PI, (forearm * 180) / Math.PI];
  }

  /** Points at a stage position with the lobby hand. Inverts handToStage. */
  point(at: Point, side: 'left' | 'right' = at.x < 800 ? 'left' : 'right') {
    const { leftShoulder, rightShoulder } = this.joints;
    this.target[side === 'left' ? 'right' : 'left'] = REST;
    this.reach(side, {
      x: (leftShoulder.x + rightShoulder.x) / 2 + (at.x / 1600 - 0.5) * 2.2 * this.torso,
      y: leftShoulder.y + ((at.y / 900) * 1.4 - 1.1) * this.torso,
    });
  }
}
