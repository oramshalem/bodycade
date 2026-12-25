import { t } from './i18n';
import { PARTS, isSeen, seesPart, torsoLength, type Part } from './pose/body';
import type { Pose } from './pose/protocol';

/** Events per second over the last couple of seconds. */
export class RateMeter {
  private times: number[] = [];
  constructor(private windowMs = 2000) {}

  tick(now: number) {
    this.times.push(now);
    this.trim(now);
  }

  rate(now: number): number {
    this.trim(now);
    const first = this.times[0];
    const last = this.times.at(-1);
    if (first === undefined || last === undefined || last === first) return 0;
    // Counting up to `now` once events are overdue lets a stall show at once.
    const gap = (last - first) / (this.times.length - 1);
    const span = last - first + Math.max(0, now - last - gap);
    return ((this.times.length - 1) * 1000) / span;
  }

  private trim(now: number) {
    while (this.times[0] !== undefined && this.times[0] < now - this.windowMs) this.times.shift();
  }
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export interface Sample {
  pose: Pose | null;
  receivedAt: number;
  latencyMs: number;
}

const JITTER_JOINTS = Object.values(PARTS).flat();
// Median |second difference| of unit Gaussian noise: 0.6745 * sqrt(1 + 4 + 1).
const NOISE_SCALE = 0.6745 * Math.sqrt(6);

/**
 * How much joints shake between frames, in torso lengths. It looks at each
 * point against the midpoint of its neighbours, so steady movement cancels out
 * and the child doesn't have to stand still.
 */
export function jitter(samples: Sample[], aspect: number): number | null {
  const shakes: number[] = [];
  for (let i = 2; i < samples.length; i++) {
    const [a, b, c] = [samples[i - 2]!.pose, samples[i - 1]!.pose, samples[i]!.pose];
    if (!a || !b || !c) continue;
    const torso = torsoLength(b, aspect);
    if (!torso) continue;
    for (const j of JITTER_JOINTS) {
      const [p, q, r] = [a[j], b[j], c[j]];
      if (!p || !q || !r || !isSeen(p) || !isSeen(q) || !isSeen(r)) continue;
      shakes.push((Math.abs(p.x - 2 * q.x + r.x) * aspect) / torso);
      shakes.push(Math.abs(p.y - 2 * q.y + r.y) / torso);
    }
  }
  const middle = median(shakes);
  return middle === null ? null : middle / NOISE_SCALE;
}

export interface Report {
  detectionsPerSecond: number;
  seen: Record<Part, number>;
  /** Longest stretch without the torso, in seconds. */
  longestLoss: number;
  jitter: number | null;
  latencyMs: number | null;
}

export function summarize(samples: Sample[], start: number, end: number, aspect: number): Report {
  const share = (part: Part) =>
    samples.length ? samples.filter((s) => seesPart(s.pose, part)).length / samples.length : 0;
  let lastSeen = start;
  let longest = 0;
  for (const s of samples) {
    if (!seesPart(s.pose, 'torso')) continue;
    longest = Math.max(longest, s.receivedAt - lastSeen);
    lastSeen = s.receivedAt;
  }
  longest = Math.max(longest, end - lastSeen);
  return {
    detectionsPerSecond: (samples.length * 1000) / (end - start),
    seen: { head: share('head'), torso: share('torso'), hands: share('hands'), feet: share('feet') },
    longestLoss: longest / 1000,
    jitter: jitter(samples, aspect),
    latencyMs: median(samples.map((s) => s.latencyMs)),
  };
}

// 20 per second is the spec's minimum. The rest are starting values: a jump is
// 0.2 torso, so shaking of 0.05 leaves a wide margin.
export const LIMITS = {
  detectionsPerSecond: 20,
  seen: { head: 0.9, torso: 0.95, hands: 0.8, feet: 0.9 } satisfies Record<Part, number>,
  longestLoss: 0.5,
  jitter: 0.05,
};

export interface Check {
  label: string;
  value: string;
  limit: string;
  pass: boolean;
}

const percent = (x: number) => `${Math.round(x * 100)}%`;

export function judge(r: Report): Check[] {
  const part = (label: string, key: Part): Check => ({
    label,
    value: percent(r.seen[key]),
    limit: t.check.atLeast(percent(LIMITS.seen[key])),
    pass: r.seen[key] >= LIMITS.seen[key],
  });
  return [
    {
      label: t.check.detections,
      value: r.detectionsPerSecond.toFixed(1),
      limit: t.check.atLeast(String(LIMITS.detectionsPerSecond)),
      pass: r.detectionsPerSecond >= LIMITS.detectionsPerSecond,
    },
    part(t.check.head, 'head'),
    part(t.check.torso, 'torso'),
    part(t.check.hands, 'hands'),
    part(t.check.feet, 'feet'),
    {
      label: t.check.longestLoss,
      value: t.check.seconds(r.longestLoss.toFixed(1)),
      limit: t.check.atMost(t.check.seconds(String(LIMITS.longestLoss))),
      pass: r.longestLoss <= LIMITS.longestLoss,
    },
    {
      label: t.check.jitter,
      value: r.jitter === null ? t.check.noData : `${(r.jitter * 100).toFixed(1)}%`,
      limit: t.check.atMost(percent(LIMITS.jitter)),
      pass: r.jitter !== null && r.jitter <= LIMITS.jitter,
    },
  ];
}
