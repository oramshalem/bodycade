import { LIMBS, trunk, type JointName } from '../figure';
import { STAGE, clamp, distance, distanceToSegment, type Point } from '../stage';
import type { PlayerState } from '../tracking';
import { Particles, ring } from '../ui/paint';
import { BaseGame } from './game';

export interface Ball {
  target: Point;
  r: number;
  /** Seconds since the kick, out of `flight`. */
  t: number;
  flight: number;
  gold: boolean;
  /** Set once it has been stopped or scored, while it flies off. */
  result: 'saved' | 'goal' | null;
}

const EVERY = 3;
const FLIGHT = 1.7;
const EARLY = 0.1;
/** Covers the camera delay. */
const LATE = 0.15;
const BODY: [JointName, JointName][] = [
  ...LIMBS,
  ['leftShoulder', 'rightShoulder'], ['leftHip', 'rightHip'],
  ['leftShoulder', 'leftHip'], ['rightShoulder', 'rightHip'],
];

export class Goalie extends BaseGame {
  id = 'goalie' as const;
  color = '#2c9c4b';
  stars: [number, number, number] = [6, 12, 18];
  ball: Ball | null = null;
  private nextAt = 0;
  private streak = 0;
  private bits = new Particles();

  protected reset() {
    this.ball = null;
    this.nextAt = 1;
    this.streak = 0;
    this.bits.clear();
  }

  protected step(player: PlayerState, dt: number) {
    this.bits.update(dt);
    if (!this.ball && this.time >= this.nextAt) {
      this.ball = this.kick(player);
      this.nextAt = this.time + EVERY / this.ctx.pace.value;
    }
    const ball = this.ball;
    if (!ball) return;
    ball.t += dt;
    if (ball.result) {
      if (ball.t > ball.flight + 0.6) this.ball = null;
      return;
    }
    if (ball.t < ball.flight - EARLY) return;
    if (touches(player, ball)) this.save(ball);
    else if (ball.t > ball.flight + LATE) {
      ball.result = 'goal';
      this.streak = 0;
      this.miss('oops');
    }
  }

  private save(ball: Ball) {
    ball.result = 'saved';
    this.streak++;
    this.hit(ball.gold ? 'gold' : 'good', ball.gold ? 3 : 1);
    this.bits.burst(ball.target, ball.gold ? ['#ffd44d', '#fff'] : ['#fff', '#9be86b'], ball.gold ? 36 : 16);
  }

  /** Aims within one step and a stretched arm of the child. */
  private kick(player: PlayerState): Ball {
    const { torso } = player;
    const body = trunk(player.joints);
    const center = body?.shoulders ?? { x: STAGE.w / 2, y: 400 };
    // Once the child has drifted, shots bring them back to the middle.
    const drift = (center.x - STAGE.w / 2) / torso;
    const side = Math.abs(drift) > 1.2 ? -Math.sign(drift) : this.ctx.random() < 0.5 ? -1 : 1;
    const high = this.ctx.random() < 0.2;
    const dx = high ? this.between(0, 0.4) : this.between(0.9, 1.7);
    const dy = high ? -1.3 : this.between(-0.7, 1.1);
    const r = 0.35 * torso;
    this.ctx.play('kick');
    return {
      target: {
        x: clamp(center.x + side * dx * torso, r, STAGE.w - r),
        y: clamp(center.y + dy * torso, r, STAGE.h - r),
      },
      r,
      t: 0,
      flight: FLIGHT / this.ctx.pace.value,
      gold: this.streak > 0 && this.streak % 5 === 0,
      result: null,
    };
  }

  draw(g: CanvasRenderingContext2D) {
    const { ball } = this;
    if (ball && !ball.result) {
      // The landing spot, visible from the kick.
      ring(g, ball.target, ball.r, ball.t / ball.flight, ball.gold ? '#ffd44d' : '#fff', 10);
    }
    this.bits.draw(g);
  }
}

export function touches({ joints, hands, torso }: PlayerState, { target, r }: Ball): boolean {
  const reach = r + 0.15 * torso;
  const { head } = joints;
  if (head && distance(head, target) < reach + 0.25 * torso) return true;
  if ([hands.left, hands.right].some((h) => h && distance(h, target) < reach)) return true;
  return BODY.some(([from, to]) => {
    const [a, b] = [joints[from], joints[to]];
    return !!a && !!b && distanceToSegment(target, a, b) < reach;
  });
}
