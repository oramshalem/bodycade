import type { ArmAngles, FigureOptions } from '../figure';
import type { HeadName } from '../three/models';
import type { PlayerState } from '../tracking';
import { Particles, ring, text } from '../ui/paint';
import type { Point } from '../stage';
import { BaseGame } from './game';

type Move = Pick<FigureOptions, 'left' | 'right' | 'crouch' | 'lift'>;

export interface PoseCard {
  id: string;
  animal: HeadName;
  move: Move;
  /** What is checked. Everything else is free. */
  check: 'arms' | 'crouch' | 'lift';
}

const both = (arm: ArmAngles): Move => ({ left: arm, right: arm });

export const POSES: PoseCard[] = [
  { id: 'up', animal: 'monkey', check: 'arms', move: both([165, 175]) },
  { id: 'sides', animal: 'penguin', check: 'arms', move: both([90, 90]) },
  { id: 'one-up', animal: 'rabbit', check: 'arms', move: { left: [12, 6], right: [168, 175] } },
  { id: 'hips', animal: 'bear', check: 'arms', move: both([45, -40]) },
  { id: 'muscles', animal: 'lion', check: 'arms', move: both([90, 175]) },
  { id: 'head', animal: 'panda', check: 'arms', move: both([125, -135]) },
  { id: 'duck', animal: 'duck', check: 'crouch', move: { ...both([40, 60]), crouch: 0.7 } },
  { id: 'stork', animal: 'flamingo', check: 'lift', move: { ...both([80, 95]), lift: 0.6 } },
];

const SECONDS = 6;
const HOLD = 1;
const BREAK = 0.8;
const LIFT = 0.3;
export const ANIMAL_X = 450;
export const CHILD_X = 1150;
const FACE = { x: 800, y: 430 };

export class Copycat extends BaseGame {
  id = 'copycat' as const;
  color = '#8a4fd0';
  stars: [number, number, number] = [5, 9, 13];
  pose: PoseCard | null = null;
  /** 0 to 1, how close the child is. */
  close = 0;
  private held = 0;
  private endsAt = 0;
  private nextAt = 0;
  private deck: PoseCard[] = [];
  private bits = new Particles();

  protected reset() {
    this.pose = null;
    this.deck = [];
    this.nextAt = 0;
    this.close = this.held = 0;
    this.bits.clear();
  }

  protected step(player: PlayerState, dt: number) {
    this.bits.update(dt);
    if (!this.pose) {
      if (this.time < this.nextAt) return;
      this.pose = this.draws();
      this.endsAt = this.time + SECONDS / Math.max(1, this.ctx.pace.value);
      this.held = 0;
    }
    this.close = closeness(player, this.pose, this.ctx.tuning.angle);
    // A shaky frame costs a little, it doesn't start the hold again.
    this.held = Math.max(0, this.held + (this.close >= 1 ? dt : -dt));
    if (this.held >= HOLD) {
      this.hit('good');
      this.bits.burst({ x: CHILD_X, y: 420 }, ['#ffd44d', '#9be86b', '#5ad1ff'], 24);
      this.next();
    } else if (this.time >= this.endsAt) {
      this.miss();
      this.ctx.say('nextPose');
      this.next();
    }
  }

  private next() {
    this.pose = null;
    this.close = 0;
    this.nextAt = this.time + BREAK;
  }

  /** Every pose appears once before any repeats. */
  private draws(): PoseCard {
    if (!this.deck.length) {
      this.deck = POSES.filter((p) => this.ctx.feet || p.check !== 'lift');
      for (let i = this.deck.length - 1; i > 0; i--) {
        const j = Math.floor(this.ctx.random() * (i + 1));
        [this.deck[i], this.deck[j]] = [this.deck[j]!, this.deck[i]!];
      }
    }
    return this.deck.pop()!;
  }

  draw(g: CanvasRenderingContext2D) {
    ring(g, FACE, 90, this.held / HOLD, '#9be86b', 26);
    text(g, this.close >= 1 ? '😃' : this.close > 0.6 ? '🙂' : '👀', FACE.x, FACE.y + 2, 100);
    this.bits.draw(g);
  }

  override demo(g: CanvasRenderingContext2D, t: number) {
    text(g, t % 2 > 0.7 ? '😃' : '👀', FACE.x, FACE.y + 2, 120);
  }
}

/** 1 when the pose is right, less the further the worst arm is. */
export function closeness(player: PlayerState, pose: PoseCard, tolerance: number): number {
  const { joints, torso } = player;
  if (pose.check === 'crouch') return player.crouch;
  if (pose.check === 'lift') {
    const { leftAnkle, rightAnkle } = joints;
    if (!leftAnkle || !rightAnkle) return 0;
    return Math.min(1, Math.abs(leftAnkle.y - rightAnkle.y) / torso / LIFT);
  }
  const left = armAngles(-1, joints.leftShoulder, joints.leftElbow, joints.leftWrist);
  const right = armAngles(1, joints.rightShoulder, joints.rightElbow, joints.rightWrist);
  if (!left || !right) return 0;
  const { left: a, right: b } = pose.move as { left: ArmAngles; right: ArmAngles };
  // Copying with the other arm is fine.
  const error = Math.min(
    Math.max(armError(left, a), armError(right, b)),
    Math.max(armError(left, b), armError(right, a)),
  );
  return error <= tolerance ? 1 : Math.max(0, 0.99 - (error - tolerance) / 90);
}

function armAngles(side: number, shoulder?: Point, elbow?: Point, wrist?: Point): ArmAngles | null {
  if (!shoulder || !elbow || !wrist) return null;
  const angle = (from: Point, to: Point) =>
    (Math.atan2(side * (to.x - from.x), to.y - from.y) * 180) / Math.PI;
  return [angle(shoulder, elbow), angle(elbow, wrist)];
}

function armError(a: ArmAngles, b: ArmAngles): number {
  const turn = (x: number, y: number) => Math.abs(((x - y + 540) % 360) - 180);
  return Math.max(turn(a[0], b[0]), turn(a[1], b[1]));
}
