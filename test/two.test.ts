import { describe, expect, test } from 'vitest';
import { figure } from '../src/figure';
import { createGames } from '../src/games';
import type { Copycat } from '../src/games/copycat';
import type { Game } from '../src/games/game';
import { lobbyCards, pagesOf } from '../src/lobby';
import { STAGE, homeOf } from '../src/stage';
import { Sim, player, type Bot } from './sim';

const DUO = createGames().filter((g) => g.duo).map((g) => g.id);
const seeds = [1, 2, 3, 4, 5, 6];

/** How far each player's tracked body is from the real one. */
const mixup = ({ session, child, friend }: Sim) =>
  [child, friend].map((body, who) => {
    const hip = session.players[who]!.joints.leftHip;
    return hip ? Math.abs(hip.x - body.joints.leftHip.x) : 0;
  });

/** Joins in for one second out of four. */
const lazy = (who: 0 | 1): Bot => {
  const bot = player(0.5, who);
  return (sim, dt) => (Math.floor(sim.time) % 4 ? (who ? sim.friend : sim.child).rest() : bot(sim, dt));
};

const both = (a: Bot, b: Bot): Bot => {
  return (sim: Sim, dt: number) => {
    a(sim, dt);
    b(sim, dt);
  };
};

describe('calibration of two', () => {
  test('each gets a place, and both have to raise their hands', () => {
    const sim = new Sim().calibrate();
    sim.friendHere = true;
    sim.child.x = sim.child.target.x = 500;
    sim.friend.x = sim.friend.target.x = 1500;
    sim.session.setPlayers(2);
    sim.run(1);
    expect(sim.session.calibrations.map((c) => c.hint)).toEqual([null, 'left']);
    sim.friend.target.x = 1100;
    sim.until(() => sim.session.calibrations.every((c) => c.stance), 10);
    sim.child.target.left = sim.child.target.right = [165, 175];
    sim.run(2);
    expect(sim.session.screen).toBe('calibrate');
    sim.friend.target.left = sim.friend.target.right = [165, 175];
    sim.run(2);
    expect(sim.session.screen).toBe('lobby');
  });

  test('whoever comes first gets the place on their side', () => {
    const sim = new Sim().calibrate();
    sim.child.x = sim.child.target.x = 1100;
    sim.session.setPlayers(2);
    sim.run(3);
    expect(sim.session.players.map((p) => p.visible)).toEqual([false, true]);
  });

  test('without a friend, the game goes back to one player', () => {
    const sim = new Sim().calibrate();
    sim.session.setPlayers(2);
    sim.run(11); // In the middle, where it could be either one.
    expect(sim.session.players).toHaveLength(2);
    sim.run(3);
    expect(sim.session.players).toHaveLength(1);
    sim.calibrate();
  });
});

describe('telling two players apart', () => {
  test('they stay themselves while playing', () => {
    for (const seed of seeds) {
      const sim = new Sim({ seed, noise: 0.02, dropout: 0.05 }).invite().pick('goalie');
      const play = both(player(0.9), player(0.9, 1));
      sim.until(() => sim.session.screen === 'play', 15);
      sim.run(40, (s, dt) => {
        play(s, dt);
        expect(Math.max(...mixup(s)), `seed ${seed}`).toBeLessThan(150);
      });
    }
  });

  test('a grown-up and a child can change places and back', () => {
    for (const seed of seeds) {
      const sim = new Sim({ seed }).invite();
      sim.friend.target.distance = 1.9;
      sim.run(2);
      for (const [a, b] of [[1100, 500], [500, 1100]] as const) {
        sim.child.target.x = a;
        sim.friend.target.x = b;
        sim.run(4);
        expect(Math.max(...mixup(sim)), `seed ${seed}`).toBeLessThan(60);
      }
    }
  });

  test('two of the same size can pass in front of each other', () => {
    for (const seed of seeds) {
      const sim = new Sim({ seed }).invite();
      sim.child.target.x = 1100;
      sim.friend.target.x = 500;
      sim.friend.target.distance = 2.45;
      // The one in front hides the other.
      sim.run(4, () => void (sim.present = Math.abs(sim.child.x - sim.friend.x) > 110));
      expect(Math.max(...mixup(sim)), `seed ${seed}`).toBeLessThan(60);
    }
  });

  test('one who leaves does not become the other', () => {
    const sim = new Sim().invite();
    sim.present = false;
    sim.run(5);
    expect(sim.session.players.map((p) => p.visible)).toEqual([false, true]);
    expect(mixup(sim)[1]).toBeLessThan(60);
    sim.present = true;
    sim.run(1);
    expect(sim.session.players.map((p) => p.visible)).toEqual([true, true]);
    expect(Math.max(...mixup(sim))).toBeLessThan(60);
  });

  test('a body found twice is still one player', () => {
    const sim = new Sim().invite();
    sim.present = false;
    sim.run(3, ({ friend }) => void (sim.others = [figure({ ...friend.options, x: friend.x + 15 })]));
    expect(sim.session.players.map((p) => p.visible)).toEqual([false, true]);
  });
});

describe('the lobby for two', () => {
  test('either one can choose, and only games for two are there', () => {
    const sim = new Sim().invite();
    const shown = () => sim.session.cards.flatMap((c) => c.game?.id ?? []);
    const first = shown();
    sim.session.turn(1);
    expect([...first, ...shown()]).toEqual(DUO);
    sim.session.turn(-1);
    sim.run(1);
    sim.session.open(0);
    expect(sim.session.screen).toBe('lobby');
    sim.until(() => sim.session.screen === 'intro', 6, () => sim.friend.point(sim.card('lava')));
    expect(sim.session.game?.id).toBe('lava');
  });

  test('a card changes to two players and back', () => {
    const sim = new Sim().calibrate();
    sim.until(() => sim.session.players.length === 2, 6, () => sim.child.point(sim.card('players')));
    expect(sim.lines).toContain('two');
    sim.child.rest();
    sim.friendHere = true;
    sim.child.target.x = homeOf(0, 2);
    sim.friend.x = sim.friend.target.x = homeOf(1, 2);
    sim.calibrate();
    sim.until(() => sim.session.players.length === 1, 6, () => sim.child.point(sim.card('players')));
    sim.friendHere = false;
    sim.child.rest();
    sim.child.target.x = 800;
    sim.calibrate();
    expect(sim.session.cards.some((c) => c.id === 'trains')).toBe(true);
  });
});

describe('a round for two', () => {
  test.each(DUO)('%s: the better player wins, on both sides', (id) => {
    for (const seed of [1, 2]) {
      for (const winner of [0, 1]) {
        const sim = new Sim({ seed }).invite().pick(id);
        sim.playRound(winner ? both(lazy(0), player(1, 1)) : both(player(1), lazy(1)));
        const { session } = sim;
        expect(session.winner, `seed ${seed}: ${[0, 1].map((who) => session.game!.getScore(who))}`).toBe(winner);
        expect(sim.lines).toContain(winner ? 'winRight' : 'winLeft');
        // Best scores belong to one player.
        expect(sim.saved.has(id)).toBe(false);
      }
    }
  });

  test('doing nothing together is a tie', () => {
    const sim = new Sim().invite().pick('goalie');
    sim.playRound();
    expect([0, 1].map((who) => sim.session.game!.getScore(who) < 6)).toEqual([true, true]);
    const copycat = new Sim().invite().pick('copycat');
    copycat.playRound();
    expect(copycat.session.winner).toBeNull();
    expect(copycat.lines).toContain('tie');
  });

  test('the first to strike a pose gets two points, and the pose waits for the other', () => {
    const sim = new Sim().invite().pick('copycat');
    sim.until(() => !!(sim.session.game as Copycat).pose && sim.session.screen === 'play', 15);
    const { pose } = sim.session.game as Copycat;
    Object.assign(sim.friend.target, pose!.move);
    sim.run(2);
    const game = sim.session.game as Copycat;
    expect([game.getScore(0), game.getScore(1)]).toEqual([0, 2]);
    expect(game.pose).toBe(pose);
    Object.assign(sim.child.target, pose!.move);
    sim.run(2);
    expect([game.getScore(0), game.getScore(1)]).toEqual([1, 2]);
  });

  test('one who leaves pauses the game, and coming back continues it', () => {
    const sim = new Sim().invite().pick('bubbles');
    sim.until(() => sim.session.screen === 'play', 15);
    sim.friendHere = false;
    sim.run(3);
    expect(sim.session.paused).toBe('lost');
    sim.friendHere = true;
    sim.run(5);
    expect(sim.session.paused).toBeNull();
    sim.friendHere = false;
    sim.run(16);
    expect([sim.session.screen, sim.session.players.length]).toEqual(['calibrate', 1]);
  });

  test('a pause by the parent waits, however long', () => {
    const sim = new Sim().invite().pick('bubbles');
    sim.until(() => sim.session.screen === 'play', 15);
    sim.session.togglePause();
    sim.friendHere = false;
    sim.run(30);
    expect([sim.session.paused, sim.session.players.length]).toEqual(['parent', 2]);
  });
});

test('any number of games fits: every game once, nothing overlaps, everything is on the stage', () => {
  for (let count = 1; count <= 25; count++) {
    const games = Array.from({ length: count }, (_, i) => ({ id: `game ${i}` }) as unknown as Game);
    const seen: string[] = [];
    for (let page = 0; page < pagesOf(games); page++) {
      const cards = lobbyCards(games, page, true);
      seen.push(...cards.filter((c) => c.game).map((c) => c.id));
      expect(cards.some((c) => c.game)).toBe(true);
      for (const [i, a] of cards.entries()) {
        expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= STAGE.w && a.y + a.h <= STAGE.h).toBe(true);
        for (const b of cards.slice(i + 1)) {
          expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} on ${b.id}`).toBe(true);
        }
      }
    }
    expect(seen).toEqual(games.map((g) => g.id));
  }
});
