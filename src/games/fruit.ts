import { trunk } from '../figure';
import { t } from '../i18n';
import { PLAYER_COLORS } from '../players';
import { STAGE, clamp, homeOf, type Point } from '../stage';
import type { PlayerState } from '../tracking';
import { Particles, circle, text } from '../ui/paint';
import { BaseGame } from './game';
import { swipesFor } from './swipe';

const JUICE = { watermelon: '#ff5a6e', orange: '#ffa22e', kiwi: '#8fd14a', apple: '#fff2c4', plum: '#b55ad8' };
export type FruitKind = keyof typeof JUICE;
const FRUITS = Object.keys(JUICE) as FruitKind[];

export interface Thrown extends Point {
  kind: FruitKind | 'rock';
  r: number;
  /** Pixels a second, and how fast that changes. */
  vx: number;
  vy: number;
  gravity: number;
  /** When and in which direction it was cut. */
  cut: { at: number; angle: number } | null;
}

const EVERY = 1.9;
/** From the bottom of the stage and back. */
const FLIGHT = 2.6;
const FORGIVING = 1.25;
const ONLY_SINGLES = 8;
const ROCKS_FROM = 15;
const ROCK_COST = 2;
/** Cutting this many without a break earns more. */
const COMBO = { count: 3, within: 0.6, points: 2 };
/** Seconds that the halves are shown. */
const FALL = 1.2;

export class Fruit extends BaseGame {
  id = 'fruit' as const;
  color = '#e8567a';
  stars: [number, number, number] = [12, 22, 32];
  override duo = true;
  thrown: Thrown[] = [];
  private queue: { at: number; who: number }[] = [];
  private nextAt = 0;
  private centers: Point[] = [];
  private swipes = swipesFor(1);
  private combos: { count: number; at: number }[] = [];
  private cheers: (Point & { at: number })[] = [];
  private bits = new Particles();

  protected reset() {
    const { players } = this.ctx;
    const all = Array.from({ length: players }, (_, who) => who);
    this.thrown = [];
    this.queue = [];
    this.cheers = [];
    this.nextAt = 0.3;
    this.centers = all.map((who) => ({ x: homeOf(who, players), y: 400 }));
    this.swipes = swipesFor(players);
    this.combos = all.map(() => ({ count: 0, at: -Infinity }));
    this.bits.clear();
  }

  protected step(players: PlayerState[], dt: number) {
    const { pace } = this.ctx;
    players.forEach(({ joints, hands, torso }, who) => {
      const body = trunk(joints);
      if (body) this.centers[who] = body.shoulders;
      this.swipes[who]!.forEach((swipe, i) => swipe.move(i ? hands.right : hands.left, torso, this.time));
    });

    if (this.time >= this.nextAt) {
      // The same number for everyone.
      const count = this.time < ONLY_SINGLES ? 1 : 1 + Math.floor(this.ctx.random() * 3);
      for (let i = 0; i < count; i++) players.forEach((_, who) => this.queue.push({ at: this.time + i * 0.18, who }));
      this.nextAt = this.time + EVERY / pace.value;
    }
    for (const { who } of this.queue.filter((q) => q.at <= this.time)) this.throw(this.centers[who]!, players[who]!.torso);
    this.queue = this.queue.filter((q) => q.at > this.time);

    for (const f of this.thrown) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += f.gravity * dt;
    }
    this.swipes.forEach((swipes, who) => {
      for (const f of this.thrown) {
        if (f.cut) continue;
        const swipe = swipes.find((s) => s.hits(f, f.r * (f.kind === 'rock' ? 0.8 : FORGIVING)));
        if (swipe) this.cut(f, swipe.angle, who);
      }
    });
    this.thrown = this.thrown.filter((f) => {
      if (f.cut) return this.time - f.cut.at < FALL;
      if (f.vy < 0 || f.y < STAGE.h + f.r) return true;
      if (f.kind !== 'rock') this.miss();
      return false;
    });
    this.cheers = this.cheers.filter((c) => this.time - c.at < 0.8);
    this.bits.update(dt);
  }

  /** Rises beside the body, up to where a hand easily gets. */
  private throw(center: Point, torso: number) {
    const rock = this.time > ROCKS_FROM && this.ctx.random() < 0.15;
    const kind = rock ? 'rock' : FRUITS[Math.floor(this.ctx.random() * FRUITS.length)]!;
    const r = torso * (kind === 'watermelon' ? 0.42 : 0.33);
    const side = this.ctx.random() < 0.5 ? -1 : 1;
    const x = clamp(center.x + side * this.between(0.6, 1.3) * torso, r, STAGE.w - r);
    const top = clamp(center.y + this.between(-0.7, 0.3) * torso, r, STAGE.h - 2 * r);
    const seconds = FLIGHT / this.ctx.pace.value;
    const height = STAGE.h + r - top;
    this.thrown.push({
      kind, r, x, y: STAGE.h + r, cut: null,
      vx: (this.between(-0.35, 0.35) * torso) / seconds,
      vy: (-4 * height) / seconds,
      gravity: (8 * height) / seconds ** 2,
    });
  }

  private cut(f: Thrown, angle: number, who: number) {
    f.cut = { at: this.time, angle };
    const combo = this.combos[who]!;
    if (f.kind === 'rock') {
      combo.count = 0;
      this.lose('crash', ROCK_COST, who);
      this.bits.burst(f, ['#6d6472', '#a39a8c', '#fff'], 20);
      return;
    }
    this.hit('slice', 1, who);
    this.bits.burst(f, [JUICE[f.kind], JUICE[f.kind], '#fff'], 18);
    combo.count = this.time - combo.at < COMBO.within ? combo.count + 1 : 1;
    combo.at = this.time;
    if (combo.count < COMBO.count) return;
    combo.count = 0;
    this.bonus('gold', COMBO.points, who);
    this.cheers.push({ x: this.centers[who]!.x, y: 190, at: this.time });
  }

  draw(g: CanvasRenderingContext2D, players: PlayerState[]) {
    this.bits.draw(g);
    players.forEach(({ hands }, who) => {
      this.swipes[who]!.forEach((swipe, i) => {
        const hand = i ? hands.right : hands.left;
        if (hand) blade(g, swipe.trail, swipe.fast, players.length > 1 ? PLAYER_COLORS[who]! : '#bfefff');
      });
    });
    for (const { x, y, at } of this.cheers) {
      text(g, `${t.combo} \u200e+${COMBO.points}`, x, y - (this.time - at) * 90, 76, { color: '#ffe15a' });
    }
  }
}

/** The hand, and the way it came when it strikes. */
function blade(g: CanvasRenderingContext2D, trail: Point[], fast: boolean, color: string) {
  const [from, to] = [trail[0], trail.at(-1)];
  if (!from || !to) return;
  const angle = Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2;
  for (const [width, style] of [[24, color], [13, '#fff']] as const) {
    circle(g, to, width, style);
    if (!fast) continue;
    const [dx, dy] = [Math.cos(angle) * width, Math.sin(angle) * width];
    g.beginPath();
    g.moveTo(to.x + dx, to.y + dy);
    g.lineTo(to.x - dx, to.y - dy);
    g.lineTo(from.x, from.y);
    g.fill();
  }
}
