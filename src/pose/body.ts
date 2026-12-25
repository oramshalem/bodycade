import type { Joint, Pose } from './protocol';

export const MIN_VISIBILITY = 0.5;

const L_SHOULDER = 11;
const R_SHOULDER = 12;
const L_HIP = 23;
const R_HIP = 24;

/** Joints that must be seen for each body part, by MediaPipe landmark index. */
export const PARTS = {
  head: [0],
  torso: [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP],
  hands: [15, 16],
  feet: [27, 28],
} as const;

export type Part = keyof typeof PARTS;

export const BONES: [number, number][] = [
  [L_SHOULDER, R_SHOULDER], [L_HIP, R_HIP],
  [L_SHOULDER, L_HIP], [R_SHOULDER, R_HIP],
  [L_SHOULDER, 13], [13, 15], [R_SHOULDER, 14], [14, 16],
  [L_HIP, 25], [25, 27], [27, 31], [R_HIP, 26], [26, 28], [28, 32],
];

/** The model also guesses joints outside the image, so being in frame is checked too. */
export function isSeen(joint: Joint | undefined): boolean {
  return !!joint && joint.visibility >= MIN_VISIBILITY &&
    joint.x >= 0 && joint.x <= 1 && joint.y >= 0 && joint.y <= 1;
}

export function seesPart(pose: Pose | null, part: Part): boolean {
  return !!pose && PARTS[part].every((i) => isSeen(pose[i]));
}

/** Mid-shoulders to mid-hips, in image heights. The unit for every distance in the game. */
export function torsoLength(pose: Pose, aspect: number): number {
  const [ls, rs, lh, rh] = [pose[L_SHOULDER], pose[R_SHOULDER], pose[L_HIP], pose[R_HIP]];
  if (!ls || !rs || !lh || !rh) return 0;
  return Math.hypot(((ls.x + rs.x - lh.x - rh.x) / 2) * aspect, (ls.y + rs.y - lh.y - rh.y) / 2);
}

/** Until calibration picks a player, the biggest person is the closest one. */
export function pickPlayer(poses: Pose[], aspect: number): Pose | null {
  let best: Pose | null = null;
  for (const pose of poses) {
    if (!best || torsoLength(pose, aspect) > torsoLength(best, aspect)) best = pose;
  }
  return best;
}
