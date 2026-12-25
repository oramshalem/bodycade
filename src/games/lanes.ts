import { Run, type Difficulty, type Play } from './run';

export type Lane = -1 | 0 | 1;
export type RowKind = 'dodge' | 'moving' | 'ramp' | 'jump' | 'duck' | 'smash';

export interface Block {
  /** 'dodge' fills its lane, and 'moving' does so while coming closer. */
  kind: RowKind;
  lane: Lane;
  /** Where the hero meets its front. */
  at: number;
  length: number;
  /** Passed, jumped over or already hit. */
  done: boolean;
  /** When it was knocked away, or null. */
  brokenAt: number | null;
}

export interface LaneMoves {
  lane: Lane;
  jump: boolean;
  duck: boolean;
  smash: boolean;
}

/** What a level may contain, and the first level that has it. */
export type Unlocks = [kind: RowKind, level: number][];

export const LANE_WIDTH = 2.2;
export const ROOF = 2;
export const RAMP_LENGTH = 14;
const SLOPE = 4;
const SKY = 5;
const HOP = { seconds: 0.7, height: 1.7 };
/** How long before and after the exact moment a move still counts. */
const EARLY = 0.55;
const LATE = 0.25;
/** A moving block covers this much ground for each unit the hero runs. */
const RUSH = 0.6;
const RUSH_FROM = 25;
const THIN = 0.6;

interface Stop {
  at: number;
  end: number;
  lane: Lane;
  kind: RowKind;
}

/** Where the front of a block is when the hero has run this far. */
export const frontOf = (b: Block, distance: number) =>
  b.kind === 'moving' ? b.at + Math.min(b.at - distance, RUSH_FROM) * RUSH : b.at;

/** How far the hero runs while passing it. */
const spanOf = (b: Block) => (b.kind === 'moving' ? b.length / (1 + RUSH) : b.length);

/** Running in three lanes. Built so that a free way always exists. */
export class LaneRun extends Run<LaneMoves> {
  blocks: Block[] = [];
  duck = false;
  smashing = false;
  protected reach = { x: 0.95, y: 1.2 };
  private stops: Stop[] = [];
  private last = { jump: -Infinity, duck: -Infinity, smash: -Infinity };
  private hopAt = -Infinity;

  constructor(d: Difficulty, random: () => number, play: Play, private unlocks: Unlocks, private wallLengths: number[]) {
    super(d, random, play);
    this.build();
  }

  // Building

  private build() {
    const { speed, gap, level } = this.difficulty;
    const kinds = this.unlocks.filter(([, from]) => from <= level).map(([kind]) => kind);
    const fresh = level > 1 && this.unlocks.find(([, from]) => from === level)?.[0];
    const powers = this.choosePowers();
    let lane: Lane = 0;
    let end = speed * 0.8;
    let previous: RowKind | null = null;
    for (let row = 0; ; row++) {
      const at = end + gap * speed;
      if (at > this.length - speed * 2) break;
      // New things come early, while the child is still fresh.
      let kind: RowKind = row === 0 ? 'dodge' : row === 1 && fresh ? fresh : this.pick(['dodge', ...kinds]);
      if (kind === previous && row > 1) kind = this.pick(kinds);
      previous = kind;
      const stop = this.row(kind, at, lane);
      this.stops.push(stop);
      const middle = end + (at - end) * 0.6;
      const prize = middle > (this.length * (powers.length * -0.28 + 1.02)) ? powers.shift() : undefined;
      if (prize) this.prizes.push({ x: stop.lane * LANE_WIDTH, y: 0, at: middle, taken: false, power: prize });
      this.lineOfCoins(end + (at - end) * 0.35, stop);
      ({ lane, end } = stop);
    }
  }

  private pick<T>(from: T[]): T {
    return from[Math.floor(this.random() * from.length)]!;
  }

  /** One obstacle across the way. Returns how to pass it. */
  private row(kind: RowKind, at: number, from: Lane): Stop {
    const { crowd } = this.difficulty;
    const put = (what: RowKind, lane: Lane, length: number) =>
      this.blocks.push({ kind: what, lane, at, length, done: false, brokenAt: null });
    const lanes: Lane[] = [-1, 0, 1];

    if (kind === 'dodge' || kind === 'moving') {
      const lane: Lane = from === 0 ? this.pick([-1, 1] as Lane[]) : 0;
      const length = this.pick(this.wallLengths);
      put(kind, from, length);
      const other = lanes.find((l) => l !== from && l !== lane)!;
      if (this.random() < crowd) put('dodge', other, length);
      return { at, end: at + length, lane, kind };
    }
    if (kind === 'ramp') {
      put('ramp', from, RAMP_LENGTH);
      for (const l of lanes) if (l !== from && this.random() < crowd) put('dodge', l, this.wallLengths[0]!);
      return { at, end: at + RAMP_LENGTH, lane: from, kind };
    }
    for (const l of lanes) {
      const wall = l !== from && kind !== 'smash' && this.random() < crowd * 0.4;
      put(wall ? 'dodge' : kind, l, wall ? this.wallLengths[0]! : THIN);
    }
    const end = Math.max(...this.blocks.filter((b) => b.at === at).map((b) => at + b.length));
    return { at, end, lane: from, kind };
  }

  /** Coins show the free way, over jumps and along roofs too. */
  private lineOfCoins(from: number, { at, end, lane, kind }: Stop) {
    const put = (where: number, y: number) =>
      this.coinsAhead.push({ x: lane * LANE_WIDTH, y, at: where, taken: false });
    for (let d = from; d < at - 2.5; d += 1.8) put(d, 0);
    if (kind === 'jump') [0.8, 1.5, 0.8].forEach((y, i) => put(at + (i - 1) * 1.8, y));
    else if (kind === 'ramp') for (let d = at + SLOPE + 1; d < end - 1; d += 1.8) put(d, ROOF);
    else if (kind !== 'duck' && kind !== 'smash') for (let d = at; d < end; d += 1.8) put(d, 0);
  }

  // Running

  protected advance(moves: LaneMoves, dt: number) {
    const { time, distance } = this;
    this.x += (moves.lane * LANE_WIDTH - this.x) * (1 - Math.exp(-dt / 0.08));
    this.duck = moves.duck;
    this.smashing = moves.smash;
    if (moves.jump) {
      if (time - this.hopAt > HOP.seconds && time - this.last.jump > 0.1) {
        this.hopAt = time;
        this.play('hop');
      }
      this.last.jump = time;
    }
    if (moves.duck) this.last.duck = time;
    if (moves.smash) this.last.smash = time;
    this.rise(dt);

    this.blocks = this.blocks.filter((b) => b.at + b.length > distance - 25);
    for (const b of this.blocks) {
      if (!b.done && distance >= b.at) this.judge(b);
    }
  }

  private rise(dt: number) {
    const hop = (this.time - this.hopAt) / HOP.seconds;
    const floor = this.floor();
    let target = floor;
    if (this.has('rocket')) target = SKY;
    else if (hop < 1) target += Math.sin(hop * Math.PI) * HOP.height;
    if (target > this.y) this.y += (target - this.y) * (1 - Math.exp(-dt / (this.has('rocket') ? 0.25 : 0.04)));
    else this.y = Math.max(target, this.y - 14 * dt);
  }

  get grounded() {
    return this.y - this.floor() < 0.15;
  }

  private under(b: Block) {
    return Math.abs(this.x - b.lane * LANE_WIDTH) < 1.2;
  }

  private floor() {
    const ramp = this.blocks.find(
      (b) => b.kind === 'ramp' && b.brokenAt === null && this.under(b) && this.distance >= b.at && this.distance < b.at + b.length,
    );
    return ramp ? Math.min(1, (this.distance - ramp.at) / SLOPE) * ROOF : 0;
  }

  private judge(b: Block) {
    const past = this.distance - b.at;
    if (b.kind === 'jump' || b.kind === 'duck' || b.kind === 'smash') {
      const cleared = this.time - this.last[b.kind] < EARLY;
      if (this.safe || cleared) {
        b.done = true;
        if (b.kind !== 'smash' || this.safe || !this.under(b)) return;
        b.brokenAt = this.time;
        this.play('smash');
        this.collect(3);
      } else if (past > LATE * this.speed) {
        b.done = true;
        if (this.under(b)) this.hitBy(b);
      }
      return;
    }
    if (past > spanOf(b)) b.done = true;
    // Moving away at the last moment is enough.
    else if (!this.safe && past > 0.1 * this.speed && this.under(b) && !(b.kind === 'ramp' && this.y > this.floor() - 1)) {
      this.hitBy(b);
    }
  }

  private hitBy(b: Block) {
    b.done = true;
    b.brokenAt = this.time;
    this.crash();
  }

  protected override takeOff() {
    const { distance } = this;
    const speed = this.difficulty.speed * 1.5;
    let lane: Lane = Math.sign(Math.round(this.x)) as Lane;
    let left = 7;
    for (let d = distance + speed; d < distance + speed * 5.6; d += 1.8) {
      if (left-- === 0) {
        lane = lane === 0 ? this.pick([-1, 1] as Lane[]) : 0;
        left = 7;
        d += 3;
      }
      this.coinsAhead.push({ x: lane * LANE_WIDTH, y: SKY, at: d, taken: false });
    }
  }

  protected override land() {
    super.land();
    const clear = this.distance + this.difficulty.speed * 1.5;
    this.blocks = this.blocks.filter((b) => b.at > clear || b.at + b.length < this.distance);
  }

  autopilot(lead: number): LaneMoves {
    const next = this.stops.find((s) => s.end + 0.5 > this.distance);
    const soon = !!next && next.at - this.distance < lead * this.speed;
    const now = (kind: RowKind) => soon && next.kind === kind && !this.has('rocket');
    return { lane: next?.lane ?? 0, jump: now('jump'), duck: now('duck'), smash: now('smash') };
  }
}
