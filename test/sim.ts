import type { Sound } from '../src/audio';
import { t, type LineId } from '../src/i18n';
import type { ArmAngles, JointName, Joints } from '../src/figure';
import type { Game } from '../src/games/game';
import type { Bubbles } from '../src/games/bubbles';
import type { Copycat } from '../src/games/copycat';
import type { Fruit } from '../src/games/fruit';
import type { Goalie } from '../src/games/goalie';
import type { LaneRun } from '../src/games/lanes';
import type { Lava } from '../src/games/lava';
import { holeAt, spotOf, type Moles } from '../src/games/moles';
import type { Space } from '../src/games/space';
import type { Trains, Dino } from '../src/games/runner';
import type { Walls } from '../src/games/walls';
import type { Pose } from '../src/pose/protocol';
import { Session } from '../src/session';
import type { Card } from '../src/lobby';
import { clamp, homeOf, type Point } from '../src/stage';
import { DEFAULT_TUNING } from '../src/tuning';
import { Screens } from '../src/ui/screens';
import { ASPECT, Child, REST, toPose } from '../src/virtual';

const FRAME = 1 / 60;
/** Repeatable random numbers (mulberry32). */
export function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimOptions {
  seed?: number;
  fps?: number;
  latency?: number;
  /** Shake of each joint, in torsos. */
  noise?: number;
  /** Share of frames where the model finds nobody. */
  dropout?: number;
}

export type Bot = (sim: Sim, dt: number) => void;

/** Runs the real session on a virtual clock, against a simulated child. */
export class Sim {
  readonly random: () => number;
  readonly child = new Child();
  /** Plays on the right once `invite` was called. */
  readonly friend = new Child();
  friendHere = false;
  /** Other people in the picture. */
  others: Joints[] = [];
  hidden: JointName[] = [];
  present = true;
  /** Runs after every frame. */
  onFrame = () => {};
  time = 0;
  readonly lines: LineId[] = [];
  readonly sounds: Sound[] = [];
  readonly saved = new Map<string, number>();
  readonly session: Session;
  readonly screens: Screens;
  private readonly options: Required<SimOptions>;
  private nextDetection = 0;
  private onTheWay: { at: number; poses: Pose[] }[] = [];

  constructor(options: SimOptions = {}) {
    this.options = { seed: 1, fps: 25, latency: 0.09, noise: 0.012, dropout: 0.02, ...options };
    this.random = seeded(this.options.seed);
    this.session = new Session({
      tuning: { ...DEFAULT_TUNING },
      random: seeded(this.options.seed + 1000),
      audio: {
        play: (s) => void this.sounds.push(s),
        say: (l) => {
          if (!(l in t.lines)) throw new Error(`no such line: ${l}`);
          this.lines.push(l);
        },
        music: () => {},
      },
      scores: { load: (id) => this.saved.get(id) ?? 0, save: (id, score) => void this.saved.set(id, score) },
    });
    this.screens = new Screens(this.session);
  }

  private gaussian() {
    return Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random());
  }

  private step(bot?: Bot) {
    this.time += FRAME;
    bot?.(this, FRAME);
    this.child.move(FRAME);
    this.friend.move(FRAME);
    const { fps, latency, noise, dropout } = this.options;
    if (this.time >= this.nextDetection) {
      this.nextDetection = this.time + 1 / fps;
      const shake = () => this.gaussian() * noise * this.child.torso;
      const seen = this.present && this.random() >= dropout;
      const poses = this.others.map((o) => toPose(o, [], shake));
      if (this.friendHere && this.random() >= dropout) poses.push(toPose(this.friend.joints, [], shake));
      if (seen) poses.push(toPose(this.child.joints, this.hidden, shake));
      this.onTheWay.push({ at: this.time + latency, poses });
    }
    while (this.onTheWay[0] && this.onTheWay[0].at <= this.time) {
      this.session.detect(this.onTheWay.shift()!.poses, ASPECT, this.time);
    }
    this.session.update(this.time, FRAME);
    this.screens.draw(fakeCanvas, FRAME, false);
    this.onFrame();
  }

  run(seconds: number, bot?: Bot) {
    for (const end = this.time + seconds; this.time < end; ) this.step(bot);
    return this;
  }

  /** Runs until the condition holds, or fails after `limit` seconds. */
  until(done: () => boolean, limit: number, bot?: Bot) {
    const end = this.time + limit;
    while (!done()) {
      if (this.time > end) throw new Error(`still on ${this.session.screen} after ${limit}s`);
      this.step(bot);
    }
    return this;
  }

  calibrate() {
    const all = this.friendHere ? [this.child, this.friend] : [this.child];
    this.until(() => this.session.calibrations.every((c) => c.stance), 15);
    for (const { target } of all) target.left = target.right = [165, 175];
    this.until(() => this.session.screen === 'lobby', 5);
    for (const child of all) child.rest();
    return this.run(1);
  }

  /** A friend joins, and both stand in place. */
  invite() {
    this.friendHere = true;
    this.child.x = this.child.target.x = homeOf(0, 2);
    this.friend.x = this.friend.target.x = homeOf(1, 2);
    this.session.setPlayers(2);
    return this.calibrate();
  }

  card(id: Card['id']) {
    const card = this.session.cards.find((c) => c.id === id);
    if (!card) throw new Error(`no ${id} card on this page`);
    return { x: card.x + card.w / 2, y: card.y + card.h / 2 };
  }

  /** Opens a game by hand, and changes pages on the way. */
  pick(id: Game['id'], side?: 'left' | 'right') {
    while (!this.session.cards.some((c) => c.id === id)) {
      const { page } = this.session;
      const way = this.session.cards.some((c) => c.id === 'next') ? 'next' : 'previous';
      this.until(() => this.session.page !== page, 6, () => this.child.point(this.card(way), side));
    }
    return this.choose(this.card(id), side);
  }

  /** Points at a button until it is chosen, then rests. */
  choose(at: Point, side?: 'left' | 'right') {
    const { screen } = this.session;
    this.until(() => this.session.screen !== screen, 6, () => this.child.point(at, side));
    this.child.rest();
    return this;
  }

  playRound(bot?: Bot) {
    this.until(() => this.session.screen === 'play', 15);
    this.until(() => this.session.screen === 'end', 90, bot);
    this.child.rest();
    this.friend.rest();
    this.child.target.x = homeOf(0, this.session.players.length);
    this.friend.target.x = homeOf(1, 2);
    return this.session.game!.getScore();
  }
}

/** Accepts every drawing call, but not positions that aren't numbers. */
const fakeCanvas = new Proxy({} as Record<string, unknown>, {
  get(target, name: string) {
    if (name in target) return target[name];
    return (...args: unknown[]) => {
      for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${name}(${args})`);
      if (name === 'createRadialGradient' || name === 'createLinearGradient') return { addColorStop() {} };
    };
  },
}) as unknown as CanvasRenderingContext2D;

/** Children who understand each game but are late, sloppy, and sometimes miss. */
export function player(skill = 0.85, who: 0 | 1 = 0): Bot {
  let plan: { about: unknown; at: number; willTry: boolean; sloppy: number } | null = null;
  const react = (sim: Sim, about: unknown, delay: number) => {
    if (!plan || plan.about !== about) {
      const at = sim.time + delay * (0.8 + sim.random() * 0.5);
      plan = { about, at, willTry: sim.random() < skill, sloppy: sim.random() * 2 - 1 };
    }
    const { willTry, at } = plan;
    return willTry && sim.time >= at ? plan : null;
  };
  return (sim) => {
    const { session } = sim;
    const child = who ? sim.friend : sim.child;
    const { game } = session;
    if (game?.id === 'trains' || game?.id === 'dino') {
      const run: LaneRun = (game as Trains | Dino).run;
      const soon = run.autopilot(0.45);
      const block = run.blocks.find((b) => !b.done && b.at > run.distance);
      // Whoever misses a row misses all of it.
      const tries = !block || react(sim, block.at, 0);
      child.target.x = 800 + (tries ? soon.lane : 0) * 0.8 * child.torso;
      child.target.crouch = tries && soon.duck ? 0.65 : 0;
      child.target.left = child.target.right = tries && soon.smash ? [165, 175] : REST;
      if (tries && run.autopilot(0.3).jump) child.jump();
    } else if (game?.id === 'space') {
      const { run } = game as Space;
      // Sometimes heads for a ring too late, and flies on as before.
      const ring = run.rings.find((r) => !r.passed);
      if (ring && !react(sim, ring, 0.3)) return;
      const to = run.autopilot(0.4);
      const arm = (Math.acos(clamp(-to.y * 0.7, -1, 1)) * 180) / Math.PI;
      child.target.left = child.target.right = [arm, arm];
      child.target.x = 800 + to.x * 0.8 * child.torso;
    } else if (game?.id === 'bubbles') {
      const { bubbles } = game as Bubbles;
      for (const side of ['left', 'right'] as const) {
        const mine = bubbles
          .filter((b) => (side === 'left') === b.x < child.x && Math.abs(b.x - child.x) < 1.7 * child.torso && b.y < child.joints.leftHip.y)
          .sort((a, b) => a.y - b.y)[0];
        if (mine) child.reach(side, mine);
        else child.target[side] = REST;
      }
    } else if (game?.id === 'lava') {
      const lava = game as Lava;
      const next = lava.obstacles.find((o) => o.warned && lava.time < o.at + 0.3);
      child.target.crouch = 0;
      if (!next) return;
      // Reacts about 1.3 s into the 1.5 s warning.
      const go = react(sim, next, 1.3);
      if (next.kind === 'duck') child.target.crouch = go ? 0.65 : 0;
      else if (go && sim.time - go.at < 0.1) child.jump(0.4 + go.sloppy * 0.1);
    } else if (game?.id === 'goalie') {
      const ball = (game as Goalie).balls[who];
      const go = ball && !ball.result && react(sim, ball, 0.45);
      if (!go) return child.rest();
      const side = ball.target.x < child.x ? 'left' : 'right';
      const away = ball.target.x - child.x;
      if (Math.abs(away) > child.torso) child.target.x = ball.target.x - Math.sign(away) * child.torso;
      child.reach(side, { x: ball.target.x + go.sloppy * 20, y: ball.target.y + go.sloppy * 20 });
    } else if (game?.id === 'fruit') {
      const { thrown } = game as Fruit;
      // Swings through whatever is close, and stays away from the side of a rock.
      for (const side of ['left', 'right'] as const) {
        const near = thrown.filter((f) => !f.cut && (side === 'left') === f.x < child.x &&
          Math.abs(f.x - child.x) < 1.7 * child.torso && f.y < child.joints.leftHip.y);
        const f = near[0];
        if (!f || near.some((n) => n.kind === 'rock') || !react(sim, f, 0.1)) child.target[side] = REST;
        else child.reach(side, { x: f.x, y: f.y + Math.sin(sim.time * 14) * 90 });
      }
    } else if (game?.id === 'moles') {
      const guest = (game as Moles).guests.find((m) => m.who === who && m.bopped === null && m.kind !== 'rabbit');
      const go = guest && react(sim, guest, 0.4);
      child.rest();
      const home = homeOf(who, session.players.length);
      child.target.x = home;
      if (!go) return;
      const at = holeAt(guest.hole, who, session.players.length);
      const dx = (at.x - spotOf(who, session.players.length)) / 150;
      if (Math.abs(dx) > 2) child.target.x = home + Math.sign(dx) * child.torso;
      const { leftShoulder } = child.joints;
      child.reach(dx < 0 ? 'left' : 'right', { x: home + dx * child.torso, y: leftShoulder.y + ((at.y - 405) / 150) * child.torso });
    } else if (game?.id === 'walls') {
      const { wall } = game as Walls;
      const home = homeOf(who, session.players.length);
      const go = wall && !wall.results[who] && react(sim, wall, 1.2);
      child.rest();
      child.target.x = home;
      if (!go) return;
      const { arms, duck, side } = wall.shape;
      child.target.x = home + side * 0.8 * child.torso;
      const off = ([a, b]: ArmAngles): ArmAngles => [a + go.sloppy * 12, b - go.sloppy * 12];
      Object.assign(child.target, { crouch: duck ? 0.65 : 0, ...(arms && { left: off(arms.left), right: off(arms.right) }) });
    } else if (game?.id === 'copycat') {
      const { pose } = game as Copycat;
      const go = pose && react(sim, pose, 1);
      if (!go) return child.rest();
      const off = (arm: ArmAngles = REST): ArmAngles => [arm[0] + go.sloppy * 12, arm[1] - go.sloppy * 12];
      // Mirrored on purpose: raises the other arm.
      const { left, right, crouch = 0, lift = 0 } = pose.move;
      Object.assign(child.target, { left: off(right), right: off(left), crouch, lift });
    }
  };
}
