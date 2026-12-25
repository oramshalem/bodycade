import { PLAYER_COLORS } from '../players';
import { homeOf, type Point } from '../stage';
import type { PlayerState } from '../tracking';
import { Particles, circle, text } from '../ui/paint';
import { BaseGame } from './game';
import { Home, SPOT, toSpot } from './spot';
import { swipesFor } from './swipe';

export interface Guest {
  hole: number;
  who: number;
  kind: 'mole' | 'gold' | 'rabbit';
  /** When it came up, and for how long. */
  at: number;
  stay: number;
  bopped: number | null;
}

/** From the shoulders, in torsos. The outer two take a step, so they are only there for one. */
const HOLES: Point[] = [
  { x: -1.2, y: -0.85 }, { x: 1.2, y: -0.85 }, { x: -1.5, y: 0.15 }, { x: 1.5, y: 0.15 },
  { x: -1.2, y: 1.1 }, { x: 1.2, y: 1.1 }, { x: -2.6, y: 0.5 }, { x: 2.6, y: 0.5 },
];
export const holesFor = (players: number) => HOLES.slice(0, players === 1 ? 8 : 6);

/** Where a hole of a player is on the stage. */
export function holeAt(hole: number, who: number, players: number): Point {
  const { x, y } = HOLES[hole]!;
  return { x: spotOf(who, players) + x * SPOT.torso, y: SPOT.ground - 2.4 * SPOT.torso + y * SPOT.torso };
}
export const spotOf = (who: number, players: number) => (players === 1 ? 800 : who ? 1190 : 410);

const EVERY = 1.1;
const STAY = 2.2;
const MAX = 3;
/** Seconds to come up. */
export const RISE = 0.2;
/** Seconds that a bopped one is still seen. */
export const GONE = 0.5;
const REACH = 0.52;
const RABBITS_FROM = 15;

export class Moles extends BaseGame {
  id = 'moles' as const;
  color = '#a8713a';
  stars: [number, number, number] = [20, 38, 55];
  override duo = true;
  guests: Guest[] = [];
  private nextAt = 0;
  private homes: Home[] = [];
  private swipes = swipesFor(1);
  private hands: (Point | null)[][] = [];
  private bits = new Particles();

  protected reset() {
    const { players } = this.ctx;
    this.guests = [];
    this.nextAt = 0.3;
    this.homes = Array.from({ length: players }, (_, who) => new Home(homeOf(who, players)));
    this.swipes = swipesFor(players);
    this.hands = this.homes.map(() => [null, null]);
    this.bits.clear();
  }

  /** Players come back from a pause to another place. */
  override resume() {
    for (const home of this.homes) home.reset();
  }

  /** Where the player is shown, a step to the side included. */
  x(player: PlayerState, who: number) {
    return spotOf(who, this.ctx.players) + this.homes[who]!.offset(player) * SPOT.torso;
  }

  protected step(players: PlayerState[], dt: number) {
    this.bits.update(dt);
    if (this.time >= this.nextAt) {
      this.invite(players.length);
      this.nextAt = this.time + EVERY / this.ctx.pace.value;
    }
    players.forEach((player, who) => {
      const place = toSpot(player, this.x(player, who));
      const { left, right } = player.hands;
      this.hands[who] = [left, right].map((hand) => (hand && place ? place(hand) : null));
      this.swipes[who]!.forEach((swipe, i) => swipe.move(this.hands[who]![i]!, SPOT.torso, this.time));
      for (const guest of this.guests) {
        if (guest.who !== who || guest.bopped !== null || this.time < guest.at + RISE / 2) continue;
        const at = holeAt(guest.hole, who, players.length);
        if (this.swipes[who]!.some((s) => s.hits(at, REACH * SPOT.torso))) this.bop(guest, at);
      }
    });
    this.guests = this.guests.filter((g) => {
      if (g.bopped !== null) return this.time < g.bopped + GONE;
      if (this.time < g.at + g.stay) return true;
      if (g.kind !== 'rabbit') this.miss();
      return false;
    });
  }

  /** One comes up, at the same place for everyone. */
  private invite(players: number) {
    const taken = new Set(this.guests.map((g) => g.hole));
    const free = holesFor(players).flatMap((_, i) => (taken.has(i) ? [] : [i]));
    if (taken.size >= MAX) return;
    const hole = free[Math.floor(this.ctx.random() * free.length)]!;
    const luck = this.ctx.random();
    const kind = this.time > RABBITS_FROM && luck < 0.22 ? 'rabbit' : luck > 0.92 ? 'gold' : 'mole';
    const stay = STAY / this.ctx.pace.value;
    for (let who = 0; who < players; who++) this.guests.push({ hole, who, kind, at: this.time, stay, bopped: null });
  }

  private bop(guest: Guest, at: Point) {
    guest.bopped = this.time;
    const { kind, who } = guest;
    if (kind === 'rabbit') {
      this.lose('oops', 1, who);
      this.bits.burst(at, ['#f58fa8', '#fff'], 14);
      return;
    }
    this.hit(kind === 'gold' ? 'gold' : 'bop', kind === 'gold' ? 3 : 1, who);
    this.bits.burst(at, kind === 'gold' ? ['#ffd44d', '#fff'] : ['#ffd44d', '#ff8fc7', '#5ad1ff'], kind === 'gold' ? 36 : 16);
  }

  draw(g: CanvasRenderingContext2D, players: PlayerState[]) {
    this.hands.forEach((hands, who) => {
      for (const hand of hands) {
        if (!hand) continue;
        circle(g, hand, 36, players.length > 1 ? PLAYER_COLORS[who]! : '#ffd44d');
        circle(g, hand, 24, 'rgb(255 255 255 / .8)');
      }
    });
    for (const guest of this.guests) {
      if (guest.kind === 'rabbit' && guest.bopped === null) warn(g, holeAt(guest.hole, guest.who, players.length));
    }
    this.bits.draw(g);
  }

  override demo(g: CanvasRenderingContext2D, t: number) {
    if (t > 2.2) warn(g, holeAt(3, 0, 1));
  }
}

/** Rabbits are friends. */
function warn(g: CanvasRenderingContext2D, at: Point) {
  text(g, '🚫', at.x + 72, at.y - 62, 64);
}
