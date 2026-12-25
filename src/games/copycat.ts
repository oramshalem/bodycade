import type { ArmAngles, FigureOptions, Joints } from '../figure';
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
/** The animal and one child face each other. Two children have it between them. */
export const PLACES = [
  { animal: 450, children: [1150], faces: [{ x: 800, y: 430, r: 90 }] },
  { animal: 800, children: [290, 1310], faces: [{ x: 370, y: 128, r: 46 }, { x: 1230, y: 128, r: 46 }] },
];

export class Copycat extends BaseGame {
  id = 'copycat' as const;
  color = '#8a4fd0';
  stars: [number, number, number] = [5, 9, 13];
  override duo = true;
  pose: PoseCard | null = null;
  /** How each player is doing. `close` is 0 to 1. */
  private tries: { close: number; held: number; done: boolean }[] = [];
  private endsAt = 0;
  private nextAt = 0;
  private deck: PoseCard[] = [];
  private bits = new Particles();

  protected reset() {
    this.pose = null;
    this.deck = [];
    this.nextAt = 0;
    this.tries = this.fresh();
    this.bits.clear();
  }

  private fresh() {
    return Array.from({ length: this.ctx.players }, () => ({ close: 0, held: 0, done: false }));
  }

  protected step(players: PlayerState[], dt: number) {
    this.bits.update(dt);
    if (!this.pose) {
      if (this.time < this.nextAt) return;
      this.pose = this.draws();
      this.endsAt = this.time + SECONDS / Math.max(1, this.ctx.pace.value);
      this.tries = this.fresh();
    }
    for (const [who, one] of this.tries.entries()) {
      if (one.done) continue;
      one.close = closeness(players[who]!, this.pose, this.ctx.tuning.angle);
      // A shaky frame costs a little, it doesn't start the hold again.
      one.held = Math.max(0, one.held + (one.close >= 1 ? dt : -dt));
      if (one.held < HOLD) continue;
      // Between two, the quicker one earns more.
      this.hit('good', players.length > 1 && this.tries.every((t) => !t.done) ? 2 : 1, who);
      one.done = true;
      this.bits.burst({ x: PLACES[players.length - 1]!.children[who]!, y: 420 }, ['#ffd44d', '#9be86b', '#5ad1ff'], 24);
    }
    if (this.tries.every((t) => t.done)) return this.next();
    if (this.time < this.endsAt) return;
    for (const { done } of this.tries) if (!done) this.miss();
    if (this.tries.every((t) => !t.done)) this.ctx.say('nextPose');
    this.next();
  }

  private next() {
    this.pose = null;
    this.tries = this.fresh();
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
    this.tries.forEach(({ close, held, done }, who) => {
      const face = PLACES[this.tries.length - 1]!.faces[who]!;
      ring(g, face, face.r, done ? 1 : held / HOLD, '#9be86b', face.r * 0.29);
      text(g, done || close >= 1 ? '😃' : close > 0.6 ? '🙂' : '👀', face.x, face.y + 2, face.r * 1.1);
    });
    this.bits.draw(g);
  }

  override demo(g: CanvasRenderingContext2D, t: number) {
    const face = PLACES[0]!.faces[0]!;
    text(g, t % 2 > 0.7 ? '😃' : '👀', face.x, face.y + 2, 120);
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
  const { left, right } = pose.move as { left: ArmAngles; right: ArmAngles };
  // Copying with the other arm is fine.
  const error = Math.min(armsOff(joints, { left, right }), armsOff(joints, { left: right, right: left }));
  return error <= tolerance ? 1 : Math.max(0, 0.99 - (error - tolerance) / 90);
}

/** How far the worst part of both arms is from a pose, in degrees. */
export function armsOff(joints: Joints, pose: { left: ArmAngles; right: ArmAngles }): number {
  const left = armAngles(-1, joints.leftShoulder, joints.leftElbow, joints.leftWrist);
  const right = armAngles(1, joints.rightShoulder, joints.rightElbow, joints.rightWrist);
  return left && right ? Math.max(armError(left, pose.left), armError(right, pose.right)) : Infinity;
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
