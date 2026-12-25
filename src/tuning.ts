/** Thresholds the parent can adjust in the check panel. Lengths are in torsos. */
export interface Tuning {
  jump: number;
  crouch: number;
  /** Seconds a hand must stay on a button. */
  dwell: number;
  /** Allowed joint angle error, in degrees. */
  angle: number;
}

export const DEFAULT_TUNING: Readonly<Tuning> = { jump: 0.2, crouch: 0.4, dwell: 1.5, angle: 25 };

export const TUNING_RANGES: Record<keyof Tuning, { min: number; max: number; step: number }> = {
  jump: { min: 0.1, max: 0.4, step: 0.02 },
  crouch: { min: 0.2, max: 0.8, step: 0.05 },
  dwell: { min: 0.8, max: 3, step: 0.1 },
  angle: { min: 15, max: 45, step: 1 },
};
