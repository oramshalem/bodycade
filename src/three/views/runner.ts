import { Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type Group, type Object3D } from 'three';
import { LANE_WIDTH, frontOf, type Block, type LaneRun } from '../../games/lanes';
import { HEARTS, type Coin } from '../../games/run';
import type { Session } from '../../session';
import { bendable } from '../bend';
import { heroPose, running } from '../hero';
import type { Crowd, ModelName, Models } from '../models';
import { LevelView, type Theme } from './level';

const AHEAD = 75;
const TILE = 4;
const PAINTS = ['#e8483f', '#2fa37a', '#8a55d8', '#f0922b'];

/** Things that repeat along both sides. */
interface Side {
  crowd: Crowd;
  /** Distance between two of them, and from the middle. */
  every: number;
  away: number;
  scale: number;
  shift: number;
}

abstract class RunnerView extends LevelView<LaneRun> {
  private tiles: Crowd;
  private ground = bendable(new MeshStandardMaterial({ roughness: 1 }));
  private sides: Side[] = [];
  private finish: Group;

  protected constructor(models: Models, themes: Theme[], tile: ModelName) {
    super(models, themes);
    this.tiles = models.many(tile, Math.ceil(AHEAD / TILE) + 4);
    // Cut into strips, because only corners can follow the curve.
    const land = new Mesh(new PlaneGeometry(150, 110, 30, 40), this.ground);
    land.rotation.x = -Math.PI / 2;
    land.position.set(0, -0.14, -42);
    land.receiveShadow = true;
    this.finish = models.get('finishline', { paint: '#e8483f' });
    this.scene.add(this.tiles, land, this.finish);
    this.ground.color.set(themes[0]!.ground);
  }

  protected override wear(theme: Theme) {
    super.wear(theme);
    this.ground?.color.set(theme.ground);
  }

  protected alongside(name: ModelName, every: number, away: number, scale = 1, shift = 0) {
    const crowd = this.models.many(name, 2 * Math.ceil((AHEAD + 12) / every));
    this.sides.push({ crowd, every, away, scale, shift });
    this.scene.add(crowd);
  }

  protected abstract dress(block: Block, clock: number): Object3D[];

  protected coinPlace(c: Coin, z: number) {
    return new Vector3(c.x, c.y + 1.15, z);
  }

  protected show(run: LaneRun, session: Session, clock: number) {
    const { distance, x, y } = run;
    this.scroll(distance);
    for (const b of run.blocks) this.place(b, run, clock);
    this.finish.position.z = distance - run.length;
    this.finish.visible = this.finish.position.z > -AHEAD;

    const flying = run.has('rocket');
    const waiting = session.screen === 'intro' && session.countdown !== null;
    const joints = waiting ? heroPose({ crouch: 0.12 + 0.05 * Math.sin(clock * 6) })
      : flying ? heroPose({ left: [60, 40], right: [60, 40], crouch: 0.1 })
      : run.smashing ? running(run.time, 15, { left: [165, 178], right: [165, 178] })
      : run.grounded ? running(run.time, 15, { crouch: run.duck ? 0.85 : 0 })
      : heroPose({ left: [115, 140], right: [115, 140], crouch: 0.35 });
    this.hero.show(session.hero, joints, { shield: run.shield, rocket: flying });
    this.hero.position.set(x, y, 0);
    const lean = (run.x - this.lastX) * 1.6;
    this.lastX = run.x;
    this.hero.body.rotation.set(flying ? -0.5 : run.duck ? 0.15 : -0.08, 0, -lean);
    this.blink(run);

    // Gentle curves to both sides, and a horizon.
    this.bend.set(Math.sin(distance * 0.012) * 0.0022, -0.0016);
    this.height += (y - this.height) * 0.12;
    this.camera.position.set(x * 0.65, 5 + this.height * 0.85, 7.4);
    this.camera.lookAt(x * 0.75, 1.9 + this.height * 0.8, -6);
    this.sun.target.position.set(0, 0, -6);
  }

  private lastX = 0;
  private height = 0;

  private scroll(distance: number) {
    for (let i = 0; i < this.tiles.count; i++) {
      this.tiles.place(i, matrix(0, 0, 8 + (distance % TILE) - i * TILE));
    }
    for (const { crowd, every, away, scale, shift } of this.sides) {
      const first = Math.floor((distance - shift) / every);
      for (let i = 0; i < crowd.count; i++) {
        const n = first + (i >> 1);
        const side = i % 2 ? 1 : -1;
        // Same number, same place, so nothing jumps as the hero passes.
        const wild = Math.abs(Math.sin(n * 12.9898 + side * 4.1) * 43758.5453) % 1;
        const z = distance - shift - n * every + every;
        crowd.place(i, matrix(side * (away + wild * 1.6), -0.1, z, scale * (0.85 + wild * 0.3), side > 0 ? 0 : Math.PI));
      }
    }
  }

  private place(b: Block, run: LaneRun, clock: number) {
    const z = run.distance - frontOf(b, run.distance);
    if (z < -AHEAD || z - b.length > 9) return;
    const gone = b.brokenAt === null ? 0 : run.time - b.brokenAt;
    if (gone > 1) return;
    for (const part of this.dress(b, clock)) {
      part.position.x += b.lane * LANE_WIDTH;
      part.position.z += z;
      if (!gone) continue;
      // Whatever was hit flies off, so the way is clear at once.
      const way = b.lane || (b.at % 2 > 1 ? 1 : -1);
      part.position.x += way * gone * 14;
      part.position.y += gone * 13 - gone * gone * 9;
      part.position.z -= gone * 9;
      part.rotation.set(gone * 5, gone * 3, -way * gone * 6);
    }
  }

  protected part(name: ModelName, z = 0, paint?: string) {
    const part = this.pool.take(name, paint);
    part.position.set(0, 0, z);
    return part;
  }
}

const place = { at: new Vector3(), turn: new Quaternion(), size: new Vector3() };
const UP = new Vector3(0, 1, 0);
const matrix = (x: number, y: number, z: number, scale = 1, turn = 0) =>
  new Matrix4().compose(place.at.set(x, y, z), place.turn.setFromAxisAngle(UP, turn), place.size.setScalar(scale));

/** Between trains, in a city that changes from morning to night. */
export class TrainsView extends RunnerView {
  constructor(models: Models) {
    super(models, [
      { sky: ['#3f9fee', '#cfeeff'], ground: '#a89a86', day: 1 },
      { sky: ['#5a3a9e', '#ffb27a'], ground: '#a07a68', day: 0.6 },
      { sky: ['#0b1038', '#3b3f8f'], ground: '#4a4a6a', day: 0.12 },
      { sky: ['#7fb8dd', '#eef6fb'], ground: '#eaf1f7', day: 0.9 },
    ], 'rails');
    this.alongside('tower', 26, 11);
    this.alongside('flats', 26, 9.5, 1, 9);
    this.alongside('shop', 26, 8.4, 1, 18);
    this.alongside('lamp', 13, 4.6);
  }

  protected dress(b: Block) {
    if (b.kind === 'jump') return [this.part('barrier')];
    if (b.kind === 'duck') return [this.part('gate')];
    if (b.kind === 'ramp') return [this.part('ramp')];
    const paint = PAINTS[Math.floor(b.at + b.lane + 1) % PAINTS.length]!;
    return Array.from({ length: Math.round(b.length / 6) }, (_, i) => this.part('train', -i * 6, paint));
  }
}

/** A jungle, with a dinosaur right behind. */
export class DinoView extends RunnerView {
  private dino: Group;
  private near = 0;

  constructor(models: Models) {
    super(models, [
      { sky: ['#3fb0d8', '#d9f5c8'], ground: '#4e9a45', day: 1 },
      { sky: ['#c2542e', '#ffd28a'], ground: '#b98a4a', day: 0.8 },
      { sky: ['#10243a', '#2f7a6a'], ground: '#23563f', day: 0.2 },
      { sky: ['#3a1430', '#e8622e'], ground: '#5a3b3a', day: 0.5 },
    ], 'trail');
    this.alongside('palm', 7, 6.2, 1.25);
    this.alongside('fern', 3.4, 4.6, 1.15, 1);
    this.alongside('spike', 17, 13, 6, 4);
    const volcano = models.get('volcano');
    volcano.scale.setScalar(13);
    volcano.position.set(-24, -1, -66);
    this.dino = models.get('dino');
    this.scene.add(volcano, this.dino);
  }

  protected dress(b: Block, clock: number) {
    if (b.kind === 'jump') return [this.part('log')];
    if (b.kind === 'duck') return [this.part('vines')];
    if (b.kind === 'smash') return [this.part('stonewall')];
    if (b.kind === 'dodge') return [this.part('boulders', -0.8)];
    const ball = this.part('meteor');
    ball.position.y = 1.05;
    ball.scale.setScalar(1.1);
    ball.rotation.x = clock * 6;
    return [ball];
  }

  protected override show(run: LaneRun, session: Session, clock: number) {
    super.show(run, session, clock);
    // Every lost heart lets it come closer, and each crash brings it right behind.
    const fresh = Math.max(0, 1 - (run.time - run.hurtAt) / 2.5);
    const lost = (HEARTS - run.hearts) / HEARTS;
    const near = run.outcome === 'lost' ? 1.15 : Math.min(1, lost * 0.75 + fresh * 0.5);
    this.near += (near - this.near) * 0.06;
    this.dino.visible = this.near > 0.02 && !run.has('rocket');
    const step = Math.abs(Math.sin(run.time * 8));
    const side = run.x > 0.5 ? -1 : 1;
    this.side += (side - this.side) * 0.08;
    this.dino.position.set(run.x * 0.6 + this.side * 2.5, step * 0.25 - 0.4, 7.4 - this.near * 5);
    // Faces forward, but turns its head to the hero.
    this.dino.rotation.set(-0.1 * step, Math.PI + this.side * 0.75, Math.sin(run.time * 8) * 0.06);
  }

  private side = 1;
}
