import { trunk, type Joints } from './figure';
import { clamp, middle, type Point } from './stage';
import type { Tuning } from './tuning';

/** How the child stands, in stage units. */
export interface Stance {
  torso: number;
  shoulders: number;
  hips: number;
  /** Null when the feet are out of the picture. */
  ankles: number | null;
}

export function stanceOf(joints: Joints): Stance | null {
  const body = trunk(joints);
  if (!body) return null;
  const { leftAnkle, rightAnkle } = joints;
  return {
    torso: body.length,
    shoulders: body.shoulders.y,
    hips: body.hips.y,
    ankles: leftAnkle && rightAnkle ? middle(leftAnkle, rightAnkle).y : null,
  };
}

const REFRACTORY = 0.4;
const MAX_AIRBORNE = 1;

/** Moves `from` towards `to`, covering most of the gap in `seconds`. */
const ease = (from: number, to: number, dt: number, seconds: number) =>
  from + (to - from) * (1 - Math.exp(-dt / seconds));

/**
 * Finds jumps and crouches by comparing the body to how it usually stands.
 * The stance follows the child slowly, so walking closer or further away is
 * not mistaken for a move.
 */
export class Gestures {
  jumping = false;
  crouching = false;
  /** Heights in torsos, shown in the check panel. */
  jumpHeight = 0;
  crouchDepth = 0;
  private time = 0;
  private jumpedAt = -Infinity;
  private landedAt = -Infinity;

  constructor(readonly stance: Stance, private tuning: Tuning) {}

  update(joints: Joints, dt: number) {
    this.time += dt;
    const now = stanceOf(joints);
    if (!now) return;
    const base = this.stance;

    const hipRise = (base.hips - now.hips) / base.torso;
    const ankleRise = this.ankleRise(joints);
    // Walking back lifts the feet in the picture, standing up lifts the hips.
    // Only a jump lifts both.
    this.jumpHeight = ankleRise === null ? 0 : Math.max(0, Math.min(hipRise, ankleRise));
    if (this.jumping) {
      const landed = this.jumpHeight < this.tuning.jump / 2;
      if (landed || this.time - this.jumpedAt > MAX_AIRBORNE) {
        this.jumping = false;
        this.landedAt = this.time;
      }
    } else if (this.jumpHeight >= this.tuning.jump && this.time - this.landedAt >= REFRACTORY) {
      this.jumping = true;
      this.jumpedAt = this.time;
    }

    this.crouchDepth = Math.max(0, (now.shoulders - base.shoulders) / base.torso);
    this.crouching = this.crouchDepth >= this.tuning.crouch * (this.crouching ? 0.75 : 1);

    // Mid-jump positions say nothing about standing. A slow rise is walking,
    // so it is followed. A jump is over the threshold before it can be.
    if (!this.jumping) this.follow(now, dt);
  }

  /** One foot stays down when standing on one leg, so the lower foot decides. */
  private ankleRise({ leftAnkle, rightAnkle }: Joints): number | null {
    if (this.stance.ankles === null || !leftAnkle || !rightAnkle) return null;
    return (this.stance.ankles - Math.max(leftAnkle.y, rightAnkle.y)) / this.stance.torso;
  }

  private follow(now: Stance, dt: number) {
    const base = this.stance;
    // Remember the standing hips while crouched, or getting up looks like a rise.
    base.hips = ease(base.hips, now.hips, dt, this.crouchDepth > 0.12 ? 8 : 0.5);
    if (now.ankles !== null) {
      base.ankles = base.ankles === null ? now.ankles : ease(base.ankles, now.ankles, dt, 0.5);
    }
    // Crouching and bending shrink the body, so shrinking is trusted slowly.
    base.shoulders = ease(base.shoulders, now.shoulders, dt, now.shoulders < base.shoulders ? 0.4 : 8);
    base.torso = ease(base.torso, now.torso, dt, now.torso > base.torso ? 1.5 : 8);
  }
}

/** The palm: a bit past the wrist, along the forearm. */
export function palm(elbow: Point | undefined, wrist: Point | undefined): Point | null {
  if (!wrist) return null;
  if (!elbow) return wrist;
  return { x: wrist.x + (wrist.x - elbow.x) * 0.25, y: wrist.y + (wrist.y - elbow.y) * 0.25 };
}

export const isRaised = (hand: Point | null, shoulderY: number) => !!hand && hand.y < shoulderY;

/**
 * Maps the reach of one arm to the whole stage, relative to the chest, so the
 * child can point at every corner without walking. Null when both hands rest.
 */
export function handToStage(hand: Point, chest: Point, torso: number, stage: { w: number; h: number }): Point | null {
  const dx = (hand.x - chest.x) / torso;
  const dy = (hand.y - chest.y) / torso;
  if (dy > 0.45) return null;
  return {
    x: clamp((dx / 2.2 + 0.5) * stage.w, 0, stage.w),
    y: clamp(((dy + 1.1) / 1.4) * stage.h, 0, stage.h),
  };
}
