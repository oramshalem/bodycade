import { clamp, type Point } from '../stage';
import { Run, type Difficulty, type Play } from './run';

export interface Ring extends Point {
  at: number;
  radius: number;
  passed: 'through' | 'missed' | null;
}

export interface Rock extends Point {
  at: number;
  size: number;
  /** Extra ground a comet covers for each unit flown. 0 for a still rock. */
  rush: number;
}

/** Where the hero should be, from -1 to 1 across and up. */
export type FlightMoves = Point;

export const SPACE = { x: 4.4, y: 2.3 };
const VIEW = 75;
const BODY = 0.4;
/** Longest way between two rings, so arms can keep up. */
const STEP = { x: 3.4, y: 2.2 };
const COMETS_FROM = 4;

export const rockAt = (r: Rock, distance: number) => r.at + (r.at - distance) * r.rush;

/** Flying freely through rings and around rocks. */
export class FlightRun extends Run<FlightMoves> {
  rings: Ring[] = [];
  rocks: Rock[] = [];
  protected reach = { x: 1, y: 1 };
  private way: (Point & { at: number })[] = [{ x: 0, y: 0, at: 0 }];
  private nextRock: number;

  constructor(d: Difficulty, random: () => number, play: Play) {
    super(d, random, play);
    const { speed, gap, level } = d;
    const radius = Math.max(1, 1.6 - 0.05 * level);
    const powers = this.choosePowers();
    const apart = speed * Math.max(1.3, gap * 0.85);
    for (let at = speed * 2.5; at < this.length - speed; at += apart) {
      const from = this.way.at(-1)!;
      const to = { at, x: this.near(from.x, STEP.x, SPACE.x), y: this.near(from.y, STEP.y, SPACE.y) };
      this.way.push(to);
      const prize = at > this.length * (powers.length * -0.28 + 1.02) ? powers.shift() : undefined;
      if (prize) this.prizes.push({ ...to, taken: false, power: prize });
      else this.rings.push({ ...to, radius, passed: null });
      for (const part of [0.35, 0.5, 0.65]) {
        const d = from.at + (at - from.at) * part;
        this.coinsAhead.push({ ...this.wayAt(d), at: d, taken: false });
      }
    }
    this.nextRock = speed * 5;
  }

  private near(from: number, step: number, edge: number) {
    return clamp(from + (this.random() * 2 - 1) * step, -edge, edge);
  }

  /** The middle of the safe way at any distance. */
  private wayAt(distance: number): Point {
    const i = this.way.findIndex((p) => p.at > distance);
    const b = i < 0 ? this.way.at(-1)! : this.way[i]!;
    const a = i < 1 ? b : this.way[i - 1]!;
    const t = b.at === a.at ? 1 : (distance - a.at) / (b.at - a.at);
    const s = t * t * (3 - 2 * t);
    return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
  }

  protected advance(moves: FlightMoves, dt: number, from: number) {
    const follow = 1 - Math.exp(-dt / 0.14);
    this.x += (clamp(moves.x, -1, 1) * SPACE.x - this.x) * follow;
    this.y += (clamp(moves.y, -1, 1) * SPACE.y - this.y) * follow;
    const { distance } = this;
    const crossed = (at: number) => at > from && at <= distance;

    for (const ring of this.rings) {
      if (!crossed(ring.at)) continue;
      ring.passed = this.offset(ring) < ring.radius + BODY ? 'through' : 'missed';
      if (ring.passed === 'through') {
        this.play('ring');
        this.collect(2);
      } else this.streak = 0;
    }
    if (distance + VIEW > this.nextRock) this.addRock();
    for (const rock of this.rocks) {
      if (crossed(rock.at) && !this.safe && this.offset(rock) < rock.size * 0.85 + BODY) this.crash();
    }
    this.rings = this.rings.filter((r) => r.at > distance - 10);
    this.rocks = this.rocks.filter((r) => r.at > distance - 10);
  }

  private offset(p: Point) {
    return Math.hypot(p.x - this.x, p.y - this.y);
  }

  /** Rocks aim at a hero who stays in one place, but never block the way. */
  private addRock() {
    const { level, speed } = this.difficulty;
    const at = this.nextRock;
    this.nextRock += speed * Math.max(0.45, 2.2 - 0.17 * level);
    if (at > this.length - speed) return;
    const way = this.wayAt(at);
    const size = 0.7 + this.random() * 0.7;
    for (let attempt = 0; attempt < 6; attempt++) {
      const aimed = attempt === 0 && this.random() < 0.6;
      const p = aimed
        ? { x: this.x, y: this.y }
        : { x: (this.random() * 2 - 1) * (SPACE.x + 2), y: (this.random() * 2 - 1) * (SPACE.y + 1) };
      if (Math.hypot(p.x - way.x, p.y - way.y) < size + BODY + Math.max(0.7, 1.3 - 0.06 * level)) continue;
      const rush = level >= COMETS_FROM && this.random() < 0.35 ? 0.8 : 0;
      this.rocks.push({ ...p, at, size, rush });
      return;
    }
  }

  autopilot(lead: number): FlightMoves {
    const to = this.wayAt(this.distance + lead * this.speed);
    return { x: to.x / SPACE.x, y: to.y / SPACE.y };
  }
}
