import { describe, expect, test } from 'vitest';
import { figure } from '../src/figure';
import { POSES, closeness } from '../src/games/copycat';
import { Bubbles } from '../src/games/bubbles';
import { Fruit, type Thrown } from '../src/games/fruit';
import { Moles, holeAt, type Guest } from '../src/games/moles';
import { SPOT } from '../src/games/spot';
import { Walls, bodyOf, fits, type Shape } from '../src/games/walls';
import { Lava } from '../src/games/lava';
import { Pace, type GameContext } from '../src/games/game';
import type { Point } from '../src/stage';
import type { PlayerState } from '../src/tracking';
import { DEFAULT_TUNING } from '../src/tuning';
import { seeded } from './sim';

const context = (): GameContext => ({
  random: seeded(3), play() {}, say() {}, tuning: DEFAULT_TUNING, pace: new Pace(), feet: true, players: 1,
});

const standing = (over: Partial<PlayerState> = {}): PlayerState => ({
  visible: true, joints: figure({ x: 800, ground: 750, torso: 150 }), torso: 150, jumping: false,
  crouching: false, crouch: 0, tooClose: false, hands: { left: null, right: null }, cursor: null, ...over,
});

test('pace rises after success, falls after failure, and stays in range', () => {
  const pace = new Pace();
  const record = (n: number, ok: (i: number) => boolean) => {
    for (let i = 0; i < n; i++) pace.record(ok(i));
  };
  record(9, () => true);
  expect(pace.value).toBe(1);
  record(1, () => true);
  expect(pace.value).toBeCloseTo(1.1);
  record(200, () => true);
  expect(pace.value).toBe(1.5);
  record(300, () => false);
  expect(pace.value).toBe(0.7);
  const steady = new Pace();
  for (let i = 0; i < 100; i++) steady.record(i % 10 < 7);
  expect(steady.value).toBe(1);
});

test('a rainbow bubble is worth 3 and pops its neighbours only', () => {
  const game = new Bubbles();
  game.start(context());
  game.update([standing()], 0.01);
  const bubble = (x: number, rainbow = false) => ({ x, y: 400, r: 60, color: '#fff', rainbow });
  game.bubbles = [bubble(1000, true), bubble(1150), bubble(1600)];
  game.update([standing({ hands: { left: null, right: { x: 1000, y: 400 } } })], 0.01);
  expect(game.getScore()).toBe(4);
  expect(game.bubbles).toHaveLength(1);
});

test('at most six bubbles, all within reach', () => {
  const game = new Bubbles();
  game.start(context());
  for (let i = 0; i < 3600; i++) {
    game.update([standing()], 1 / 60);
    expect(game.bubbles.length).toBeLessThanOrEqual(6);
    for (const b of game.bubbles) expect(Math.abs(b.x - 800)).toBeLessThanOrEqual(1.5 * 150);
  }
});

test.each([
  [-0.45, 0], [-0.35, 1], [0, 1], [0.35, 1], [0.45, 0],
])('a jump %f s from the rock scores %i', (offset, score) => {
  const game = new Lava();
  game.start(context());
  const at = 3.5 + offset;
  while (game.time < 4.5) game.update([standing({ jumping: Math.abs(game.time - at) < 0.009 })], 0.01);
  expect(game.getScore()).toBe(score);
});

test('the lava game asks only for jumps in the first 20 seconds, then for both', () => {
  const kinds = new Map<number, string>();
  const game = new Lava();
  game.start(context());
  while (game.time < 58) {
    game.update([standing()], 0.02);
    for (const o of game.obstacles) kinds.set(o.at, o.kind);
  }
  expect([...kinds].filter(([at]) => at < 20).every(([, kind]) => kind === 'jump')).toBe(true);
  expect(new Set([...kinds].filter(([at]) => at >= 20).map(([, kind]) => kind))).toEqual(new Set(['jump', 'duck']));
});

test('each pose matches itself and its mirror, and no other arm pose', () => {
  const state = (pose: (typeof POSES)[number], mirror = false) => {
    const { left, right, ...rest } = pose.move;
    const joints = figure({ x: 800, ground: 750, torso: 150, ...rest, left: mirror ? right : left, right: mirror ? left : right });
    return standing({ joints, crouch: Math.min(1, (rest.crouch ?? 0) / 0.4) });
  };
  for (const pose of POSES) {
    expect(closeness(state(pose), pose, 25), pose.id).toBe(1);
    expect(closeness(state(pose, true), pose, 25), `${pose.id} mirrored`).toBe(1);
    expect(closeness(standing(), pose, 25), `${pose.id} standing`).toBeLessThan(1);
    if (pose.check !== 'arms') continue;
    for (const other of POSES) {
      if (other === pose || other.check !== 'arms') continue;
      expect(closeness(state(other), pose, 25), `${other.id} as ${pose.id}`).toBeLessThan(1);
    }
  }
});

/** Moves the right hand along a line for some seconds, with nothing else going on. */
function move(game: Fruit | Moles, from: Point, to: Point, seconds: number) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    const right = { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p };
    game.update([standing({ joints: figure({ x: 800, ...SPOT }), hands: { left: null, right } })], 1 / 60);
  }
}

describe('fruit', () => {
  const still = (x: number, kind: Thrown['kind'] = 'apple'): Thrown =>
    ({ kind, x, y: 400, r: 50, vx: 0, vy: 0, gravity: 0, cut: null });
  const start = (...thrown: Thrown[]) => {
    const game = new Fruit();
    game.start(context());
    game.thrown = thrown;
    return game;
  };

  test('a swing cuts, a slow hand and a resting one do not', () => {
    const score = (from: number, to: number, seconds: number) => {
      const game = start(still(1000));
      move(game, { x: from, y: 400 }, { x: to, y: 400 }, seconds);
      return game.getScore();
    };
    expect([score(850, 1150, 0.25), score(850, 1150, 3), score(1000, 1000, 1)]).toEqual([1, 0, 0]);
  });

  test('three in one swing earn a combo', () => {
    const game = start(still(900), still(1000), still(1100));
    move(game, { x: 800, y: 400 }, { x: 1200, y: 400 }, 0.3);
    expect(game.getScore()).toBe(5);
  });

  test('a rock costs points, but never more than there are', () => {
    const game = start(still(900), still(1050, 'rock'));
    move(game, { x: 800, y: 400 }, { x: 1200, y: 400 }, 0.3);
    expect(game.getScore()).toBe(0);
  });
});

describe('moles', () => {
  const guest = (kind: Guest['kind'], hole: number): Guest => ({ hole, who: 0, kind, at: 0, stay: 10, bopped: null });
  const strike = (kind: Guest['kind'], seconds: number) => {
    const game = new Moles();
    game.start(context());
    game.update([standing({ joints: figure({ x: 800, ...SPOT }) })], 0.2);
    game.guests = [guest('mole', 1), guest(kind, 3)];
    const [a, b] = [holeAt(1, 0, 1), holeAt(3, 0, 1)];
    move(game, { x: a.x - 200, y: a.y }, { x: a.x + 20, y: a.y }, 0.2);
    move(game, { x: b.x - 200, y: b.y }, { x: b.x + 20, y: b.y }, seconds);
    return game.getScore();
  };

  test('a strike counts, gold counts three times, and rabbits cost', () => {
    expect([strike('mole', 0.2), strike('gold', 0.2), strike('rabbit', 0.2)]).toEqual([2, 4, 0]);
  });
});

describe('walls', () => {
  const shapes: Shape[] = [];
  for (let seed = 0; seed < 8; seed++) {
    const game = new Walls();
    game.start({ ...context(), random: seeded(seed) });
    while (game.time < 60) {
      game.update([standing()], 0.05);
      if (game.wall && shapes.at(-1) !== game.wall.shape) shapes.push(game.wall.shape);
    }
    expect(game.getScore()).toBe(0);
  }
  const state = (shape: Shape) => standing({ joints: bodyOf(shape, 800), crouch: shape.duck ? 1 : 0 });

  test('every wall lets its own shape through', () => {
    expect(shapes.length).toBeGreaterThan(60);
    for (const shape of shapes) expect(fits(state(shape), shape.side * 0.8, shape, 33), JSON.stringify(shape)).toBe(true);
  });

  test('the wrong side, the wrong arm and standing up do not fit', () => {
    const shape: Shape = { arms: { left: [12, 6], right: [168, 175] }, duck: true, side: 1 };
    expect(fits(state(shape), 0, shape, 33)).toBe(false);
    expect(fits(state({ ...shape, duck: false }), 0.8, shape, 33)).toBe(false);
    const other = { ...shape, arms: { left: shape.arms!.right, right: shape.arms!.left } };
    expect(fits(state(other), 0.8, shape, 33)).toBe(false);
  });
});
