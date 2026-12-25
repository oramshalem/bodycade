import { expect, test } from 'vitest';
import { figure } from '../src/figure';
import { POSES, closeness } from '../src/games/copycat';
import { Bubbles } from '../src/games/bubbles';
import { Lava } from '../src/games/lava';
import { Pace, type GameContext } from '../src/games/game';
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
