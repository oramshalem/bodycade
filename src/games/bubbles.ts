import { trunk } from '../figure';
import { STAGE, clamp, distance, type Point } from '../stage';
import type { PlayerState } from '../tracking';
import { Particles, circle } from '../ui/paint';
import { BaseGame } from './game';

export interface Bubble extends Point {
  r: number;
  color: string;
  rainbow: boolean;
}

const EVERY = 1.2;
const MAX = 6;
const RISE_SECONDS = 5.5;
const FORGIVING = 1.2;
const COLORS = ['#5ad1ff', '#ff8fc7', '#9be86b', '#ffcf5a', '#b79bff'];

export class Bubbles extends BaseGame {
  id = 'bubbles' as const;
  color = '#1f8fd6';
  stars: [number, number, number] = [15, 30, 50];
  bubbles: Bubble[] = [];
  private nextAt = 0;
  private center: number = STAGE.w / 2;
  private hips = 0;
  private bits = new Particles();

  protected reset() {
    this.bubbles = [];
    this.nextAt = 0;
    this.bits.clear();
  }

  protected step(player: PlayerState, dt: number) {
    const { pace } = this.ctx;
    const body = trunk(player.joints);
    if (body) {
      this.center = body.shoulders.x;
      this.hips = body.hips.y;
    }
    if (this.time >= this.nextAt && this.bubbles.length < MAX) {
      this.bubbles.push(this.create(player.torso));
      this.nextAt = this.time + EVERY / pace.value;
    }
    const speed = ((STAGE.h * 1.2) / RISE_SECONDS) * pace.value;
    for (const b of this.bubbles) b.y -= speed * dt;

    // Hands that just hang don't pop anything.
    const hands = [player.hands.left, player.hands.right].filter((h) => h && h.y < this.hips);
    for (const b of [...this.bubbles]) {
      if (this.bubbles.includes(b) && hands.some((h) => distance(h!, b) <= b.r * FORGIVING)) this.pop(b);
    }
    this.bubbles = this.bubbles.filter((b) => {
      if (b.y > -b.r) return true;
      this.miss();
      return false;
    });
    this.bits.update(dt);
  }

  /** Appears beside the body, no further than a stretched arm. */
  private create(torso: number): Bubble {
    const r = (this.between(0.12, 0.18) * STAGE.h) / 2;
    const side = this.ctx.random() < 0.5 ? -1 : 1;
    const x = this.center + side * this.between(0.6, 1.5) * torso;
    const rainbow = this.ctx.random() < 0.1;
    const color = COLORS[Math.floor(this.ctx.random() * COLORS.length)]!;
    return { x: clamp(x, r, STAGE.w - r), y: STAGE.h + r, r, color, rainbow };
  }

  private pop(b: Bubble) {
    this.bubbles.splice(this.bubbles.indexOf(b), 1);
    this.hit(b.rainbow ? 'rainbow' : 'pop', b.rainbow ? 3 : 1);
    this.bits.burst(b, b.rainbow ? COLORS : [b.color, '#fff'], b.rainbow ? 40 : 14);
    if (!b.rainbow) return;
    for (const near of [...this.bubbles]) {
      if (this.bubbles.includes(near) && distance(near, b) < b.r + near.r + 120) this.pop(near);
    }
  }

  draw(g: CanvasRenderingContext2D, player: PlayerState) {
    for (const hand of [player.hands.left, player.hands.right]) {
      if (hand) circle(g, hand, 26, 'rgb(255 255 255 / .75)');
    }
    this.bits.draw(g);
  }
}
