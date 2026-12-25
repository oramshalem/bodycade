import { Calibration } from './calibration';
import type { Pose } from './pose/protocol';
import { distance, homeOf } from './stage';
import { Tracker, bodiesIn, type Body } from './tracking';
import type { Tuning } from './tuning';

/** Player 0 on the left, player 1 on the right. Also the shirts of two who play together. */
export const PLAYER_COLORS = ['#ff8a2a', '#2f9bff'] as const;

/** Costs of a match, far above any distance on the stage. */
const STRANGER = 1e4;
const NOBODY = 1e5;
/** Closer than this, in torsos, two bodies are one that was found twice. */
const SAME = 0.4;
/** Closer than this, one may hide the other. */
const PASSING = 0.8;
/** On the stage. Someone alone in the middle doesn't change sides all the time. */
const UNDECIDED = 80;

/** Everyone who plays, and who of the people in the picture they are. */
export class Players {
  readonly trackers: Tracker[];
  readonly calibrations: Calibration[];
  private side = 0;

  constructor(readonly count: number, tuning: Tuning) {
    const all = Array.from({ length: count }, (_, who) => who);
    this.trackers = all.map(() => new Tracker(tuning));
    this.calibrations = all.map((who) => new Calibration(who, count));
  }

  /** Whether everyone's stance is known. */
  get ready() {
    return this.trackers.every((t) => t.gestures);
  }

  detect(poses: Pose[], aspect: number, now: number) {
    const bodies = bodiesIn(poses, aspect);
    const chosen =
      this.count === 1 ? [this.nearest(bodies, now)]
      : this.ready ? this.match(unique(bodies), now)
      : this.leftToRight(unique(bodies));
    chosen.forEach((body, who) => body && this.trackers[who]!.detect(body, now));
  }

  private nearest(bodies: Body[], now: number): Body | undefined {
    const tracker = this.trackers[0]!;
    // With nobody to follow, the biggest is the closest.
    const cost = tracker.knows(now) ? (b: Body) => tracker.distanceTo(b, now) : (b: Body) => -b.torso;
    return best(bodies.map((b) => [b, cost(b)]));
  }

  /** Until both stand in place, the two closest people are told apart by their side. */
  private leftToRight(bodies: Body[]): (Body | undefined)[] {
    const two = [...bodies].sort((a, b) => b.torso - a.torso).slice(0, 2).sort((a, b) => a.hips.x - b.hips.x);
    if (two.length !== 1) return two;
    const off = two[0]!.hips.x - homeOf(0, 1);
    if (Math.abs(off) > UNDECIDED) this.side = off < 0 ? 0 : 1;
    return this.side ? [undefined, two[0]] : two;
  }

  /** The likeliest of all ways to tell two players apart. */
  private match(bodies: Body[], now: number) {
    // While one passes in front of the other, it's better to wait than to guess.
    if (bodies.length === 1 && this.trackers.every((t) => t.knows(now))) {
      const [a, b] = this.trackers.map((t) => t.expectedX(now));
      if (Math.abs(a! - b!) < PASSING * bodies[0]!.torso) return [];
    }
    const cost = (who: number, body?: Body) => {
      if (!body) return NOBODY;
      const tracker = this.trackers[who]!;
      return tracker.knows(now) ? tracker.distanceTo(body, now) : STRANGER + Math.abs(body.hips.x - homeOf(who, 2));
    };
    const options = [...bodies, undefined];
    const ways = options.flatMap((a) => options.filter((b) => !b || b !== a).map((b) => [a, b]));
    return best(ways.map((way) => [way, cost(0, way[0]) + cost(1, way[1])])) ?? [];
  }
}

function best<T>(options: [T, number][]): T | undefined {
  let [found, least]: [T | undefined, number] = [undefined, Infinity];
  for (const [option, cost] of options) if (cost < least) [found, least] = [option, cost];
  return found;
}

function unique(bodies: Body[]) {
  return bodies.filter((b, i) => !bodies.slice(0, i).some((a) => distance(a.hips, b.hips) < SAME * a.torso));
}
