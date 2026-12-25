import { Sim, player, type Bot } from '../../test/sim';
import { LIMBS, type JointName } from '../../src/figure';
import { STAGE } from '../../src/stage';
import { Models } from '../../src/three/models';
import { World } from '../../src/three/world';

// Draws the real game while the simulated player from the tests plays it, one
// exact step at a time. Smooth pictures come out even on a slow computer.

const BONES: [JointName, JointName][] = [
  ['leftShoulder', 'rightShoulder'], ['leftHip', 'rightHip'],
  ['leftShoulder', 'leftHip'], ['rightShoulder', 'rightHip'],
  ...LIMBS,
];

const models = await Models.load('/models/art.glb');
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const g = canvas.getContext('2d')!;
let sim: Sim;
let world: World;
const bots = [player(1), player(0.9, 1)];
const bot: Bot = (sim, dt) => bots.slice(0, sim.session.players.length).forEach((play) => play(sim, dt));

/** The body that plays, in the corner. */
function drawBody() {
  const { joints } = sim.child;
  const box = { x: 30, y: 600, w: 480, h: 270 };
  g.fillStyle = 'rgb(16 19 26 / .8)';
  g.beginPath();
  g.roundRect(box.x, box.y, box.w, box.h, 24);
  g.fill();
  // Closer than the camera's view, so that small moves show.
  const scale = 0.42;
  const at = (name: JointName) => {
    const p = joints[name]!;
    return [box.x + box.w / 2 + (p.x - 800) * scale, box.y + 20 + (p.y - 130) * scale] as const;
  };
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.strokeStyle = '#ffd44d';
  g.beginPath();
  for (const [from, to] of BONES) {
    g.moveTo(...at(from));
    g.lineTo(...at(to));
  }
  g.stroke();
  g.fillStyle = '#ffd44d';
  g.beginPath();
  g.arc(...at('head'), 17, 0, Math.PI * 2);
  g.fill();
}

const api = {
  /** Opens a game, or the lobby when `game` is null, and plays for some seconds. */
  start(options: { game: number | null; level: number; seed: number; seconds: number; two?: boolean }) {
    sim = new Sim({ seed: options.seed });
    const { games } = sim.session;
    if (options.game !== null) sim.saved.set(`${games[options.game]!.id}.level`, options.level);
    sim.saved.set('coins', 420);
    world?.dispose();
    world = new World(document.querySelector('#world')!, models, sim.session, document.createElement('video'));
    // The scenes follow the game smoothly, so they need every step.
    sim.onFrame = () => world.views.show(sim.time);
    sim.calibrate();
    if (options.two) sim.invite();
    if (options.game === null) return;
    sim.session.open(options.game);
    sim.until(() => sim.session.screen === 'play', 15);
    sim.run(options.seconds, bot);
  },
  frame(seconds: number, body: boolean) {
    sim.run(seconds, bot);
    world.render(sim.time);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.scale(canvas.width / STAGE.w, canvas.height / STAGE.h);
    sim.screens.draw(g, 0, false);
    if (body) drawBody();
  },
};

export type Capture = typeof api;
Object.assign(window, { capture: api });
