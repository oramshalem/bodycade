import { expect, test } from 'vitest';
import { Pace } from '../src/games/game';
import { LaneRun, type LaneMoves, type Unlocks } from '../src/games/lanes';
import { difficulty, type Play, type Run } from '../src/games/run';
import { Dino, Trains } from '../src/games/runner';
import { Space } from '../src/games/space';
import { DEFAULT_TUNING } from '../src/tuning';
import { seeded } from './sim';

const LEVELS = [1, 2, 3, 4, 5, 6, 8, 10, 14, 20, 40];
const silent: Play = () => {};
const make = {
  trains: (level: number, seed: number) => build(new Trains(), level, seed),
  dino: (level: number, seed: number) => build(new Dino(), level, seed),
  space: (level: number, seed: number) => build(new Space(), level, seed),
};
function build(game: Trains | Dino | Space, level: number, seed: number) {
  const random = seeded(seed);
  game.prepare(level, random);
  game.start({ random, play: silent, say() {}, tuning: DEFAULT_TUNING, pace: new Pace(), feet: true, players: 1 });
  return game.run;
}

test.each(Object.keys(make) as (keyof typeof make)[])('%s: every level can be finished without a crash', (id) => {
  for (const level of LEVELS) {
    for (let seed = 1; seed <= 8; seed++) {
      const run = make[id](level, seed) as Run<unknown>;
      while (!run.outcome) run.step(run.autopilot(0.2), 1 / 60);
      expect(run.outcome, `level ${level}, seed ${seed}`).toBe('won');
      expect(run.hearts, `level ${level}, seed ${seed}`).toBe(3);
      expect(run.coins).toBeGreaterThan(40);
    }
  }
});

test('levels only get harder, and losing makes the same level easier', () => {
  for (let level = 1; level < 30; level++) {
    const [now, next, eased] = [difficulty(level), difficulty(level + 1), difficulty(level, 2)];
    expect(next.speed).toBeGreaterThanOrEqual(now.speed);
    expect(next.gap).toBeLessThanOrEqual(now.gap);
    expect(eased.speed).toBeLessThan(now.speed);
    expect(eased.gap).toBeGreaterThan(now.gap);
  }
  expect(difficulty(1, 100)).toEqual(difficulty(1, 5));
});

/** A run with one kind of obstacle only. */
const only = (kind: Unlocks[number][0], level = 1) => {
  const run = new LaneRun(difficulty(level), seeded(4), silent, [[kind, 1]], [6]);
  run.prizes = [];
  return run;
};
const idle: LaneMoves = { lane: 0, jump: false, duck: false, smash: false };

test('standing still loses all hearts', () => {
  for (const id of ['trains', 'dino'] as const) {
    const run = make[id](1, 2) as LaneRun;
    while (!run.outcome) run.step(idle, 1 / 60);
    expect(run.outcome).toBe('lost');
    expect(run.progress).toBeLessThan(0.7);
  }
});

test.each(['jump', 'duck', 'smash'] as const)('%s: a bit early or late counts, too early or never does not', (kind) => {
  const crashes = (offset: number) => {
    const run = only(kind);
    const block = { kind, lane: 0 as const, at: 30, length: 0.6, done: false, brokenAt: null };
    run.blocks = [block];
    while (run.distance < 40) {
      const seconds = (run.distance - 30) / run.speed;
      run.step({ ...idle, [kind]: Math.abs(seconds - offset) < 0.03 }, 1 / 60);
    }
    return 3 - run.hearts;
  };
  expect([-0.9, -0.4, 0, 0.15, 0.5].map(crashes)).toEqual([1, 0, 0, 0, 1]);
});

test('a shield takes one crash, and a crash gives time to recover', () => {
  const run = only('dodge');
  run.shield = true;
  run.blocks = [10, 14, 60].map((at) => ({ kind: 'dodge', lane: 0, at, length: 2, done: false, brokenAt: null }));
  while (run.distance < 30) run.step(idle, 1 / 60);
  expect([run.hearts, run.shield]).toEqual([3, false]);
  while (run.distance < 70) run.step(idle, 1 / 60);
  expect(run.hearts).toBe(2);
});

test('the magnet pulls coins from other lanes, and double counts twice', () => {
  const run = only('dodge');
  run.blocks = [];
  run.coinsAhead = [20, 22].map((at) => ({ x: 2.2, y: 0, at, taken: false }));
  run.until.magnet = run.until.double = 100;
  while (run.distance < 30) run.step(idle, 1 / 60);
  expect(run.coins).toBe(4);
});

test('the rocket flies over everything and lands safely', () => {
  for (let seed = 1; seed < 20; seed++) {
    const run = new LaneRun(difficulty(6), seeded(seed), silent, [['dodge', 1], ['ramp', 1]], [6, 18]);
    run.prizes = [{ x: 0, y: 0, at: 5, taken: false, power: 'rocket' }];
    while (!run.has('rocket')) run.step(idle, 1 / 60);
    while (run.has('rocket')) run.step(idle, 1 / 60);
    const landed = run.time;
    while (run.time < landed + 1.4) run.step(idle, 1 / 60);
    expect(run.hearts).toBe(3);
  }
});

test('a ramp leads to the roof, and off it again', () => {
  const run = only('ramp');
  run.blocks = [{ kind: 'ramp', lane: 0, at: 10, length: 14, done: false, brokenAt: null }];
  while (run.distance < 20) run.step(idle, 1 / 60);
  expect(run.y).toBeCloseTo(2, 1);
  while (run.distance < 30) run.step(idle, 1 / 60);
  expect([run.y, run.hearts]).toEqual([0, 3]);
});
