import { rtl } from '../i18n';
import type { Point, Rect } from '../stage';

type G = CanvasRenderingContext2D;

export interface TextStyle {
  color?: string;
  align?: CanvasTextAlign;
  weight?: number;
}

export function text(g: G, value: string, x: number, y: number, size: number, style: TextStyle = {}) {
  g.font = `${style.weight ?? 800} ${size}px system-ui, "Segoe UI", Arial, sans-serif`;
  g.textAlign = style.align ?? 'center';
  g.textBaseline = 'middle';
  g.direction = rtl ? 'rtl' : 'ltr';
  g.fillStyle = style.color ?? '#fff';
  g.fillText(value, x, y);
}

export function circle(g: G, p: Point, radius: number, fill: string | CanvasGradient) {
  g.beginPath();
  g.arc(p.x, p.y, Math.max(0, radius), 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}

export function box(g: G, r: Rect, radius: number, fill: string | CanvasGradient) {
  g.beginPath();
  g.roundRect(r.x, r.y, r.w, r.h, radius);
  g.fillStyle = fill;
  g.fill();
}

/** A bar that fills in reading direction. */
export function bar(g: G, r: Rect, progress: number, color: string) {
  box(g, r, r.h / 2, 'rgb(0 0 0 / .4)');
  const w = Math.max(r.h, r.w * progress);
  box(g, { ...r, x: rtl ? r.x + r.w - w : r.x, w }, r.h / 2, color);
}

/** The same, with a flag where it ends. */
export function road(g: G, r: Rect, progress: number) {
  bar(g, r, progress, '#7ee04a');
  text(g, '🏁', rtl ? r.x - 40 : r.x + r.w + 40, r.y + r.h / 2, r.h * 1.8);
}

/** A ring that fills clockwise from the top. */
export function ring(g: G, p: Point, radius: number, progress: number, color: string, width = 14) {
  g.lineWidth = width;
  g.lineCap = 'round';
  g.strokeStyle = 'rgb(255 255 255 / .25)';
  g.beginPath();
  g.arc(p.x, p.y, radius, 0, Math.PI * 2);
  g.stroke();
  if (progress <= 0) return;
  g.strokeStyle = color;
  g.beginPath();
  g.arc(p.x, p.y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, progress));
  g.stroke();
}

/** Short-lived bits: pops, smoke, confetti. */
export class Particles {
  private items: (Point & { vx: number; vy: number; life: number; size: number; color: string })[] = [];

  burst(at: Point, colors: string[], count = 14, speed = 420) {
    // Looks only, so it doesn't use the game's random numbers.
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.items.push({
        x: at.x, y: at.y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v,
        life: 1, size: 7 + Math.random() * 10, color: colors[i % colors.length]!,
      });
    }
  }

  update(dt: number) {
    for (const p of this.items) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
      p.life -= dt * 1.2;
    }
    this.items = this.items.filter((p) => p.life > 0);
  }

  clear() {
    this.items = [];
  }

  draw(g: G) {
    for (const p of this.items) {
      g.globalAlpha = Math.min(1, p.life * 2);
      circle(g, p, p.size, p.color);
    }
    g.globalAlpha = 1;
  }
}
