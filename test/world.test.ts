import { readFileSync } from 'node:fs';
import { Mesh } from 'three';
import { beforeAll, expect, test } from 'vitest';
import { Models } from '../src/three/models';
import { stageCamera, toWorld } from '../src/three/space';
import { Views } from '../src/three/world';
import type { View } from '../src/three/views/view';
import { Sim, player } from './sim';

let models: Models;
beforeAll(async () => {
  const file = readFileSync(new URL('../public/models/art.glb', import.meta.url));
  models = await Models.parse(new Uint8Array(file).buffer);
});

const video = { videoWidth: 1280, videoHeight: 720 } as HTMLVideoElement;

function check(view: View) {
  view.scene.updateMatrixWorld();
  view.scene.traverseVisible((o) => {
    if (!o.matrixWorld.elements.every(Number.isFinite)) throw new Error(`broken position in ${view.constructor.name}`);
  });
}

test('the stage camera shows stage points exactly where the stage has them', () => {
  const camera = stageCamera();
  camera.updateMatrixWorld();
  for (const [x, y] of [[0, 0], [1600, 900], [800, 450], [300, 700]] as const) {
    const p = toWorld({ x, y }).project(camera);
    expect(((p.x + 1) / 2) * 1600).toBeCloseTo(x);
    expect(((1 - p.y) / 2) * 900).toBeCloseTo(y);
  }
});

test.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])('game %i draws a whole session in 3D', (i) => {
  const sim = new Sim({ seed: 2 });
  const views = new Views(models, sim.session, video);
  const shown = new Set<string>();
  let frame = 0;
  sim.onFrame = () => {
    const view = views.show(sim.time);
    shown.add(view.constructor.name);
    if (frame++ % 20 === 0) check(view);
  };
  sim.calibrate();
  sim.session.open(i);
  expect(sim.playRound(player())).toBeGreaterThan(4);
  sim.run(1);
  expect(shown.size).toBe(4);
});

test.each(['bubbles', 'lava', 'goalie', 'copycat', 'fruit', 'moles', 'walls'] as const)('%s draws a whole session for two', (id) => {
  const sim = new Sim({ seed: 2 });
  for (const picture of [video, { videoWidth: 0, videoHeight: 0 } as HTMLVideoElement]) {
    const views = new Views(models, sim.session, picture);
    let frame = 0;
    sim.onFrame = () => {
      const view = views.show(sim.time);
      if (frame++ % 20 === 0) check(view);
    };
    sim.invite().pick(id);
    sim.playRound(player());
    sim.run(1);
    sim.session.lobby();
  }
});

test('the bubble under the hand is drawn under the hand', () => {
  const sim = new Sim({ seed: 1 }).calibrate();
  const views = new Views(models, sim.session, video);
  sim.session.open(3);
  sim.until(() => sim.session.screen === 'play', 10);
  sim.run(3);
  const game = sim.session.game as unknown as { bubbles: { x: number; y: number; r: number }[] };
  const { scene, camera } = views.show(0);
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const balls: { x: number; y: number }[] = [];
  scene.traverseVisible((o) => {
    if (!(o instanceof Mesh) || !(o.material as { iridescence?: number }).iridescence) return;
    const p = o.getWorldPosition(toWorld({ x: 0, y: 0 })).project(camera);
    balls.push({ x: ((p.x + 1) / 2) * 1600, y: ((1 - p.y) / 2) * 900 });
  });
  expect(balls).toHaveLength(game.bubbles.length);
  game.bubbles.forEach((b, i) => {
    expect(balls[i]!.x).toBeCloseTo(b.x, 3);
    expect(balls[i]!.y).toBeCloseTo(b.y, 3);
  });
});
