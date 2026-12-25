import { DEFAULT_TUNING, TUNING_RANGES, type Tuning } from './tuning';
import { clamp } from './stage';

// Only scores, progress and settings are ever saved. Storage can be blocked or hold
// old data, so reads fall back to defaults and writes may silently fail.

export function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Playing matters more than remembering.
  }
}

export function loadBest(gameId: string): number {
  const score = Number(read(`best.${gameId}`));
  return Number.isFinite(score) ? Math.max(0, score) : 0;
}

export const saveBest = (gameId: string, score: number) => write(`best.${gameId}`, String(score));

export function loadTuning(): Tuning {
  const tuning = { ...DEFAULT_TUNING };
  for (const key of Object.keys(tuning) as (keyof Tuning)[]) {
    const saved = read(`tuning.${key}`);
    const { min, max } = TUNING_RANGES[key];
    if (saved !== null && Number.isFinite(Number(saved))) tuning[key] = clamp(Number(saved), min, max);
  }
  return tuning;
}

export const saveTuning = (key: keyof Tuning, value: number) => write(`tuning.${key}`, String(value));
