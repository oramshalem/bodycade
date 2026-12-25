import type { PlayerState } from '../tracking';
import { Particles, text } from '../ui/paint';
import { BaseGame } from './game';

export interface Obstacle {
  kind: 'jump' | 'duck';
  /** Round time at which it reaches the runner. */
  at: number;
  warned: boolean;
  /** For each player. */
  results: ('cleared' | 'hit' | null)[];
}

/** When a runner last did what, in round time. */
interface Runner {
  jump: number;
  duck: number;
  hop: number;
  stumble: number;
}

const EVERY = 3.5;
const WARNING = 1.5;
const WINDOW = 0.4;
const ONLY_JUMPS = 20;
const HOP_SECONDS = 0.7;
/** Where the view shows the runner's back. */
const RUNNERS = [[{ x: 800, y: 520 }], [{ x: 620, y: 520 }, { x: 980, y: 520 }]];

export class Lava extends BaseGame {
  id = 'lava' as const;
  color = '#d9481c';
  stars: [number, number, number] = [5, 10, 14];
  override needsFeet = true;
  override duo = true;
  obstacles: Obstacle[] = [];
  private nextAt = 0;
  private runners: Runner[] = [];
  private smoke = new Particles();

  protected reset() {
    this.obstacles = [];
    this.nextAt = EVERY;
    this.runners = Array.from({ length: this.ctx.players }, () =>
      ({ jump: -Infinity, duck: -Infinity, hop: -Infinity, stumble: -Infinity }));
    this.smoke.clear();
  }

  protected step(players: PlayerState[], dt: number) {
    this.runners.forEach((runner, who) => {
      const { jumping, crouching } = players[who]!;
      if (jumping) {
        if (this.time - runner.hop > HOP_SECONDS && this.time - runner.jump > 0.1) runner.hop = this.time;
        runner.jump = this.time;
      }
      if (crouching) runner.duck = this.time;
    });

    // Created early enough to scroll in from outside the stage.
    while (this.nextAt < this.time + 3) {
      const duck = this.nextAt >= ONLY_JUMPS && this.ctx.random() < 0.5;
      this.obstacles.push({ kind: duck ? 'duck' : 'jump', at: this.nextAt, warned: false, results: players.map(() => null) });
      this.nextAt += EVERY / this.ctx.pace.value;
    }
    for (const o of this.obstacles) {
      if (!o.warned && this.time >= o.at - WARNING) {
        o.warned = true;
        this.ctx.play(o.kind === 'jump' ? 'up' : 'down');
      }
      this.runners.forEach((_, who) => o.results[who] ?? this.judge(o, who));
    }
    this.obstacles = this.obstacles.filter((o) => this.time < o.at + 2);
    this.smoke.update(dt);
  }

  private judge(o: Obstacle, who: number) {
    const runner = this.runners[who]!;
    const moved = runner[o.kind];
    // Moving in time counts, but the runner only clears it on arrival.
    if (moved >= o.at - WINDOW && this.time >= o.at) {
      o.results[who] = 'cleared';
      this.hit('good', 1, who);
    } else if (this.time > o.at + WINDOW) {
      o.results[who] = 'hit';
      runner.stumble = this.time;
      this.smoke.burst(RUNNERS[this.runners.length - 1]![who]!, ['#666', '#999', '#444'], 18, 200);
      this.miss('oops');
    }
  }

  /** What the runner does. It jumps its own fixed hop, high enough to look clear. */
  runner(player: PlayerState, who: number): { jump: number; crouch: number } {
    const runner = this.runners[who]!;
    const hop = (this.time - runner.hop) / HOP_SECONDS;
    if (hop < 1) return { jump: Math.sin(hop * Math.PI) * 1.2, crouch: 0 };
    const stumble = this.time - runner.stumble;
    const jump = stumble < 0.6 ? Math.abs(Math.sin(stumble * 15)) * 0.35 : 0;
    return { jump, crouch: player.crouch * 0.75 };
  }

  draw(g: CanvasRenderingContext2D) {
    this.smoke.draw(g);
    const next = this.obstacles.find((o) => o.warned && o.results.includes(null));
    if (next) drawArrow(g, next.kind, this.time);
  }

  override demo(g: CanvasRenderingContext2D, t: number) {
    drawArrow(g, t < 2 ? 'jump' : 'duck', t);
  }
}

function drawArrow(g: CanvasRenderingContext2D, kind: Obstacle['kind'], time: number) {
  const bounce = Math.sin(time * 10) * 14;
  text(g, kind === 'jump' ? '⬆' : '⬇', 1180, 330 + bounce, 230, { color: '#ffe15a' });
}
