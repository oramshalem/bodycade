import { middle, type Point } from './stage';

export type JointName =
  | 'head'
  | `${'left' | 'right'}${'Shoulder' | 'Elbow' | 'Wrist' | 'Hip' | 'Knee' | 'Ankle'}`;

export type Joints = Partial<Record<JointName, Point>>;

/**
 * Upper arm and forearm directions in degrees: 0 is down, 90 is out to the
 * side, 180 is up, and negative points across the body.
 */
export type ArmAngles = [upper: number, forearm: number];

export interface FigureOptions {
  x: number;
  /** Ankle height when standing. */
  ground: number;
  torso: number;
  left?: ArmAngles;
  right?: ArmAngles;
  /** How far the shoulders drop, in torsos. */
  crouch?: number;
  /** How far the whole body rises, in torsos. */
  jump?: number;
  /** How far the right foot is lifted, in torsos. */
  lift?: number;
}

const ARMS_DOWN: ArmAngles = [12, 6];

/** Builds a front-view body. Demos, animals and the simulated player all use it. */
export function figure(o: FigureOptions): Required<Joints> {
  const { x, torso: t, crouch = 0, jump = 0, lift = 0 } = o;
  const feet = o.ground - jump * t;
  const hips = feet - (1.4 - crouch) * t;
  const shoulders = hips - t;
  const at = (dx: number, y: number): Point => ({ x: x + dx * t, y });
  const reach = (from: Point, side: number, angle: number, length: number): Point => {
    const a = (angle * Math.PI) / 180;
    return { x: from.x + side * Math.sin(a) * length * t, y: from.y + Math.cos(a) * length * t };
  };
  const arm = (side: number, [upper, forearm]: ArmAngles) => {
    const shoulder = at(side * 0.36, shoulders);
    const elbow = reach(shoulder, side, upper, 0.6);
    return { shoulder, elbow, wrist: reach(elbow, side, forearm, 0.55) };
  };
  const leg = (side: number, up: number) => {
    const ankle = at(side * 0.24, feet - up * t);
    const bend = side * (0.24 + crouch * 0.5 + up * 0.4);
    return { hip: at(side * 0.22, hips), knee: at(bend, (hips + ankle.y) / 2), ankle };
  };
  // The picture is a mirror, so the left hand is on the left.
  const [la, ra] = [arm(-1, o.left ?? ARMS_DOWN), arm(1, o.right ?? ARMS_DOWN)];
  const [ll, rl] = [leg(-1, 0), leg(1, lift)];
  return {
    head: at(0, shoulders - 0.55 * t),
    leftShoulder: la.shoulder, leftElbow: la.elbow, leftWrist: la.wrist,
    rightShoulder: ra.shoulder, rightElbow: ra.elbow, rightWrist: ra.wrist,
    leftHip: ll.hip, leftKnee: ll.knee, leftAnkle: ll.ankle,
    rightHip: rl.hip, rightKnee: rl.knee, rightAnkle: rl.ankle,
  };
}

/** The same body with every joint moved. */
export const moved = (joints: Joints, move: (p: Point) => Point) =>
  Object.fromEntries(Object.entries(joints).map(([name, p]) => [name, move(p)])) as Joints;

export const LIMBS: [JointName, JointName][] = [
  ['leftHip', 'leftKnee'], ['leftKnee', 'leftAnkle'],
  ['rightHip', 'rightKnee'], ['rightKnee', 'rightAnkle'],
  ['leftShoulder', 'leftElbow'], ['leftElbow', 'leftWrist'],
  ['rightShoulder', 'rightElbow'], ['rightElbow', 'rightWrist'],
];

export interface Trunk {
  shoulders: Point;
  hips: Point;
  length: number;
}

export function trunk(j: Joints): Trunk | null {
  if (!j.leftShoulder || !j.rightShoulder || !j.leftHip || !j.rightHip) return null;
  const shoulders = middle(j.leftShoulder, j.rightShoulder);
  const hips = middle(j.leftHip, j.rightHip);
  return { shoulders, hips, length: Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y) };
}
