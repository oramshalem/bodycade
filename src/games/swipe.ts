import { distance, distanceToSegment, type Point } from '../stage';

/** Seconds of movement that decide the speed, and that are drawn. */
const TRAIL = 0.12;
/** In torsos a second. Resting hands shake at up to half of that. */
const FAST = 1.5;

/** The last bit of one hand's way. Tells a strike from a hand that is just there. */
export class Swipe {
  trail: (Point & { at: number })[] = [];
  private torso = 1;

  /** `hand` is null while the camera doesn't see it. */
  move(hand: Point | null, torso: number, now: number) {
    if (!hand) return void (this.trail = []);
    this.torso = torso;
    this.trail.push({ x: hand.x, y: hand.y, at: now });
    while (this.trail.length > 2 && this.trail[0]!.at < now - TRAIL) this.trail.shift();
  }

  get fast() {
    const [first, last] = [this.trail[0], this.trail.at(-1)];
    if (!first || !last || last.at === first.at) return false;
    return distance(first, last) / this.torso / (last.at - first.at) > FAST;
  }

  /** Whether the hand has just struck through a circle. */
  hits(target: Point, r: number) {
    const [from, to] = this.trail.slice(-2);
    return !!from && !!to && this.fast && distanceToSegment(target, from, to) <= r;
  }

  /** The direction of the strike, in radians. */
  get angle() {
    const [first, last] = [this.trail[0]!, this.trail.at(-1)!];
    return Math.atan2(last.y - first.y, last.x - first.x);
  }
}

/** Two for each player. */
export const swipesFor = (players: number) => Array.from({ length: players }, () => [new Swipe(), new Swipe()]);
