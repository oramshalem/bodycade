import type { Sound } from '../audio';
import type { Point } from '../stage';

/** How hard one level is. */
export interface Difficulty {
  level: number;
  /** World units a second. */
  speed: number;
  /** Seconds to get ready between obstacles. */
  gap: number;
  seconds: number;
  /** Chance of extra obstacles around the free way. */
  crowd: number;
}

const MAX_EASE = 5;

/** Every level is faster and denser. Losing the same level makes it easier. */
export function difficulty(level: number, losses = 0): Difficulty {
  const n = level - 1;
  const ease = Math.min(losses, MAX_EASE);
  return {
    level,
    speed: Math.min(19, 9 + 0.8 * n) * (1 - 0.05 * ease),
    gap: Math.max(1.15, 2.5 - 0.13 * n) * (1 + 0.08 * ease),
    seconds: Math.min(60, 38 + 2 * n),
    crowd: Math.min(0.9, 0.2 + 0.09 * n),
  };
}

/** `at` is a distance along the way. */
export interface Coin extends Point {
  at: number;
  taken: boolean;
}

export type Power = 'magnet' | 'shield' | 'double' | 'rocket';
export interface Prize extends Coin {
  power: Power;
}

export type Play = (sound: Sound, pitch?: number) => void;

export const HEARTS = 3;
const POWER_SECONDS = { magnet: 8, double: 8, rocket: 6 };
const SAFE_SECONDS = 1.6;
const SLOW_SECONDS = 0.6;
const PULL_AHEAD = 10;

/**
 * One trip through a level, for the hero of any forward-moving game. Knows
 * nothing about bodies or drawing, so the demo and the tests run it too.
 */
export abstract class Run<Moves> {
  time = 0;
  distance = 0;
  /** World position across and up. */
  x = 0;
  y = 0;
  hearts = HEARTS;
  coins = 0;
  /** Coins in a row since the last crash. */
  streak = 0;
  outcome: 'won' | 'lost' | null = null;
  shield = false;
  hurtAt = -Infinity;
  /** The run time at which each power ends. */
  readonly until = { magnet: -Infinity, double: -Infinity, rocket: -Infinity };
  readonly length: number;
  coinsAhead: Coin[] = [];
  prizes: Prize[] = [];
  private safeUntil = -Infinity;

  constructor(readonly difficulty: Difficulty, protected random: () => number, protected play: Play) {
    this.length = difficulty.speed * difficulty.seconds;
  }

  get progress() {
    return Math.min(1, this.distance / this.length);
  }

  get speed() {
    const slow = this.time - this.hurtAt < SLOW_SECONDS ? 0.55 : 1;
    return this.difficulty.speed * (0.9 + 0.2 * this.progress) * slow * (this.has('rocket') ? 1.5 : 1);
  }

  has(power: Power) {
    return power === 'shield' ? this.shield : this.time < this.until[power];
  }

  /** What is left of a power, from 1 to 0. */
  left(power: Exclude<Power, 'shield'>) {
    return Math.max(0, (this.until[power] - this.time) / POWER_SECONDS[power]);
  }

  get safe() {
    return this.has('rocket') || this.time < this.safeUntil;
  }

  step(moves: Moves, dt: number) {
    if (this.outcome) return;
    const flying = this.has('rocket');
    this.time += dt;
    const from = this.distance;
    this.distance += this.speed * dt;
    if (flying && !this.has('rocket')) this.land();
    this.advance(moves, dt, from);
    this.pickUp(dt);
    if (!this.outcome && this.distance >= this.length) this.outcome = 'won';
  }

  /** Moves the hero and judges what was passed since the distance `from`. */
  protected abstract advance(moves: Moves, dt: number, from: number): void;

  /** Plays by itself, reacting `lead` seconds before each obstacle. */
  abstract autopilot(lead: number): Moves;

  /** Room around the hero in which things are picked up. */
  protected abstract readonly reach: Point;

  protected land() {
    this.safeUntil = this.time + SAFE_SECONDS;
  }

  protected takeOff() {}

  protected collect(coins: number) {
    this.coins += coins * (this.has('double') ? 2 : 1);
    this.streak++;
    // Climbs a scale, so a long line of coins sounds like a tune.
    this.play('coin', 2 ** ((this.streak % 16) / 12));
  }

  protected crash() {
    this.hurtAt = this.time;
    this.safeUntil = this.time + SAFE_SECONDS;
    this.streak = 0;
    this.play('crash');
    if (this.shield) this.shield = false;
    else if (--this.hearts === 0) this.outcome = 'lost';
  }

  private pickUp(dt: number) {
    const { distance, reach } = this;
    if (this.has('magnet')) {
      const pull = 1 - Math.exp(-dt / 0.12);
      for (const c of this.coinsAhead) {
        if (c.taken || c.at < distance || c.at > distance + PULL_AHEAD) continue;
        c.x += (this.x - c.x) * pull;
        c.y += (this.y - c.y) * pull;
      }
    }
    const touches = (c: Coin) =>
      !c.taken && c.at <= distance + 0.4 && c.at > distance - 0.8 &&
      Math.abs(c.x - this.x) < reach.x && Math.abs(c.y - this.y) < reach.y;
    for (const c of this.coinsAhead) {
      if (!touches(c)) continue;
      c.taken = true;
      this.collect(1);
    }
    for (const p of this.prizes) {
      if (!touches(p)) continue;
      p.taken = true;
      this.play('power');
      if (p.power === 'shield') this.shield = true;
      else this.until[p.power] = this.time + POWER_SECONDS[p.power];
      if (p.power === 'rocket') this.takeOff();
    }
    this.coinsAhead = this.coinsAhead.filter((c) => !c.taken && c.at > distance - 8);
    this.prizes = this.prizes.filter((p) => !p.taken && p.at > distance - 8);
  }

  /** Which powers this level gives. The first level always shows the best one. */
  protected choosePowers(): Power[] {
    if (this.difficulty.level === 1) return ['rocket', 'magnet'];
    const all: Power[] = ['rocket', 'magnet', 'shield', 'double'];
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    const chosen = all.slice(0, 3);
    // Too close to the finish line there is no time to fly.
    if (chosen[2] === 'rocket') chosen.reverse();
    return chosen;
  }
}
