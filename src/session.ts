import type { AudioOut } from './audio';
import type { Calibration, Hint } from './calibration';
import { createGames } from './games';
import { Pace, type Game } from './games/game';
import { LevelGame } from './games/level';
import { rtl, type LineId } from './i18n';
import { HEROES, unlocked, type Hero } from './heroes';
import { lobbyCards, pagesOf, type Card } from './lobby';
import { Players } from './players';
import type { Pose } from './pose/protocol';
import { contains, type Point, type Rect } from './stage';
import type { PlayerState } from './tracking';
import type { Tuning } from './tuning';

export type Screen = 'calibrate' | 'lobby' | 'intro' | 'play' | 'end';
export type PauseReason = 'parent' | 'lost' | 'close';

export interface SessionDeps {
  audio: AudioOut;
  /** Numbers kept between visits: best scores, levels, coins and the chosen hero. */
  scores: { load(name: string): number; save(name: string, value: number): void };
  tuning: Tuning;
  random(): number;
}

export const ROUND_SECONDS = 60;
export const DEMO_SECONDS = 4;
const COUNT = 3;
const ROUNDS_BEFORE_WATER = 3;
/** A new screen ignores hands briefly, so a raised hand doesn't pick at once. */
const SETTLE = 0.8;
const REPEAT_LINE = 6;
/** One of two who waits this long for the other goes on alone. */
const WAIT_FOR_OTHER = 12;

const HINT_LINES: Record<Hint, LineId> = {
  enter: 'enter', back: 'back', forward: 'forward', left: 'side', right: 'side',
};

export const END_BUTTONS: Rect[] = [0, 1].map((i) => ({
  x: (i === 0) === rtl ? 850 : 230,
  y: 580,
  w: 520,
  h: 250,
}));

/** The whole game without camera or screen: detections and time go in, state comes out. */
export class Session {
  screen: Screen = 'calibrate';
  paused: PauseReason | null = null;
  /** Seconds left before a paused game goes on, or null. */
  resuming: number | null = null;
  readonly games = createGames();
  game: Game | null = null;
  /** From left to right: one, or two who play together. */
  players: PlayerState[] = [];
  /** The one whose hand chooses. */
  pointer = 0;
  /** What the lobby shows now. */
  cards: Card[] = [];
  page = 0;
  /** How many the input can follow. */
  most = 2;
  feet = true;
  /** Seconds left in the round. */
  left = ROUND_SECONDS;
  /** Seconds since the screen opened. */
  elapsed = 0;
  /** Button under the hand, and how full its ring is. */
  hover: number | null = null;
  hoverProgress = 0;
  record = false;
  /** The hero that the last round unlocked. */
  newHero: Hero | null = null;
  water = false;
  private crew: Players;
  private paces = new Map<string, Pace>();
  private rounds = 0;
  private lastLine: LineId | null = null;
  private lastLineAt = -Infinity;
  private clock = 0;
  private count = 0;
  private now = 0;
  /** Seconds that one of two has been waiting for the other. */
  private alone = 0;

  constructor(private deps: SessionDeps) {
    this.crew = new Players(1, deps.tuning);
    this.look();
  }

  private look() {
    this.players = this.crew.trackers.map((tracker) => tracker.state(this.now));
  }

  /** The first player, who is the only one in most games. */
  get player() {
    return this.players[0]!;
  }

  get calibrations(): Calibration[] {
    return this.crew.calibrations;
  }

  get calibration() {
    return this.calibrations[0]!;
  }

  /** `now` is in seconds, on the same clock as `update`. */
  detect(poses: Pose[], aspect: number, now: number) {
    this.crew.detect(poses, aspect, now);
  }

  get gestures() {
    return this.crew.trackers[0]!.gestures;
  }

  /** The level to play next, from 1. */
  level(game: Game) {
    return Math.max(1, this.deps.scores.load(`${game.id}.level`));
  }

  /** Coins from all rounds together. They are never spent. */
  get coins() {
    return this.deps.scores.load('coins');
  }

  get hero(): Hero {
    const heroes = unlocked(this.coins);
    return heroes[this.deps.scores.load('hero')] ?? heroes[0]!;
  }

  private changeHero() {
    const heroes = unlocked(this.coins);
    this.deps.scores.save('hero', (heroes.indexOf(this.hero) + 1) % heroes.length);
    this.deps.audio.play(heroes.length > 1 ? 'select' : 'oops');
    this.hoverProgress = 0;
  }

  best(game: Game) {
    return this.deps.scores.load(game.id);
  }

  stars(game: Game) {
    const best = this.best(game);
    return game.stars.filter((needed) => best >= needed).length;
  }

  locked(game: Game) {
    return game.needsFeet && !this.feet;
  }

  update(now: number, dt: number) {
    this.clock += dt;
    this.now = now;
    this.look();
    if (this.leftAlone(dt)) return this.setPlayers(1);
    if (this.screen === 'calibrate') return this.calibrate(dt);
    if (this.game && (this.screen === 'intro' || this.screen === 'play')) {
      this.checkPause(dt);
      if (this.paused) return;
    }
    this.elapsed += dt;
    if (this.screen === 'lobby') this.dwell(this.cards, dt, (i) => this.pick(i));
    else if (this.screen === 'end') this.dwell(END_BUTTONS, dt, (i) => this.choose(i));
    else if (this.screen === 'intro') this.intro();
    else this.play(dt);
  }

  // Screens

  recalibrate(count = this.players.length) {
    this.leaveGame();
    this.crew = new Players(count, this.deps.tuning);
    this.look();
    this.alone = 0;
    this.lastLine = null;
    this.go('calibrate');
  }

  /** Starts over with one or two players, because everyone needs a place to stand. */
  setPlayers(count: number) {
    if (count > this.most) return this.deps.audio.play('oops');
    this.page = 0;
    this.recalibrate(count);
    this.deps.audio.play('select');
    this.deps.audio.say(count === 1 ? 'one' : 'two');
    // Leaves time to hear it.
    this.lastLineAt = this.clock + 1.5;
  }

  private leftAlone(dt: number) {
    const waiting = this.screen === 'calibrate' || this.paused === 'lost';
    const here = this.players.filter((p) => p.visible).length;
    this.alone = waiting && here === 1 && this.players.length === 2 ? this.alone + dt : 0;
    return this.alone > WAIT_FOR_OTHER;
  }

  private calibrate(dt: number) {
    const { calibrations, trackers } = this.crew;
    calibrations.forEach((calibration, who) => {
      const before = calibration.step;
      calibration.update(this.players[who]!, dt);
      if (calibration.step !== 'hands' || before === 'hands') return;
      trackers[who]!.calibrate(calibration.stance!);
      this.deps.audio.play('good');
    });
    if (calibrations.every((c) => c.step === 'done')) return this.finishCalibration();
    const lost = calibrations.find((c) => c.hint);
    if (lost) this.remind(HINT_LINES[lost.hint!]);
    else this.remind(calibrations.every((c) => c.stance) ? 'hands' : 'still');
  }

  private finishCalibration() {
    this.feet = this.calibrations.every((c) => c.stance!.ankles !== null);
    this.deps.audio.play('select');
    this.lobby();
  }

  lobby() {
    if (!this.crew.ready) return;
    this.leaveGame();
    this.deal();
    this.go('lobby');
    this.deps.audio.music('lobby');
    this.deps.audio.say('lobby');
  }

  /** The games for this many players. */
  private get choices() {
    return this.players.length === 1 ? this.games : this.games.filter((game) => game.duo);
  }

  private deal() {
    this.cards = lobbyCards(this.choices, this.page, this.most > 1);
  }

  /** Goes to another page of the lobby. */
  turn(by: number) {
    const page = this.page + by;
    if (this.screen !== 'lobby' || page < 0 || page >= pagesOf(this.choices)) return;
    this.page = page;
    this.deal();
    this.go('lobby');
    this.deps.audio.play('select');
  }

  private pick(card: number) {
    const { id, game } = this.cards[card]!;
    if (id === 'hero') this.changeHero();
    else if (id === 'players') this.setPlayers(3 - this.players.length);
    else if (game) this.open(this.games.indexOf(game));
    else this.turn(id === 'next' ? 1 : -1);
  }

  open(index: number) {
    const game = this.games[index];
    if (!game || !this.crew.ready) return;
    if (this.locked(game) || !this.choices.includes(game)) return this.deps.audio.play('oops');
    this.leaveGame();
    this.game = game;
    if (game instanceof LevelGame) game.prepare(this.level(game), this.deps.random);
    this.count = 0;
    this.go('intro');
    this.deps.audio.play('select');
    this.deps.audio.say(game.id);
  }

  /** The 3, 2, 1 on screen, or null during the demo. */
  get countdown(): number | null {
    if (this.resuming !== null) return Math.ceil(this.resuming);
    if (this.screen !== 'intro' || this.elapsed < DEMO_SECONDS) return null;
    return Math.max(1, Math.ceil(DEMO_SECONDS + COUNT - this.elapsed));
  }

  private intro() {
    this.tickCountdown();
    if (this.elapsed < DEMO_SECONDS + COUNT) return;
    const game = this.game!;
    const players = this.players.length;
    const key = `${game.id} ${players}`;
    let pace = this.paces.get(key);
    if (!pace) this.paces.set(key, (pace = new Pace()));
    const { audio, random, tuning } = this.deps;
    game.start({
      random,
      tuning,
      pace,
      feet: this.feet,
      players,
      play: (sound, pitch) => audio.play(sound, pitch),
      say: (line) => audio.say(line),
    });
    this.left = ROUND_SECONDS;
    this.go('play');
    audio.play('go');
    if (game instanceof LevelGame) audio.music('run', 1 + Math.min(10, game.level) * 0.03);
  }

  private play(dt: number) {
    const game = this.game!;
    game.update(this.players, dt);
    if (game instanceof LevelGame) {
      if (game.over) this.finishLevel(game);
      return;
    }
    this.left = Math.max(0, this.left - dt);
    if (this.left === 0) this.finish();
  }

  private finish() {
    const game = this.game!;
    const score = game.getScore();
    game.stop();
    this.record = false;
    // Best scores are for one.
    if (this.players.length > 1) return this.end(this.winner === null ? 'tie' : this.winner ? 'winRight' : 'winLeft', 'win');
    this.record = score > this.best(game);
    if (this.record) this.deps.scores.save(game.id, score);
    this.end(this.record ? 'record' : 'end', 'win');
  }

  private finishLevel(game: LevelGame) {
    const { scores } = this.deps;
    const won = game.run.outcome === 'won';
    const before = unlocked(this.coins).length;
    scores.save('coins', this.coins + game.getScore());
    const heroes = unlocked(this.coins);
    this.newHero = heroes.length > before ? heroes.at(-1)! : null;
    // Wears it at once. That is the prize.
    if (this.newHero) scores.save('hero', HEROES.indexOf(this.newHero));
    this.record = game.getScore() > this.best(game);
    if (this.record) scores.save(game.id, game.getScore());
    if (won) scores.save(`${game.id}.level`, game.level + 1);
    game.stop();
    this.deps.audio.music(null);
    this.end(this.newHero ? 'newHero' : won ? 'levelUp' : 'almost', won ? 'win' : 'down');
  }

  private end(line: LineId, sound: 'win' | 'down') {
    this.water = ++this.rounds >= ROUNDS_BEFORE_WATER;
    if (this.water) this.rounds = 0;
    this.go('end');
    this.deps.audio.play(sound);
    this.deps.audio.say(this.water && this.players.length === 1 ? 'water' : line);
  }

  /** Who of two is ahead, or null when nobody is. */
  get winner(): number | null {
    const [a, b] = this.players.map((_, who) => this.game!.getScore(who));
    return b === undefined || a === b ? null : a! > b ? 0 : 1;
  }

  /** Whether the last round opened the next level. */
  get won() {
    return this.game instanceof LevelGame && this.game.run?.outcome === 'won';
  }

  private choose(button: number) {
    if (button === 0) this.open(this.games.indexOf(this.game!));
    else this.lobby();
  }

  private leaveGame() {
    if (this.screen === 'play') this.game?.stop();
    this.game = null;
    this.paused = this.resuming = null;
    this.deps.audio.music(null);
  }

  private go(screen: Screen) {
    this.screen = screen;
    this.elapsed = 0;
    this.hover = null;
    this.hoverProgress = 0;
  }

  // Pause

  togglePause() {
    if (this.screen !== 'intro' && this.screen !== 'play') return;
    if (!this.paused) this.pause('parent');
    else if (this.paused === 'parent' && this.resuming === null) this.startResuming();
    else this.pause('parent');
  }

  pause(reason: PauseReason) {
    if (!this.game || (this.screen !== 'intro' && this.screen !== 'play')) return;
    if (!this.paused) this.deps.audio.say(reason === 'close' ? 'back' : 'paused');
    this.paused = reason;
    this.resuming = null;
  }

  private startResuming() {
    this.resuming = COUNT;
    this.count = 0;
  }

  private checkPause(dt: number) {
    const problem: PauseReason | null =
      this.players.some((p) => !p.visible) ? 'lost' : this.players.some((p) => p.tooClose) ? 'close' : null;
    // A pause by the parent only ends by the parent.
    if (problem && (this.paused !== 'parent' || this.resuming !== null)) {
      if (this.paused !== problem || this.resuming !== null) this.pause(problem);
      return;
    }
    if (!this.paused) return;
    if (this.resuming === null) {
      if (this.paused !== 'parent') this.startResuming();
      return;
    }
    this.tickCountdown();
    this.resuming -= dt;
    if (this.resuming <= 0) {
      this.paused = this.resuming = null;
      this.game!.resume();
      this.deps.audio.play('go');
    }
  }

  private tickCountdown() {
    const count = this.countdown;
    if (count === null || count === this.count) return;
    this.count = count;
    this.deps.audio.play('tick');
  }

  // Buttons

  private get buttons(): Rect[] {
    return this.screen === 'lobby' ? this.cards : this.screen === 'end' ? END_BUTTONS : [];
  }

  private dwell(buttons: Rect[], dt: number, select: (index: number) => void) {
    const pointing = (p?: PlayerState) => p?.visible && p.cursor;
    // Whoever raises a hand first keeps the choice until it is down.
    if (!pointing(this.players[this.pointer])) this.pointer = Math.max(0, this.players.findIndex(pointing));
    if (this.elapsed < SETTLE) return;
    const cursor = pointing(this.players[this.pointer]);
    const at = cursor ? buttons.findIndex((b) => contains(b, cursor)) : -1;
    const index = at < 0 ? null : at;
    if (index !== this.hover) {
      this.hover = index;
      this.hoverProgress = 0;
      if (index !== null) this.announce(index);
    }
    const game = this.screen === 'lobby' && index !== null ? this.cards[index]!.game : undefined;
    if (index === null || (game && this.locked(game))) return;
    this.hoverProgress += dt / this.deps.tuning.dwell;
    if (this.hoverProgress >= 1) select(index);
  }

  private announce(index: number) {
    this.deps.audio.play('hover');
    const card = this.cards[index]?.id;
    this.deps.audio.say(
      this.screen === 'lobby' ? (card === 'players' ? (this.players.length === 1 ? 'two' : 'one') : card!)
      : index === 1 ? 'home'
      : this.won ? 'nextLevel' : 'again',
    );
  }

  /** Mouse backup for the parent, in stage coordinates. */
  click(at: Point) {
    if (this.screen === 'calibrate') return this.skipHands();
    const index = this.buttons.findIndex((b) => contains(b, at));
    if (index < 0) return;
    if (this.screen === 'lobby') this.pick(index);
    else this.choose(index);
  }

  /** Lets the parent open the lobby once the stance is known. */
  skipHands() {
    if (this.crew.ready) this.finishCalibration();
  }

  private remind(line: LineId) {
    const wait = line === this.lastLine ? REPEAT_LINE : 1.5;
    if (this.clock - this.lastLineAt < wait) return;
    this.lastLine = line;
    this.lastLineAt = this.clock;
    this.deps.audio.say(line);
  }
}

