import { trunk } from '../figure';
import { PLAYER_COLORS } from '../players';
import { STAGE, clamp, distance, homeOf, type Point } from '../stage';
import type { PlayerState } from '../tracking';
import { Particles, circle } from '../ui/paint';
import { BaseGame } from './game';

export interface Bubble extends Point {
  r: number;
  color: string;
  rainbow: boolean;
}

/** For each player. */
const EVERY = 1.2;
const MAX = 6;
const RISE_SECONDS = 5.5;
const FORGIVING = 1.2;
const COLORS = ['#5ad1ff', '#ff8fc7', '#9be86b', '#ffcf5a', '#b79bff'];

export class Bubbles extends BaseGame {
  id = 'bubbles' as const;
  color = '#1f8fd6';
  stars: [number, number, number] = [15, 30, 50];
  override duo = true;
  bubbles: Bubble[] = [];
  private nextAt = 0;
  /** Whom the next bubble rises beside. */
  private turn = 0;
  private centers: number[] = [];
  private bits = new Particles();

  protected reset() {
    this.bubbles = [];
    this.nextAt = this.turn = 0;
    this.centers = Array.from({ length: this.ctx.players }, (_, who) => homeOf(who, this.ctx.players));
    this.bits.clear();
  }

  protected step(players: PlayerState[], dt: number) {
    const { pace } = this.ctx;
    const bodies = players.map(({ joints }) => trunk(joints));
    bodies.forEach((body, who) => body && (this.centers[who] = body.shoulders.x));
    if (this.time >= this.nextAt && this.bubbles.length < MAX * players.length) {
      this.bubbles.push(this.create(this.centers[this.turn]!, players[this.turn]!.torso));
      this.turn = (this.turn + 1) % players.length;
      this.nextAt = this.time + EVERY / players.length / pace.value;
    }
    const speed = ((STAGE.h * 1.2) / RISE_SECONDS) * pace.value;
    for (const b of this.bubbles) b.y -= speed * dt;

    players.forEach(({ hands: { left, right } }, who) => {
      // Hands that just hang don't pop anything.
      const hands = [left, right].filter((h) => h && h.y < (bodies[who]?.hips.y ?? 0));
      for (const b of [...this.bubbles]) {
        if (this.bubbles.includes(b) && hands.some((h) => distance(h!, b) <= b.r * FORGIVING)) this.pop(b, who);
      }
    });
    this.bubbles = this.bubbles.filter((b) => {
      if (b.y > -b.r) return true;
      this.miss();
      return false;
    });
    this.bits.update(dt);
  }

  /** Appears beside the body, no further than a stretched arm. */
  private create(center: number, torso: number): Bubble {
    const r = (this.between(0.12, 0.18) * STAGE.h) / 2;
    const side = this.ctx.random() < 0.5 ? -1 : 1;
    const x = center + side * this.between(0.6, 1.5) * torso;
    const rainbow = this.ctx.random() < 0.1;
    const color = COLORS[Math.floor(this.ctx.random() * COLORS.length)]!;
    return { x: clamp(x, r, STAGE.w - r), y: STAGE.h + r, r, color, rainbow };
  }

  private pop(b: Bubble, who: number) {
    this.bubbles.splice(this.bubbles.indexOf(b), 1);
    this.hit(b.rainbow ? 'rainbow' : 'pop', b.rainbow ? 3 : 1, who);
    this.bits.burst(b, b.rainbow ? COLORS : [b.color, '#fff'], b.rainbow ? 40 : 14);
    if (!b.rainbow) return;
    for (const near of [...this.bubbles]) {
      if (this.bubbles.includes(near) && distance(near, b) < b.r + near.r + 120) this.pop(near, who);
    }
  }

  draw(g: CanvasRenderingContext2D, players: PlayerState[]) {
    players.forEach(({ hands }, who) => {
      for (const hand of [hands.left, hands.right]) {
        if (!hand) continue;
        if (players.length > 1) circle(g, hand, 40, PLAYER_COLORS[who]!);
        circle(g, hand, 26, 'rgb(255 255 255 / .75)');
      }
    });
    this.bits.draw(g);
  }
}
