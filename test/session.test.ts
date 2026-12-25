import { describe, expect, test } from 'vitest';
import { figure } from '../src/figure';
import { LevelGame } from '../src/games/level';
import { createGames } from '../src/games';
import { HEROES } from '../src/heroes';
import { END_BUTTONS } from '../src/session';
import { homeOf, type Rect } from '../src/stage';
import { Sim, player } from './sim';

const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const IDS = createGames().map((g) => g.id);
const card = (id: (typeof IDS)[number]) => IDS.indexOf(id);
const inPlay = (id: (typeof IDS)[number], options = {}) => {
  const sim = new Sim(options).calibrate();
  sim.session.open(card(id));
  return sim.until(() => sim.session.screen === 'play', 10);
};

describe('calibration', () => {
  test('guides the child into place', () => {
    const sim = new Sim();
    const hint = () => sim.session.calibration.hint;
    sim.present = false;
    expect(sim.run(1) && hint()).toBe('enter');
    sim.present = true;
    sim.child.x = sim.child.target.x = 350;
    expect(sim.run(1) && hint()).toBe('right');
    sim.child.x = sim.child.target.x = 1250;
    expect(sim.run(3) && hint()).toBe('left');
    sim.child.x = sim.child.target.x = 800;
    sim.child.distance = sim.child.target.distance = 1.2;
    expect(sim.run(3) && hint()).toBe('back');
    sim.child.distance = sim.child.target.distance = 5;
    expect(sim.run(3) && hint()).toBe('forward');
    sim.child.distance = sim.child.target.distance = 2.5;
    sim.calibrate();
    expect(sim.lines).toEqual(expect.arrayContaining(['enter', 'side', 'back', 'forward', 'still', 'hands']));
  });

  test('waits for a child who will not stand still', () => {
    const sim = new Sim();
    sim.run(6, ({ child, time }) => void (child.target.x = Math.floor(time) % 2 ? 650 : 950));
    expect(sim.session.calibration.stance).toBeNull();
    sim.child.target.x = 800;
    sim.calibrate();
  });

  test('without feet, only the jumping games are locked', () => {
    const sim = new Sim();
    sim.hidden = ['leftAnkle', 'rightAnkle'];
    sim.run(5);
    expect(sim.session.calibration.stance).toBeNull();
    sim.calibrate();
    expect(sim.session.games.filter((g) => sim.session.locked(g)).map((g) => g.id)).toEqual(['trains', 'dino', 'lava']);
    sim.run(4, () => sim.child.point(sim.card('lava')));
    expect(sim.session.screen).toBe('lobby');
    sim.child.rest();
    sim.hidden = [];
    sim.session.recalibrate();
    sim.calibrate();
    sim.pick('lava');
    expect(sim.session.game?.id).toBe('lava');
  });
});

describe('lobby', () => {
  test.each(IDS)('a hand opens %s', (id) => {
    for (const seed of [1, 2, 3]) {
      const sim = new Sim({ seed, fps: 20, noise: 0.02 }).calibrate();
      sim.pick(id);
      expect(sim.session.game?.id).toBe(id);
      expect(sim.lines).toContain(id);
    }
  });

  test('one arm reaches every card', () => {
    for (const id of IDS) expect(new Sim().calibrate().pick(id, 'right').session.game?.id).toBe(id);
  });

  test('resting hands and quick passes choose nothing', () => {
    const sim = new Sim().calibrate();
    sim.run(15);
    sim.run(12, () => sim.child.point(center(sim.session.cards[Math.floor(sim.time * 1.2) % sim.session.cards.length]!)));
    expect(sim.session.screen).toBe('lobby');
  });
});

describe('a full round', () => {
  test.each(['bubbles', 'lava', 'goalie', 'copycat', 'fruit', 'moles', 'walls'] as const)('%s can be played well, and doing nothing scores low', (id) => {
    for (const seed of [1, 2, 3]) {
      const sim = new Sim({ seed }).calibrate().pick(id);
      const game = sim.session.game!;
      const good = sim.playRound(player());
      expect(good, `${game.id}, seed ${seed}`).toBeGreaterThanOrEqual(game.stars[1]);
      expect(sim.saved.get(game.id)).toBe(good);
      expect(sim.session.stars(game)).toBeGreaterThanOrEqual(2);

      const idle = new Sim({ seed }).calibrate().pick(id).playRound();
      expect(idle, `idle ${game.id}, seed ${seed}`).toBeLessThan(good * 0.4);
    }
  });

  test('again and lobby buttons work by hand', () => {
    const sim = new Sim().calibrate().pick('bubbles');
    sim.playRound(player());
    sim.choose(center(END_BUTTONS[0]!));
    expect(sim.session.screen).toBe('intro');
    sim.playRound();
    sim.choose(center(END_BUTTONS[1]!));
    expect(sim.session.screen).toBe('lobby');
  });

  test('a lower score keeps the record', () => {
    const sim = new Sim().calibrate().pick('bubbles');
    const good = sim.playRound(player());
    expect(sim.session.record).toBe(true);
    sim.session.open(card('bubbles'));
    sim.playRound();
    expect(sim.session.record).toBe(false);
    expect(sim.saved.get('bubbles')).toBe(good);
  });

  test('suggests water after every third round', () => {
    const sim = new Sim().calibrate();
    const suggested = [0, 1, 2, 3, 4, 5].map(() => {
      sim.session.open(card('bubbles'));
      sim.playRound();
      return sim.session.water;
    });
    expect(suggested).toEqual([false, false, true, false, false, true]);
  });
});

describe('levels', () => {
  test.each(['trains', 'dino', 'space'] as const)('%s: a child can win level after level, and idling loses', (id) => {
    for (const seed of [1, 2]) {
      const sim = new Sim({ seed }).calibrate();
      const { session } = sim;
      sim.pick(id);
      let coins = 0;
      for (let level = 1; level <= 4; level++) {
        const game = session.game as LevelGame;
        expect(game.level).toBe(level);
        // Tries again until it works, like a child would.
        for (let round = 1; ; round++) {
          coins += sim.playRound(player(0.97));
          if (session.won) break;
          expect(round, `${id} level ${level}, seed ${seed}`).toBeLessThan(5);
          sim.choose(center(END_BUTTONS[0]!));
          expect(game.level).toBe(level);
        }
        expect(session.coins).toBe(coins);
        sim.choose(center(END_BUTTONS[0]!));
      }
      expect(session.level(session.game!)).toBe(5);
    }
    const idle = new Sim().calibrate().pick(id);
    idle.playRound();
    expect(idle.session.won).toBe(false);
    expect(idle.lines).toContain('almost');
  });

  test('coins unlock heroes, and the card changes between them', () => {
    const sim = new Sim();
    sim.saved.set('coins', 39);
    sim.calibrate();
    const { session } = sim;
    sim.session.click(sim.card('hero'));
    expect(session.hero.head).toBe('kid');
    session.open(card('trains'));
    sim.playRound(player());
    expect(session.newHero?.head).toBe(session.hero.head);
    expect(session.hero.head).not.toBe('kid');
    expect(sim.lines).toContain('newHero');
    session.lobby();
    sim.saved.set('coins', 160);
    sim.saved.set('hero', 0);
    const seen = new Set<string>();
    sim.run(8, () => {
      sim.child.point(sim.card('hero'));
      seen.add(session.hero.head);
    });
    expect([...seen].sort()).toEqual(HEROES.slice(0, 3).map((h) => h.head).sort());
    expect(session.screen).toBe('lobby');
  });

  test('after a pause, the middle is wherever the child stands', () => {
    const sim = inPlay('trains').run(1);
    sim.session.togglePause();
    sim.child.target.x = 900;
    sim.run(2);
    sim.session.togglePause();
    sim.run(3.5);
    expect(sim.session.paused).toBeNull();
    expect(Math.abs((sim.session.game as LevelGame).run.x)).toBeLessThan(0.1);
  });

  test('stepping aside changes lanes, and swaying does not', () => {
    for (const [step, lane] of [[0.75, 1], [-0.75, -1], [0.3, 0], [-0.3, 0]] as const) {
      const sim = inPlay('trains').run(0.5);
      sim.child.target.x = 800 + step * sim.child.torso;
      sim.run(0.8);
      expect((sim.session.game as LevelGame).run.x / 2.2).toBeCloseTo(lane, 1);
    }
  });
});

describe('pause', () => {
  test('leaving for over two seconds pauses, coming back counts down and goes on', () => {
    const sim = inPlay('bubbles').run(5);
    sim.present = false;
    sim.run(1.5);
    expect(sim.session.paused).toBeNull();
    sim.run(1);
    expect(sim.session.paused).toBe('lost');
    const { left } = sim.session;
    sim.run(10);
    expect(sim.session.left).toBe(left);
    sim.present = true;
    sim.child.x = sim.child.target.x = 1100; // Comes back to another spot.
    sim.run(1);
    expect(sim.session.countdown).toBeGreaterThan(0);
    sim.run(2.5);
    expect(sim.session.paused).toBeNull();
    expect(sim.session.left).toBeLessThan(left);
  });

  test('leaving again during the countdown stops it', () => {
    const sim = inPlay('goalie');
    sim.present = false;
    sim.run(3);
    sim.present = true;
    sim.run(0.5);
    sim.present = false;
    sim.run(4);
    expect(sim.session.paused).toBe('lost');
    expect(sim.session.resuming).toBeNull();
  });

  test('too close to the camera pauses until the child steps back', () => {
    const sim = inPlay('goalie');
    sim.child.target.distance = 1.4;
    sim.run(3);
    expect(sim.session.paused).toBe('close');
    sim.child.target.distance = 2.5;
    sim.run(6);
    expect(sim.session.paused).toBeNull();
  });

  test('a pause by the parent does not end by itself', () => {
    const sim = inPlay('lava');
    sim.session.togglePause();
    sim.present = false;
    sim.run(4);
    sim.present = true;
    sim.run(5);
    expect(sim.session.paused).toBe('parent');
    sim.session.togglePause();
    sim.run(3.2);
    expect(sim.session.paused).toBeNull();
  });
});

test('parent controls', () => {
  const sim = new Sim();
  sim.session.open(0);
  sim.session.lobby();
  sim.session.togglePause();
  sim.session.click({ x: 800, y: 450 });
  expect(sim.session.screen).toBe('calibrate');
  sim.until(() => sim.session.calibration.step === 'hands', 15);
  sim.session.click({ x: 800, y: 450 });
  expect(sim.session.screen).toBe('lobby');
  sim.session.turn(1);
  sim.session.click(sim.card('copycat'));
  expect(sim.session.game?.id).toBe('copycat');
  sim.session.lobby();
  expect(sim.session.game).toBeNull();
});

test('twenty minutes of chaos', () => {
  const sim = new Sim({ seed: 7, dropout: 0.05 }).calibrate();
  const { session, random, child } = sim;
  const bot = player(0.6);
  let next = 0;
  let restless = false;
  const seen = new Set<string>();
  const monkey = () => {
    seen.add(session.paused ?? session.screen);
    if (session.players.length === 2) seen.add(`two ${session.screen}`);
    if (session.screen === 'calibrate') {
      sim.present = true;
      sim.hidden = [];
      const two = session.players.length === 2;
      sim.friendHere = two && random() < 0.999;
      child.target.x = homeOf(0, two ? 2 : 1);
      sim.friend.target.x = homeOf(1, 2);
      child.target.distance = 2.5;
      child.target.crouch = child.target.lift = 0;
      const arms: [number, number] = session.calibration.step === 'hands' ? [165, 175] : [12, 6];
      child.target.left = child.target.right = arms;
      sim.friend.target.left = sim.friend.target.right = arms;
      return;
    }
    if (sim.time > next) {
      next = sim.time + random() * 12;
      const r = random();
      restless = random() < 0.3;
      sim.present = random() < 0.9;
      sim.friendHere = session.players.length === 2 && random() < 0.9;
      sim.hidden = random() < 0.1 ? ['leftWrist', 'rightAnkle'] : [];
      sim.others = random() < 0.2 ? [figure({ x: random() * 1600, ground: 650, torso: 120 })] : [];
      child.target.distance = random() < 0.05 ? 1.4 : 2 + random() * 1.3;
      if (r < 0.02) session.recalibrate();
      else if (r < 0.04) session.lobby();
      else if (r < 0.14) session.togglePause();
      else if (r < 0.24) session.click({ x: random() * 1600, y: random() * 900 });
      if (session.paused === 'parent') session.togglePause();
    }
    if (restless) {
      child.point({ x: random() * 1600, y: random() * 900 });
      if (random() < 0.02) child.jump();
    } else if (session.screen === 'play') bot(sim, 1 / 60);
    else if (session.screen === 'lobby') child.point(center(session.cards[Math.floor(sim.time / 20) % session.cards.length]!));
    if (session.game) {
      expect(session.left).toBeGreaterThanOrEqual(0);
      expect(session.left).toBeLessThanOrEqual(60);
    }
  };
  sim.run(20 * 60, monkey);
  expect([...seen].sort()).toEqual(['calibrate', 'close', 'end', 'intro', 'lobby', 'lost', 'parent', 'play',
    'two calibrate', 'two end', 'two intro', 'two lobby', 'two play']);
  // Whatever happened, the game is still playable.
  sim.present = true;
  sim.hidden = [];
  sim.others = [];
  sim.friendHere = false;
  sim.child.rest();
  sim.child.target.x = 800;
  sim.child.target.distance = 2.5;
  sim.run(3);
  session.setPlayers(1);
  sim.calibrate().pick('goalie');
  expect(sim.playRound(player())).toBeGreaterThan(5);
});
