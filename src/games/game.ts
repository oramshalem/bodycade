import type { Sound } from '../audio';
import type { PlayerState } from '../tracking';
import type { Tuning } from '../tuning';

export interface GameContext {
  /** 0 to 1, like Math.random. */
  random(): number;
  play(sound: Sound, pitch?: number): void;
  say(line: 'nextPose'): void;
  tuning: Tuning;
  pace: Pace;
  /** Whether calibration saw the feet. */
  feet: boolean;
}

export interface Game {
  id: 'trains' | 'dino' | 'space' | 'bubbles' | 'lava' | 'goalie' | 'copycat';
  color: string;
  /** Scores that earn one, two and three stars in the lobby. */
  stars: [number, number, number];
  needsFeet: boolean;
  start(ctx: GameContext): void;
  update(player: PlayerState, dt: number): void;
  /** Hints and sparks drawn flat over the 3D view. */
  draw(g: CanvasRenderingContext2D, player: PlayerState): void;
  /** The same for the demo before the round. `t` is in seconds. */
  demo(g: CanvasRenderingContext2D, t: number): void;
  getScore(): number;
  /** Called when a pause ends. */
  resume(): void;
  stop(): void;
}

const ATTEMPTS = 10;

/** Speeds a game up or down so the child succeeds most of the time. */
export class Pace {
  value = 1;
  private recent: boolean[] = [];

  record(success: boolean) {
    this.recent.push(success);
    if (this.recent.length > ATTEMPTS) this.recent.shift();
    if (this.recent.length < ATTEMPTS) return;
    const rate = this.recent.filter(Boolean).length / ATTEMPTS;
    if (rate <= 0.8 && rate >= 0.5) return;
    this.value = Math.min(1.5, Math.max(0.7, this.value + (rate > 0.8 ? 0.1 : -0.1)));
    this.recent = []; // Judge the new pace on its own attempts.
  }
}

/** Scoring and time shared by all games. */
export abstract class BaseGame implements Game {
  abstract id: Game['id'];
  abstract color: string;
  abstract stars: [number, number, number];
  needsFeet = false;
  /** Seconds since the round started. */
  time = 0;
  protected ctx!: GameContext;
  private score = 0;

  start(ctx: GameContext) {
    this.ctx = ctx;
    this.score = 0;
    this.time = 0;
    this.reset();
  }

  update(player: PlayerState, dt: number) {
    this.time += dt;
    this.step(player, dt);
  }

  getScore() {
    return this.score;
  }

  resume() {}

  stop() {}

  abstract draw(g: CanvasRenderingContext2D, player: PlayerState): void;

  demo(_g: CanvasRenderingContext2D, _t: number) {}

  protected abstract reset(): void;
  protected abstract step(player: PlayerState, dt: number): void;

  protected hit(sound: Sound, points = 1) {
    this.score += points;
    this.ctx.pace.record(true);
    this.ctx.play(sound);
  }

  protected miss(sound?: Sound) {
    this.ctx.pace.record(false);
    if (sound) this.ctx.play(sound);
  }

  protected between(min: number, max: number) {
    return min + this.ctx.random() * (max - min);
  }
}
