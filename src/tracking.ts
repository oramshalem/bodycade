import { trunk, type JointName, type Joints } from './figure';
import { Gestures, handToStage, palm, stanceOf, type Stance } from './gestures';
import { MIN_VISIBILITY } from './pose/body';
import type { Pose } from './pose/protocol';
import { STAGE, distance, toStage, type Point } from './stage';
import type { Tuning } from './tuning';

export interface PlayerState {
  /** False once shoulders and hips have been gone for LOST_AFTER. */
  visible: boolean;
  joints: Joints;
  /** Standing torso length, the unit for distances. */
  torso: number;
  jumping: boolean;
  crouching: boolean;
  /** 0 when standing, 1 at the crouch threshold. */
  crouch: number;
  tooClose: boolean;
  hands: { left: Point | null; right: Point | null };
  /** Where the higher hand points on the stage. */
  cursor: Point | null;
}

/** Where each joint is in a MediaPipe pose. */
export const LANDMARKS: Record<JointName, number> = {
  head: 0,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14, leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
};
const NAMES = Object.keys(LANDMARKS) as JointName[];

/** Seconds. */
const LOST_AFTER = 2;
const HOLD_JOINT = 0.2;
const MAX_EXTRAPOLATION = 0.05;
/** The model still guesses well slightly outside the picture. */
const EDGE = 0.1;
const HAND_SWITCH = 0.15;

/** One Euro filter: smooths strongly at rest and lightly during fast movement. */
export class OneEuro {
  private value: number | null = null;
  private speed = 0;
  constructor(private minCutoff = 1.7, private beta = 0.03) {}

  next(x: number, dt: number): number {
    if (this.value === null || dt <= 0) return (this.value = x);
    const alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    this.speed += alpha(1) * ((x - this.value) / dt - this.speed);
    this.value += alpha(this.minCutoff + this.beta * Math.abs(this.speed)) * (x - this.value);
    return this.value;
  }
}

interface Track extends Point {
  fx: OneEuro;
  fy: OneEuro;
  vx: number;
  vy: number;
  at: number;
}

/** Turns raw detections into one steady player. All times are in seconds. */
export class Tracker {
  gestures: Gestures | null = null;
  private tracks = new Map<JointName, Track>();
  private lastSeen = -Infinity;
  private lastBody: { hips: Point; torso: number } | null = null;
  private calibratedTorso = Infinity;
  private pointer: 'left' | 'right' = 'right';

  constructor(private tuning: Tuning) {}

  calibrate(stance: Stance) {
    this.calibratedTorso = stance.torso;
    this.gestures = new Gestures({ ...stance }, this.tuning);
  }

  /** Forgets the player, so the next calibration can choose anyone. */
  reset() {
    this.gestures = null;
    this.calibratedTorso = Infinity;
    this.forget();
  }

  private forget() {
    this.tracks.clear();
    this.lastBody = null;
    this.lastSeen = -Infinity;
  }

  detect(poses: Pose[], aspect: number, now: number) {
    const returning = this.lastBody && now - this.lastSeen > LOST_AFTER;
    if (returning) this.forget();
    const joints = this.choose(poses.map((pose) => visibleJoints(pose, aspect)), now);
    if (!joints) return;
    const body = trunk(joints)!;
    // After an absence the child may stand elsewhere, so start from there.
    if (!this.lastBody && this.gestures) {
      this.gestures = new Gestures(stanceOf(joints)!, this.tuning);
    }
    const dt = Number.isFinite(this.lastSeen) ? now - this.lastSeen : 0;
    this.lastSeen = now;
    this.lastBody = { hips: body.hips, torso: body.length };
    for (const name of NAMES) {
      const p = joints[name];
      if (p) this.follow(name, p, now);
    }
    this.gestures?.update(this.positions(now, false), dt);
  }

  private choose(people: Joints[], now: number): Joints | null {
    let best: Joints | null = null;
    let bestCost = Infinity;
    for (const joints of people) {
      const body = trunk(joints);
      if (!body || !body.length) continue;
      let cost = -body.length; // With nobody to follow, the biggest is the closest.
      if (this.lastBody) {
        const { hips, torso } = this.lastBody;
        const ratio = body.length / torso;
        cost = distance(body.hips, hips);
        // A sibling is usually too far from the last position, or another size.
        if (cost > torso * (1 + 3 * (now - this.lastSeen)) || ratio < 0.6 || ratio > 1.6) continue;
      }
      if (cost < bestCost) {
        best = joints;
        bestCost = cost;
      }
    }
    return best;
  }

  private follow(name: JointName, p: Point, now: number) {
    const old = this.tracks.get(name);
    if (!old || now - old.at > HOLD_JOINT) {
      const track = { fx: new OneEuro(), fy: new OneEuro(), vx: 0, vy: 0, at: now, ...p };
      track.fx.next(p.x, 0);
      track.fy.next(p.y, 0);
      this.tracks.set(name, track);
      return;
    }
    const dt = now - old.at;
    if (dt <= 0) return;
    const x = old.fx.next(p.x, dt);
    const y = old.fy.next(p.y, dt);
    Object.assign(old, { vx: (x - old.x) / dt, vy: (y - old.y) / dt, x, y, at: now });
  }

  private positions(now: number, extrapolate = true): Joints {
    const joints: Joints = {};
    for (const [name, t] of this.tracks) {
      const age = now - t.at;
      if (age > HOLD_JOINT + MAX_EXTRAPOLATION) continue;
      const ahead = extrapolate ? Math.min(age, MAX_EXTRAPOLATION) : 0;
      joints[name] = { x: t.x + t.vx * ahead, y: t.y + t.vy * ahead };
    }
    return joints;
  }

  state(now: number): PlayerState {
    const joints = this.positions(now);
    const g = this.gestures;
    const body = trunk(joints);
    const torso = g?.stance.torso ?? body?.length ?? 1;
    const hands = {
      left: palm(joints.leftElbow, joints.leftWrist),
      right: palm(joints.rightElbow, joints.rightWrist),
    };
    return {
      visible: now - this.lastSeen <= LOST_AFTER,
      joints,
      torso,
      jumping: g?.jumping ?? false,
      crouching: g?.crouching ?? false,
      crouch: g ? Math.min(1, g.crouchDepth / this.tuning.crouch) : 0,
      tooClose: !!body && body.length > this.calibratedTorso * 1.5,
      hands,
      cursor: body && this.cursor(hands, body.shoulders, torso),
    };
  }

  private cursor(hands: PlayerState['hands'], chest: Point, torso: number): Point | null {
    const other = this.pointer === 'left' ? 'right' : 'left';
    const [mine, theirs] = [hands[this.pointer], hands[other]];
    // A clear difference is needed to switch, or two raised hands would flicker.
    if (theirs && (!mine || theirs.y < mine.y - HAND_SWITCH * torso)) this.pointer = other;
    const hand = hands[this.pointer];
    return hand && handToStage(hand, chest, torso, STAGE);
  }
}

function visibleJoints(pose: Pose, aspect: number): Joints {
  const joints: Joints = {};
  for (const name of NAMES) {
    const j = pose[LANDMARKS[name]];
    if (!j || j.visibility < MIN_VISIBILITY) continue;
    if (j.x < -EDGE || j.x > 1 + EDGE || j.y < -EDGE || j.y > 1 + EDGE) continue;
    joints[name] = toStage(j, aspect);
  }
  return joints;
}
