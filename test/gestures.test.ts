import { describe, expect, test } from 'vitest';
import { figure } from '../src/figure';
import { Sim } from './sim';

/** Counts rising edges of a state while running. */
function count(sim: Sim, seconds: number, state: 'jumping' | 'crouching', bot?: (sim: Sim, dt: number) => void) {
  let total = 0;
  let before = false;
  sim.run(seconds, (s, dt) => {
    bot?.(s, dt);
    const now = s.session.player[state];
    if (now && !before) total++;
    before = now;
  });
  return total;
}

const seeds = Array.from({ length: 12 }, (_, i) => i + 1);

describe.each([
  { fps: 30, noise: 0.01 },
  { fps: 20, noise: 0.02 },
])('at $fps detections a second, noise $noise', (options) => {
  test('finds at least 9 of 10 jumps, each once', () => {
    for (const seed of seeds) {
      const sim = new Sim({ ...options, seed }).calibrate();
      let found = 0;
      for (let i = 0; i < 10; i++) {
        sim.child.jump(0.35 + sim.random() * 0.3);
        found += count(sim, 1.2, 'jumping');
      }
      expect(found, `seed ${seed}`).toBeGreaterThanOrEqual(9);
      expect(found, `seed ${seed}`).toBeLessThanOrEqual(10);
    }
  });

  test('finds at least 8 of 10 crouches', () => {
    for (const seed of seeds) {
      const sim = new Sim({ ...options, seed }).calibrate();
      let found = 0;
      for (let i = 0; i < 10; i++) {
        sim.child.target.crouch = 0.5 + sim.random() * 0.3;
        found += count(sim, 0.7, 'crouching');
        sim.child.rest();
        expect(count(sim, 1, 'jumping'), 'standing up is not a jump').toBe(0);
      }
      expect(found, `seed ${seed}`).toBeGreaterThanOrEqual(8);
      expect(found, `seed ${seed}`).toBeLessThanOrEqual(10);
    }
  });

  test('a minute of ordinary moving has at most one false jump', () => {
    for (const seed of seeds) {
      const sim = new Sim({ ...options, seed });
      sim.session.most = 1; // Or the waving hands would ask for a second player.
      sim.calibrate();
      let next = 0;
      const wander = ({ child, time, random }: Sim) => {
        if (time < next) return;
        next = time + 0.5 + random() * 1.5;
        child.target.x = 500 + random() * 600;
        child.target.distance = 2 + random() * 1.3;
        child.target.lift = random() < 0.2 ? 0.5 : 0;
        child.target.crouch = random() < 0.2 ? 0.6 : 0;
        child.target.left = [random() * 170, random() * 170];
        child.target.right = [random() * 170, random() * 170];
      };
      expect(count(sim, 60, 'jumping', wander), `seed ${seed}`).toBeLessThanOrEqual(1);
    }
  });
});

test('walking straight back is neither a jump nor a crouch', () => {
  for (const seed of seeds) {
    const sim = new Sim({ seed }).calibrate();
    sim.child.target.distance = 3.6;
    expect(count(sim, 2.5, 'jumping')).toBe(0);
    sim.child.target.distance = 2;
    expect(count(sim, 3, 'crouching')).toBe(0);
  }
});

test('still finds jumps after moving away and back', () => {
  const sim = new Sim().calibrate();
  for (const distance of [3.3, 2]) {
    sim.child.target.distance = distance;
    sim.run(4);
    sim.child.jump();
    expect(count(sim, 1, 'jumping')).toBe(1);
  }
});

test('a long crouch does not break the next stand', () => {
  const sim = new Sim().calibrate();
  sim.child.target.crouch = 0.7;
  sim.run(4);
  expect(sim.session.player.crouching).toBe(true);
  sim.child.rest();
  expect(count(sim, 1.5, 'jumping')).toBe(0);
  expect(sim.session.player.crouching).toBe(false);
  sim.child.jump();
  expect(count(sim, 1, 'jumping')).toBe(1);
});

test('a sibling walking behind does not take over', () => {
  const sim = new Sim().calibrate();
  for (let x = -100; x < 1700; x += 8) {
    sim.others = [figure({ x, ground: 640, torso: 125 })];
    sim.run(1 / 30);
    expect(Math.abs(sim.session.player.joints.leftHip!.x - sim.child.joints.leftHip.x)).toBeLessThan(60);
  }
});

test('a hand hidden for a moment stays, then goes', () => {
  const sim = new Sim({ dropout: 0, noise: 0 }).calibrate();
  sim.hidden = ['leftWrist'];
  sim.run(0.2);
  expect(sim.session.player.hands.left).not.toBeNull();
  sim.run(0.4);
  expect(sim.session.player.hands.left).toBeNull();
  expect(sim.session.player.hands.right).not.toBeNull();
});
