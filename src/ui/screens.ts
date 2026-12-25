import type { Calibration } from '../calibration';
import type { Game } from '../games/game';
import { LevelGame, coin } from '../games/level';
import { rtl, t } from '../i18n';
import { HEROES } from '../heroes';
import { PLAYER_COLORS } from '../players';
import { DEMO_SECONDS, END_BUTTONS, ROUND_SECONDS, type Session } from '../session';
import { STAGE, homeOf, type Point, type Rect } from '../stage';
import { Particles, bar, box, circle, ring, road, text } from './paint';

type G = CanvasRenderingContext2D;

const ARROWS = { enter: '🧍', back: '⬇', forward: '⬆', left: '⬅', right: '➡' };
const CONFETTI = ['#ffd44d', '#ff8fc7', '#5ad1ff', '#9be86b'];

/** Draws text, numbers and buttons over the 3D world. Keeps only decoration of its own. */
export class Screens {
  private confetti = new Particles();
  private nextBurst = 0;

  constructor(private session: Session) {}

  draw(g: G, dt: number, dark: boolean) {
    const s = this.session;
    if (s.screen === 'calibrate') this.calibrate(g);
    else if (s.screen === 'lobby') this.lobby(g);
    else if (s.screen === 'intro') this.intro(g, s.game!);
    else if (s.screen === 'play') this.play(g, s.game!);
    else this.end(g, s.game!, dt);
    if (s.screen === 'lobby' || s.screen === 'end') this.cursor(g);
    if (s.paused) this.paused(g);
    if (dark && (s.screen === 'calibrate' || s.players.some((p) => !p.visible))) {
      box(g, { x: 640, y: 40, w: 320, h: 170 }, 36, 'rgb(0 0 0 / .75)');
      text(g, '💡', 800, 125, 120);
    }
  }

  private calibrate(g: G) {
    this.session.calibrations.forEach((c, who, all) => this.place(g, c, homeOf(who, all.length)));
  }

  /** What one player should do now. */
  private place(g: G, { step, hint, progress }: Calibration, x: number) {
    if (step === 'done') text(g, '👍', x, 190, 170);
    else if (step === 'hands') {
      const lift = Math.abs(Math.sin(performance.now() / 300)) * 40;
      text(g, '🙌', x, 190 - lift, 200);
    } else if (hint) {
      const swing = Math.sin(performance.now() / 250) * 20;
      const sideways = hint === 'left' || hint === 'right';
      circle(g, { x, y: 430 }, 150, 'rgb(0 0 0 / .55)');
      text(g, ARROWS[hint], x + (sideways ? swing : 0), 430 + (sideways ? 0 : swing), 190, { color: '#ffd44d' });
    } else {
      ring(g, { x, y: 430 }, 130, progress, '#9be86b', 26);
    }
  }

  private lobby(g: G) {
    const s = this.session;
    const two = s.players.length > 1;
    for (const r of s.cards) {
      const x = r.x + r.w / 2;
      const { id, game } = r;
      if (id === 'hero') this.heroCard(g, r, x);
      else if (id === 'players') text(g, t.playersCard(two ? 1 : 2), x, r.y + 300, 42);
      else if (!game) {
        const right = (id === 'next') !== rtl;
        text(g, right ? '▶' : '◀', x, r.y + r.h / 2, 76);
      }
      if (!game) continue;
      const locked = s.locked(game);
      if (locked) text(g, '🔒', x, r.y + 135, 150);
      text(g, t.titles[game.id], x, r.y + (two ? 300 : 272), 38);
      if (two && !locked) continue;
      if (locked) text(g, t.feetHidden, x, r.y + 337, 36, { color: '#ffe15a' });
      else if (game instanceof LevelGame) {
        box(g, { x: x - 85, y: r.y + 306, w: 170, h: 62 }, 31, 'rgb(0 0 0 / .35)');
        text(g, t.level(s.level(game)), x, r.y + 339, 40, { color: '#ffe15a' });
      } else stars(g, x, r.y + 337, 52, s.stars(game));
    }
  }

  private heroCard(g: G, r: Rect, x: number) {
    const s = this.session;
    text(g, t.myHero, x, r.y + 272, 42);
    const next = HEROES.find((h) => h.price > s.coins);
    coin(g, { x: x + 122, y: r.y + 337 }, 20);
    text(g, next ? t.coinsOf(s.coins, next.price) : String(s.coins), x - 18, r.y + 339, 31, { color: '#ffe15a' });
  }

  private cursor(g: G) {
    const s = this.session;
    const player = s.players[s.pointer];
    const at: Point | null | undefined = player?.visible ? player.cursor : null;
    if (!at) return;
    circle(g, at, 62, s.players.length > 1 ? PLAYER_COLORS[s.pointer]! : 'rgb(0 0 0 / .4)');
    ring(g, at, 62, s.hoverProgress, '#ffe15a', 16);
    text(g, '✋', at.x, at.y + 4, 76);
  }

  private intro(g: G, game: Game) {
    const s = this.session;
    game.demo(g, Math.min(s.elapsed, DEMO_SECONDS - 0.01));
    if (s.countdown !== null && !s.paused) bigNumber(g, s.countdown);
  }

  private play(g: G, game: Game) {
    const s = this.session;
    game.draw(g, s.players);
    if (game instanceof LevelGame) return;
    bar(g, { x: 40, y: 30, w: 1520, h: 26 }, s.left / ROUND_SECONDS, s.left < 10 ? '#ff7a5c' : '#ffd44d');
    s.players.forEach((_, who, { length }) => {
      const x = length > 1 && who === 0 ? 40 : 1330;
      box(g, { x, y: 76, w: 230, h: 96 }, 48, length > 1 ? PLAYER_COLORS[who]! : 'rgb(0 0 0 / .5)');
      text(g, '⭐', x + 170, 126, 58);
      text(g, String(game.getScore(who)), x + 70, 126, 64);
    });
  }

  private end(g: G, game: Game, dt: number) {
    const s = this.session;
    if (s.elapsed < 0.1) {
      this.confetti.clear();
      this.nextBurst = 0;
    }
    const happy = !(game instanceof LevelGame) || s.won;
    if (happy && s.elapsed >= this.nextBurst && s.elapsed < 4) {
      this.confetti.burst({ x: 200 + Math.random() * 1200, y: 120 + Math.random() * 250 }, CONFETTI, 30, 600);
      this.nextBurst = s.elapsed + 0.35;
    }
    this.confetti.update(dt);
    this.confetti.draw(g);
    if (s.players.length > 1) this.duel(g, game);
    else if (game instanceof LevelGame) this.levelEnd(g, game);
    else text(g, String(game.getScore()), 640, 230, 260);
    if (s.water) {
      box(g, { x: 500, y: 400, w: 600, h: 130 }, 44, 'rgb(255 255 255 / .92)');
      text(g, '💧', 1010, 467, 84);
      text(g, t.water, 740, 467, 62, { color: '#17467a' });
    }
    const first = s.won ? ['🚀', t.nextLevel] : ['🔁', t.again];
    [first, ['🏠', t.games]].forEach(([icon, label], i) => {
      const r = grow(END_BUTTONS[i]!, s.hover === i ? 16 : 0);
      box(g, r, 48, i === 0 ? '#2fae5d' : '#4760c9');
      text(g, icon!, r.x + r.w / 2, r.y + 95, 120);
      text(g, label!, r.x + r.w / 2, r.y + 200, 46);
    });
  }

  private duel(g: G, game: Game) {
    const { winner, players } = this.session;
    text(g, winner === null ? t.tie : t.winners[winner]!, 800, 110, 110, { color: winner === null ? '#ffe15a' : PLAYER_COLORS[winner] });
    players.forEach((_, who) => {
      const r = { x: who ? 850 : 450, y: 190, w: 300, h: 190 };
      box(g, r, 48, PLAYER_COLORS[who]!);
      text(g, String(game.getScore(who)), r.x + r.w / 2, r.y + r.h / 2 + 6, 150);
    });
  }

  private levelEnd(g: G, game: LevelGame) {
    const s = this.session;
    text(g, s.won ? t.levelDone(game.level) : t.almost, 900, 110, 100, { color: '#ffe15a' });
    if (s.won) stars(g, 900, 275, 150, game.run.hearts);
    else road(g, { x: 560, y: 235, w: 680, h: 40 }, game.run.progress);
    coin(g, { x: 1430, y: 230 }, 44);
    text(g, `\u200e+${game.getScore()}`, 1430, 345, 90);
    if (s.newHero) text(g, t.newHero, 260, 110, 64, { color: '#9be86b' });
  }

  private paused(g: G) {
    const s = this.session;
    g.fillStyle = 'rgb(10 12 24 / .72)';
    g.fillRect(0, 0, STAGE.w, STAGE.h);
    if (s.countdown !== null && s.resuming !== null) bigNumber(g, s.countdown);
    else if (s.paused === 'close') text(g, '⬇', 800, 430 + Math.sin(performance.now() / 250) * 25, 360, { color: '#ffd44d' });
    else if (s.paused === 'lost') {
      s.players.forEach((p, who, { length }) => {
        if (p.visible) return;
        if (length > 1) circle(g, { x: homeOf(who, length), y: 450 }, 210, PLAYER_COLORS[who]!);
        text(g, '👋', homeOf(who, length), 450, length > 1 ? 230 : 300);
      });
    } else text(g, '⏸', 800, 450, 300);
  }
}

/** In reading direction, with the missing ones faded. */
function stars(g: G, x: number, y: number, size: number, count: number) {
  for (let n = 0; n < 3; n++) {
    g.globalAlpha = n < count ? 1 : 0.25;
    text(g, '⭐', x + (rtl ? 1 - n : n - 1) * size * 1.35, y, size);
  }
  g.globalAlpha = 1;
}

const grow = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, w: r.w + by * 2, h: r.h + by * 2 });

function bigNumber(g: G, n: number) {
  circle(g, { x: 800, y: 450 }, 190, 'rgb(0 0 0 / .6)');
  text(g, String(n), 800, 462, 270, { color: '#ffe15a' });
}
