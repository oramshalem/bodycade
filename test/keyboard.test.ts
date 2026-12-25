import { expect, test } from 'vitest';
import type { Goalie } from '../src/games/goalie';
import type { Trains } from '../src/games/runner';
import type { Walls } from '../src/games/walls';
import type { Space } from '../src/games/space';
import { KeyboardPlayer } from '../src/keyboard';
import { Session } from '../src/session';
import { DEFAULT_TUNING } from '../src/tuning';
import { seeded } from './sim';

const FRAME = 1 / 60;

function open(index: number) {
  const session = new Session({
    tuning: { ...DEFAULT_TUNING },
    random: seeded(5),
    audio: { play() {}, say() {}, music() {} },
    scores: { load: () => 0, save() {} },
  });
  const keys = new KeyboardPlayer(session);
  let time = 0;
  const until = (done: () => boolean, limit: number, act = () => {}) => {
    for (const end = time + limit; !done(); time += FRAME) {
      if (time > end) throw new Error(`still on ${session.screen}`);
      act();
      keys.update(time, FRAME);
      session.update(time, FRAME);
    }
  };
  const hold = (code: string, on: boolean) => (on ? keys.press(code) : keys.release(code));
  until(() => session.screen === 'lobby', 15);
  session.open(index);
  until(() => session.screen === 'play', 15);
  return { session, keys, until, hold };
}

test('the first train level can be won with keys alone', () => {
  const { session, keys, until, hold } = open(0);
  const { run } = session.game as Trains;
  let [lane, jumped] = [0, false];
  until(() => session.screen === 'end', 120, () => {
    const soon = run.autopilot(0.45);
    if (soon.lane !== lane) {
      keys.press(soon.lane > lane ? 'ArrowRight' : 'ArrowLeft');
      lane += Math.sign(soon.lane - lane);
    }
    const { jump } = run.autopilot(0.3);
    if (jump && !jumped) keys.press('ArrowUp');
    jumped = jump;
    hold('ArrowDown', soon.duck);
  });
  expect(session.won).toBe(true);
});

test('the arrows fly the ship up, down and across', () => {
  const { session, keys, until } = open(2);
  const { run } = session.game as Space;
  const fly = (code: string) => {
    keys.press(code);
    let left = 1;
    until(() => (left -= FRAME) < 0, 3);
    keys.release(code);
    return { x: run.x, y: run.y };
  };
  const up = fly('ArrowUp');
  const down = fly('ArrowDown');
  expect(up.y).not.toBeCloseTo(down.y, 1);
  expect(fly('ArrowRight').x).toBeGreaterThan(fly('ArrowLeft').x);
});

test('the mouse saves balls', () => {
  const { session, keys, until, hold } = open(5);
  const game = session.game as Goalie;
  until(() => session.screen === 'end', 90, () => {
    const ball = game.balls[0];
    if (ball) keys.point(ball.target);
    const away = ball ? ball.target.x - session.player.joints.leftHip!.x : 0;
    hold('ArrowRight', away > 100);
    hold('ArrowLeft', away < -100);
  });
  expect(game.getScore()).toBeGreaterThan(5);
});

test('Enter strikes the pose', () => {
  const { session, keys, until } = open(6);
  keys.press('Enter');
  until(() => session.screen === 'end', 90);
  expect(session.game!.getScore()).toBeGreaterThan(5);
});

test('keys alone get through walls', () => {
  const { session, keys, until, hold } = open(9);
  const game = session.game as Walls;
  let lane = 0;
  until(() => session.screen === 'end', 90, () => {
    const shape = game.wall?.shape;
    const side = shape?.side ?? 0;
    if (side !== lane) keys.press(side > lane ? 'ArrowRight' : 'ArrowLeft');
    lane += Math.sign(side - lane);
    hold('Enter', !!shape?.arms);
    hold('ArrowDown', !!shape?.duck);
  });
  expect(game.getScore()).toBeGreaterThan(7);
});

test('other keys are left for the shortcuts', () => {
  const { keys } = open(0);
  expect(keys.press('KeyF')).toBe(false);
  expect(keys.press('ArrowUp')).toBe(true);
});
