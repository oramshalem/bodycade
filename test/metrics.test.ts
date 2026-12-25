import { expect, test } from 'vitest';
import { problemOf } from '../src/camera';
import { RateMeter, jitter, judge, summarize, type Sample } from '../src/metrics';
import { pickPlayer, seesPart, torsoLength } from '../src/pose/body';
import type { Pose } from '../src/pose/protocol';

/** A standing body with a torso of 0.2 * size, shifted by dx and dy. */
function body(dx = 0, dy = 0, size = 1): Pose {
  const pose: Pose = Array.from({ length: 33 }, () => ({ x: 0.5 + dx, y: 0.5 + dy, visibility: 1 }));
  for (const i of [11, 12]) pose[i]!.y = 0.4 + dy;
  for (const i of [23, 24]) pose[i]!.y = 0.4 + 0.2 * size + dy;
  return pose;
}

const samples = (poses: (Pose | null)[], step = 40): Sample[] =>
  poses.map((pose, i) => ({ pose, receivedAt: i * step, latencyMs: 80 }));

test('rate counts events per second and drops during a stall', () => {
  const meter = new RateMeter();
  for (let t = 0; t <= 1000; t += 40) meter.tick(t);
  expect(meter.rate(1000)).toBeCloseTo(25);
  expect(meter.rate(1020)).toBeCloseTo(25);
  expect(meter.rate(2000)).toBeLessThan(15);
  expect(meter.rate(9000)).toBe(0);
});

test('torso length and picking the closest person', () => {
  expect(torsoLength(body(), 16 / 9)).toBeCloseTo(0.2);
  const near = body(0, 0, 2);
  expect(pickPlayer([body(), near], 1)).toBe(near);
  expect(pickPlayer([], 1)).toBeNull();
});

test('a joint outside the frame is not seen, however confident', () => {
  const pose = body();
  expect(seesPart(pose, 'feet')).toBe(true);
  pose[27]!.y = 1.05;
  expect(seesPart(pose, 'feet')).toBe(false);
});

test('jitter ignores steady movement and measures noise', () => {
  const moving = Array.from({ length: 60 }, (_, i) => body(i * 0.005));
  expect(jitter(samples(moving), 1)).toBeCloseTo(0);

  // Deterministic Gaussian noise, 0.004 of the image = 0.02 torso.
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noise = () => 0.004 * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  const noisy = Array.from({ length: 400 }, (_, i) =>
    body(i * 0.0005).map((j) => ({ ...j, x: j.x + noise(), y: j.y + noise() })),
  );
  expect(jitter(samples(noisy), 1)).toBeGreaterThan(0.017);
  expect(jitter(samples(noisy), 1)).toBeLessThan(0.023);
});

test('a steady run passes', () => {
  const report = summarize(samples(Array(250).fill(body())), 0, 10_000, 1);
  expect(report.detectionsPerSecond).toBeCloseTo(25);
  expect(judge(report).every((c) => c.pass)).toBe(true);
});

test('a one second loss fails, even when most frames are good', () => {
  const poses = Array.from({ length: 750 }, (_, i) => (i >= 100 && i < 125 ? null : body()));
  const report = summarize(samples(poses), 0, 30_000, 1);
  expect(report.longestLoss).toBeCloseTo(1.04);
  expect(judge(report).filter((c) => !c.pass)).toHaveLength(1);
});

test('no detections at all fails instead of looking perfect', () => {
  const report = summarize([], 0, 30_000, 1);
  expect(report.longestLoss).toBe(30);
  expect(judge(report).some((c) => c.pass)).toBe(false);
});

test('camera errors map to what the parent should do', () => {
  expect(problemOf('NotAllowedError')).toBe('denied');
  expect(problemOf('NotReadableError')).toBe('busy');
  expect(problemOf('NotFoundError')).toBe('missing');
});
