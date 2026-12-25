import type { Joint } from './pose/protocol';

/** Everything on screen is laid out in this fixed space and scaled to the TV. */
export const STAGE = { w: 1600, h: 900 };

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  w: number;
  h: number;
}

/** Where the whole camera image lands on the stage. */
export function videoRect(aspect: number): Rect {
  const h = Math.min(STAGE.h, STAGE.w / aspect);
  const w = h * aspect;
  return { x: (STAGE.w - w) / 2, y: (STAGE.h - h) / 2, w, h };
}

/** Mirrors a camera joint and places it on the stage. */
export function toStage(joint: Joint, aspect: number): Point {
  const r = videoRect(aspect);
  return { x: r.x + (1 - joint.x) * r.w, y: r.y + joint.y * r.h };
}

/** Where each player stands. Player 0 is on the left. */
export const homeOf = (who: number, players: number) =>
  players === 1 ? STAGE.w / 2 : who === 0 ? 500 : STAGE.w - 500;

/** From where to where the stage belongs to a player. */
export const zoneOf = (who: number, players: number): [from: number, to: number] =>
  [(STAGE.w / players) * who, (STAGE.w / players) * (who + 1)];

export const contains = (r: Rect, p: Point) =>
  p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / length, 0, 1) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
