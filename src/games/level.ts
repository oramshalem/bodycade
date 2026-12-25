import { trunk } from '../figure';
import { t } from '../i18n';
import { STAGE, clamp, middle, type Point } from '../stage';
import type { PlayerState } from '../tracking';
import { Particles, box, circle, ring, road, text } from '../ui/paint';
import { BaseGame, type GameContext } from './game';
import { HEARTS, difficulty, type Difficulty, type Play, type Power, type Run } from './run';

type G = CanvasRenderingContext2D;

const SPARKS = ['#ffe15a', '#fff3b0', '#ffc531'];
const DEBRIS = ['#ff7a5c', '#ffffff', '#ffd44d'];
const POWER_ICONS: Record<Power, string> = { magnet: '🧲', shield: '🛡️', double: '✌️', rocket: '🚀' };
const FRAME = 1 / 60;

/** A game made of levels, with hearts and coins. Wraps a `Run` for a real child. */
export abstract class LevelGame<Moves = unknown, R extends Run<Moves> = Run<Moves>> extends BaseGame {
  // Shown as a level in the lobby, not as stars.
  stars: [number, number, number] = [0, 0, 0];
  level = 1;
  run!: R;
  /** Plays itself before the round. */
  trial!: R;
  /** Where the child stands when in the middle. */
  private home: number | null = null;
  private losses = { level: 1, count: 0 };
  private bits = new Particles();
  private cheer: { text: string; at: number } | null = null;

  protected abstract create(d: Difficulty, random: () => number, play: Play): R;
  protected abstract moves(player: PlayerState, offset: number, dt: number): Moves;
  /** Where the hero is drawn on the stage. */
  protected abstract spot(): Point;

  /** Builds the level before its demo. */
  prepare(level: number, random: () => number) {
    if (level !== this.losses.level) this.losses = { level, count: 0 };
    this.level = level;
    const d = difficulty(level, this.losses.count);
    this.run = this.create(d, random, (sound, pitch) => this.ctx.play(sound, pitch));
    this.trial = this.create({ ...d, gap: Math.min(d.gap, 1.6) }, random, () => {});
  }

  override start(ctx: GameContext) {
    super.start(ctx);
    // Also works when started without a demo.
    if (!this.run || this.run.time > 0) this.prepare(this.level, ctx.random);
  }

  protected reset() {
    this.home = null;
    this.cheer = null;
    this.bits.clear();
  }

  /** The child may come back from a pause to another place. */
  override resume() {
    this.home = null;
  }

  override getScore() {
    return this.run.coins;
  }

  get over() {
    return this.run.outcome !== null;
  }

  protected step([player]: PlayerState[], dt: number) {
    const { run } = this;
    const { coins, hurtAt } = run;
    run.step(this.moves(player!, this.offset(player!), dt), dt);
    if (run.coins > coins) {
      this.bits.burst(this.spot(), SPARKS, 5, 260);
      const word = t.cheers[run.streak];
      if (word) this.cheer = { text: word, at: this.time };
    }
    if (run.hurtAt !== hurtAt) this.bits.burst(this.spot(), DEBRIS, 26, 700);
    this.bits.update(dt);
    if (run.outcome === 'lost') this.losses.count++;
  }

  /** How far the child is from the middle, in torsos. Leaning counts too. */
  private offset({ joints, torso }: PlayerState) {
    const { leftShoulder, rightShoulder } = joints;
    if (!trunk(joints)) return 0;
    const { x } = middle(leftShoulder!, rightShoulder!);
    // Never far from the middle of the picture, or stepping aside would leave it.
    this.home ??= clamp(x, STAGE.w / 2 - 0.8 * torso, STAGE.w / 2 + 0.8 * torso);
    const offset = (x - this.home) / torso;
    // Children drift. Small offsets become the new middle, real steps don't.
    if (Math.abs(offset) < 0.3) this.home += (x - this.home) * 0.004;
    return offset;
  }

  // Drawing

  draw(g: G) {
    const { run } = this;
    this.bits.draw(g);
    const since = this.time - run.hurtAt;
    if (since < 0.35) {
      g.fillStyle = `rgb(255 60 40 / ${0.35 * (1 - since / 0.35)})`;
      g.fillRect(0, 0, STAGE.w, STAGE.h);
    }
    if (run.has('rocket')) speedLines(g, this.time);
    this.hud(g);
    if (this.time < 1.6) banner(g, t.level(this.level), this.time);
    else if (this.cheer) banner(g, this.cheer.text, this.time - this.cheer.at);
  }

  private hud(g: G) {
    const { run } = this;
    road(g, { x: 440, y: 34, w: 1080, h: 30 }, run.progress);
    box(g, { x: 1290, y: 84, w: 230, h: 84 }, 42, 'rgb(0 0 0 / .5)');
    coin(g, { x: 1472, y: 126 }, 27);
    text(g, String(run.coins), 1375, 129, 58);
    for (let i = 0; i < HEARTS; i++) {
      g.globalAlpha = i < run.hearts ? 1 : 0.25;
      text(g, '❤️', 80 + i * 86, 70, 66);
    }
    g.globalAlpha = 1;
    const active = (['magnet', 'double', 'rocket', 'shield'] as const).filter((p) => run.has(p));
    active.forEach((power, i) => {
      const at = { x: 90 + i * 130, y: 190 };
      circle(g, at, 50, 'rgb(0 0 0 / .5)');
      ring(g, at, 50, power === 'shield' ? 1 : run.left(power), '#7ee04a', 10);
      text(g, POWER_ICONS[power], at.x, at.y + 3, 52);
    });
  }

  /** `t` stops at the end of the demo, so the trial does too. */
  override demo(_g: G, t: number) {
    while (this.trial.time < t && !this.trial.outcome) this.trial.step(this.trial.autopilot(0.2), FRAME);
  }
}

/** Drawn, because older systems have no coin emoji. */
export function coin(g: G, at: Point, radius: number) {
  circle(g, at, radius, '#d99a10');
  circle(g, at, radius * 0.84, '#ffd23f');
  circle(g, at, radius * 0.5, '#f0b020');
}

/** Pops in, stays, and fades. */
function banner(g: G, value: string, age: number) {
  if (age > 1.6) return;
  g.globalAlpha = Math.min(1, (1.6 - age) * 3);
  const size = 170 * Math.min(1, 0.4 + age * 5) + Math.sin(age * 14) * 5;
  text(g, value, 806, 296, size, { color: 'rgb(0 0 0 / .45)' });
  text(g, value, 800, 288, size, { color: '#ffe15a' });
  g.globalAlpha = 1;
}

function speedLines(g: G, time: number) {
  g.strokeStyle = 'rgb(255 255 255 / .35)';
  g.lineWidth = 5;
  g.beginPath();
  for (let i = 0; i < 26; i++) {
    const angle = i * 2.4;
    const near = 420 + ((time * 1500 + i * 173) % 600);
    g.moveTo(800 + Math.cos(angle) * near, 420 + Math.sin(angle) * near * 0.7);
    g.lineTo(800 + Math.cos(angle) * (near + 130), 420 + Math.sin(angle) * (near + 130) * 0.7);
  }
  g.stroke();
}
