import { trunk, type Joints } from './figure';
import { isRaised, stanceOf, type Stance } from './gestures';
import { STAGE, homeOf } from './stage';
import type { PlayerState } from './tracking';

export type Hint = 'enter' | 'back' | 'forward' | 'left' | 'right';
export type CalibrationStep = 'position' | 'still' | 'hands' | 'done';

const STILL_SECONDS = 2;
const HANDS_SECONDS = 0.3;
/** Then play without the feet: every game without jumps works. */
const GIVE_UP_ON_FEET = 8;
const TORSO = { min: 80, max: 250 };
/** How far from their place players may stand: more when alone. */
const OFF_CENTER = [0.18, 0.12].map((share) => STAGE.w * share);

/** Gets the child into place, learns how they stand, then waits for raised hands. */
export class Calibration {
  step: CalibrationStep = 'position';
  hint: Hint | null = 'enter';
  stance: Stance | null = null;
  /** 0 to 1 while standing still. */
  progress = 0;
  private samples: Stance[] = [];
  private startX = 0;
  private withoutFeet = 0;
  private raised = 0;

  constructor(private who = 0, private players = 1) {}

  update(player: PlayerState, dt: number) {
    if (this.step === 'done') return;
    if (this.step === 'hands') return this.waitForHands(player, dt);
    this.hint = hintFor(player.joints, homeOf(this.who, this.players), OFF_CENTER[this.players - 1]!);
    const { head, leftWrist, rightWrist, leftAnkle, rightAnkle } = player.joints;
    const feet = !!leftAnkle && !!rightAnkle && Math.max(leftAnkle.y, rightAnkle.y) <= STAGE.h;
    const upper = !!head && head.y >= 0 && !!leftWrist && !!rightWrist;
    this.withoutFeet = !this.hint && upper && !feet ? this.withoutFeet + dt : 0;
    const ready = !this.hint && upper && (feet || this.withoutFeet > GIVE_UP_ON_FEET);
    if (!ready && !this.hint) this.hint = 'back';
    // `withoutFeet` must keep counting while standing still, so only this resets.
    if (!ready) return this.restart();
    this.standStill(player.joints, feet, dt);
  }

  private restart() {
    this.step = 'position';
    this.samples = [];
    this.progress = 0;
  }

  private standStill(joints: Joints, feet: boolean, dt: number) {
    const stance = stanceOf(joints)!;
    const { x } = trunk(joints)!.hips;
    const first = this.samples[0];
    if (!first) this.startX = x;
    else if (
      Math.abs(x - this.startX) > first.torso * 0.25 ||
      Math.abs(stance.hips - first.hips) > first.torso * 0.15
    ) {
      return this.restart();
    }
    this.step = 'still';
    this.samples.push(feet ? stance : { ...stance, ankles: null });
    this.progress = Math.min(1, this.progress + dt / STILL_SECONDS);
    if (this.progress < 1) return;
    this.stance = average(this.samples);
    this.step = 'hands';
  }

  private waitForHands({ hands, joints }: PlayerState, dt: number) {
    const body = trunk(joints);
    const both = !!body && isRaised(hands.left, body.shoulders.y) && isRaised(hands.right, body.shoulders.y);
    this.raised = both ? this.raised + dt : 0;
    if (this.raised >= HANDS_SECONDS) this.step = 'done';
  }
}

function hintFor(joints: Joints, home: number, room: number): Hint | null {
  const body = trunk(joints);
  if (!body) return 'enter';
  if (body.length > TORSO.max) return 'back';
  if (body.length < TORSO.min) return 'forward';
  // The picture is a mirror, so the arrow matches what the child sees.
  if (body.hips.x < home - room) return 'right';
  if (body.hips.x > home + room) return 'left';
  return null;
}

function average(samples: Stance[]): Stance {
  const mean = (pick: (s: Stance) => number) =>
    samples.reduce((sum, s) => sum + pick(s), 0) / samples.length;
  const feet = samples.every((s) => s.ankles !== null);
  return {
    torso: mean((s) => s.torso),
    shoulders: mean((s) => s.shoulders),
    hips: mean((s) => s.hips),
    ankles: feet ? mean((s) => s.ankles ?? 0) : null,
  };
}
