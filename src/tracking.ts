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
/** How long someone hidden is believed to keep walking. */
const MAX_COASTING = 1;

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

/** One person in one detection. */
export interface Body {
  joints: Joints;
  hips: Point;
  torso: number;
}

/** Turns raw detections into one steady player. All times are in seconds. */
export class Tracker {
  gestures: Gestures | null = null;
  private tracks = new Map<JointName, Track>();
  private lastSeen = -Infinity;
  private lastBody: Body | null = null;
  /** Across the stage, in pixels a second. */
  private pace = 0;
  private calibratedTorso = Infinity;
  private pointer: 'left' | 'right' = 'right';

  constructor(private tuning: Tuning) {}

  calibrate(stance: Stance) {
    this.calibratedTorso = stance.torso;
    this.gestures = new Gestures({ ...stance }, this.tuning);
  }

  private forget() {
    this.tracks.clear();
    this.lastBody = null;
    this.pace = 0;
    this.lastSeen = -Infinity;
  }

  knows(now: number) {
    return !!this.lastBody && this.seen(now);
  }

  seen(now: number) {
    return now - this.lastSeen <= LOST_AFTER;
  }

  /** Where the known player should be by now, across the stage. */
  expectedX(now: number) {
    return this.lastBody!.hips.x + this.pace * Math.min(now - this.lastSeen, MAX_COASTING);
  }

  /** How unlikely it is that this body is the known player. */
  distanceTo({ hips, torso }: Body, now: number): number {
    const last = this.lastBody!;
    const ratio = torso / last.torso;
    const away = distance(hips, { x: this.expectedX(now), y: last.hips.y });
    // A sibling is usually too far from the last position, or another size.
    if (away > last.torso * (1 + 3 * (now - this.lastSeen)) || ratio < 0.6 || ratio > 1.6) return Infinity;
    return away + Math.abs(Math.log(ratio)) * last.torso;
  }

  /** Takes the body that was found to be this player. */
  detect(body: Body, now: number) {
    const { joints } = body;
    if (this.lastBody && !this.seen(now)) this.forget();
    // After an absence the child may stand elsewhere, so start from there.
    if (!this.lastBody && this.gestures) {
      this.gestures = new Gestures(stanceOf(joints)!, this.tuning);
    }
    const dt = Number.isFinite(this.lastSeen) ? now - this.lastSeen : 0;
    this.lastSeen = now;
    if (this.lastBody && dt > 0) {
      this.pace += ((body.hips.x - this.lastBody.hips.x) / dt - this.pace) * (1 - Math.exp(-dt / 0.12));
    }
    this.lastBody = body;
    for (const name of NAMES) {
      const p = joints[name];
      if (p) this.follow(name, p, now);
    }
    this.gestures?.update(this.positions(now, false), dt);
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
      visible: this.seen(now),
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

/** Everyone in the picture whose body can be measured. */
export function bodiesIn(poses: Pose[], aspect: number): Body[] {
  return poses.flatMap((pose) => {
    const joints = visibleJoints(pose, aspect);
    const body = trunk(joints);
    return body?.length ? [{ joints, hips: body.hips, torso: body.length }] : [];
  });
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
