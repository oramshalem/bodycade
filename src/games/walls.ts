import { figure, type FigureOptions } from '../figure';
import { homeOf } from '../stage';
import type { PlayerState } from '../tracking';
import { Particles } from '../ui/paint';
import { armsOff } from './copycat';
import { BaseGame } from './game';
import { Home, SPOT } from './spot';

type Arms = Required<Pick<FigureOptions, 'left' | 'right'>>;

/** What the hole in a wall looks like. */
export interface Shape {
  /** Null when the arms may do anything that fits. */
  arms: Arms | null;
  duck: boolean;
  /** A step to the left or to the right. */
  side: -1 | 0 | 1;
}

export interface Wall {
  shape: Shape;
  /** Round time at which it reaches the players. */
  at: number;
  results: ('through' | 'hit' | null)[];
  /** Whether each player would fit right now. */
  fits: boolean[];
}

const ARMS: Arms[] = [
  { left: [165, 175], right: [165, 175] },
  { left: [90, 90], right: [90, 90] },
  { left: [130, 130], right: [130, 130] },
  { left: [90, 175], right: [90, 175] },
  { left: [12, 6], right: [168, 175] },
  { left: [168, 175], right: [12, 6] },
  { left: [135, 135], right: [45, 45] },
  { left: [45, 45], right: [135, 135] },
];

const APPROACH = 4;
const BREAK = 0.9;
const EARLY = 0.3;
/** Covers the camera delay. */
const LATE = 0.15;
/** Seconds that a wall is seen after it arrived. */
export const LEAVE = 0.7;
const DUCKS_FROM = 14;
const STEPS_FROM = 26;
/** In torsos. */
export const STEP = 0.8;
const STEP_ERROR = 0.45;
/** In degrees, on top of what the pose game allows, because there is no time to correct. */
const EXTRA_ANGLE = 8;

export const wallSpot = (who: number, players: number) => (players === 1 ? 800 : who ? 1200 : 400);

/** The body that fits a shape, on the stage. */
export const bodyOf = (shape: Shape, x: number) =>
  figure({ x: x + shape.side * STEP * SPOT.torso, ...SPOT, ...shape.arms, crouch: shape.duck ? 0.6 : 0 });

export class Walls extends BaseGame {
  id = 'walls' as const;
  color = '#13a08a';
  stars: [number, number, number] = [4, 7, 10];
  override duo = true;
  wall: Wall | null = null;
  private nextAt = 0;
  private last: Arms | null = null;
  private homes: Home[] = [];
  /** Those who already fit this wall. */
  private ready = new Set<number>();
  private bits = new Particles();

  protected reset() {
    const { players } = this.ctx;
    this.wall = this.last = null;
    this.nextAt = 0;
    this.ready.clear();
    this.homes = Array.from({ length: players }, (_, who) => new Home(homeOf(who, players)));
    this.bits.clear();
  }

  /** Players come back from a pause to another place. */
  override resume() {
    for (const home of this.homes) home.reset();
  }

  /** Where the player is shown, a step to the side included. */
  x(player: PlayerState, who: number) {
    return wallSpot(who, this.ctx.players) + this.homes[who]!.offset(player) * SPOT.torso;
  }

  protected step(players: PlayerState[], dt: number) {
    this.bits.update(dt);
    const offsets = players.map((player, who) => this.homes[who]!.offset(player));
    if (!this.wall && this.time >= this.nextAt) {
      const none = players.map(() => null);
      this.wall = {
        shape: this.design(), at: this.time + APPROACH / this.ctx.pace.value, results: none, fits: players.map(() => false),
      };
    }
    const { wall } = this;
    if (!wall) return;
    const tolerance = this.ctx.tuning.angle + EXTRA_ANGLE;
    wall.fits = players.map((player, who) => fits(player, offsets[who]!, wall.shape, tolerance));
    wall.fits.forEach((fit, who) => {
      if (wall.results[who]) return;
      // Fitting in time counts, but the wall only passes on arrival.
      if (fit && this.time >= wall.at - EARLY) this.ready.add(who);
      if (this.time >= wall.at && this.ready.has(who)) {
        wall.results[who] = 'through';
        this.hit('good', 1, who);
        this.burst(who, players.length, ['#ffd44d', '#9be86b', '#5ad1ff']);
      } else if (this.time > wall.at + LATE) {
        wall.results[who] = 'hit';
        this.miss('crash');
        this.burst(who, players.length, ['#ff7a5c', '#fff', '#ffd44d']);
      }
    });
    if (this.time < wall.at + LEAVE) return;
    this.wall = null;
    this.ready.clear();
    this.nextAt = this.time + BREAK - LEAVE;
  }

  private burst(who: number, players: number, colors: string[]) {
    this.bits.burst({ x: wallSpot(who, players), y: 420 }, colors, 26, 600);
  }

  /** Arms first, then ducking, then steps. Never the same arms twice in a row. */
  private design(): Shape {
    const { random } = this.ctx;
    const duck = this.time > DUCKS_FROM && random() < 0.3;
    const side = this.time > STEPS_FROM && random() < 0.5 ? (random() < 0.5 ? -1 : 1) : 0;
    const choices = ARMS.filter((arms) => arms !== this.last);
    const arms = duck && random() < 0.5 ? null : choices[Math.floor(random() * choices.length)]!;
    this.last = arms;
    return { arms, duck, side };
  }

  draw(g: CanvasRenderingContext2D) {
    this.bits.draw(g);
  }
}

/** `offset` is how far the player is from the middle, in torsos. */
export function fits(player: PlayerState, offset: number, { arms, duck, side }: Shape, tolerance: number) {
  if (Math.abs(offset - side * STEP) > STEP_ERROR) return false;
  if (duck && player.crouch < 0.85) return false;
  return !arms || armsOff(player.joints, arms) <= tolerance;
}
