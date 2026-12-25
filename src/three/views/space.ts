import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Points, PointsMaterial, TorusGeometry, Vector3,
} from 'three';
import { SPACE, rockAt, type FlightRun, type Ring } from '../../games/flight';
import type { Coin } from '../../games/run';
import type { Session } from '../../session';
import { clamp } from '../../stage';
import { heroPose } from '../hero';
import type { Models } from '../models';
import { LevelView } from './level';

const AHEAD = 72;
const STARS = 700;
const DEEP = 90;
const HOOP = new TorusGeometry(1, 0.1, 12, 40);
const COLORS = ['#ffd23f', '#5ad1ff', '#ff8fc7'];

/** Flying over planets, with the child's own arms as wings. */
export class SpaceView extends LevelView<FlightRun> {
  private hoops: Mesh<TorusGeometry, MeshStandardMaterial>[] = [];
  private stars: Points;
  private planets: Group[];
  private portal: Mesh<TorusGeometry, MeshStandardMaterial>;

  constructor(models: Models) {
    super(models, [
      { sky: ['#0a0c33', '#3a2a80'], ground: '#5b4be0', day: 0.75 },
      { sky: ['#04202e', '#0f6a78'], ground: '#2fd0c0', day: 0.75 },
      { sky: ['#2a0830', '#a02a6a'], ground: '#ff6fae', day: 0.75 },
      { sky: ['#120a08', '#8a3a18'], ground: '#ff9a4a', day: 0.75 },
    ]);
    const spots = new Float32Array(STARS * 3).map((_, i) => {
      const wild = Math.abs(Math.sin(i * 78.233) * 43758.5453) % 1;
      return i % 3 === 2 ? -wild * DEEP : (wild - 0.5) * (i % 3 ? 60 : 100);
    });
    const dots = new BufferGeometry().setAttribute('position', new BufferAttribute(spots, 3));
    this.stars = new Points(dots, new PointsMaterial({ color: '#ffffff', size: 0.16, transparent: true, blending: AdditiveBlending, fog: false }));
    this.stars.frustumCulled = false;
    this.planets = (['#ff8a5c', '#6fd0ff', '#b58aff'] as const).map((paint, i) => {
      const planet = models.get('planet', { paint });
      planet.position.set([-21, 24, 6][i]!, [8, -3, 15][i]!, -60 - i * 6);
      planet.scale.setScalar([5, 7, 2.6][i]!);
      return planet;
    });
    this.portal = this.hoop('#9be86b');
    this.portal.scale.setScalar(5.5);
    Object.assign(this.fog, { near: 50, far: 170 });
    this.scene.add(this.stars, ...this.planets);
  }

  private hoop(color: string) {
    const hoop = new Mesh(HOOP, new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.3 }));
    this.scene.add(hoop);
    return hoop;
  }

  protected coinPlace(c: Coin, z: number) {
    return new Vector3(c.x, c.y, z);
  }

  protected show(run: FlightRun, session: Session, clock: number) {
    const { distance, x, y } = run;
    // The jump back goes unseen, one white dot is like another.
    this.stars.position.z = (distance % DEEP) - DEEP / 2 + 20;
    this.planets.forEach((p, i) => (p.rotation.y = clock * 0.1 * (i + 1)));
    this.showRings(run.rings, run);
    this.portal.position.z = distance - run.length;
    this.portal.visible = this.portal.position.z > -AHEAD;
    this.portal.rotation.z = clock;

    for (const rock of run.rocks) {
      const z = distance - rockAt(rock, distance);
      if (z > 6 || z < -AHEAD * 1.8) continue;
      const model = this.pool.take('meteor');
      model.position.set(rock.x, rock.y, z);
      model.scale.setScalar(rock.size);
      model.rotation.set(clock * (1 + rock.rush * 3) + rock.at, clock * 0.7, 0);
    }

    const { joints, torso } = session.player;
    const wings = session.screen === 'play' ? armsOf(joints, torso) : 0;
    const turn = clamp((x - this.lastX) * 3, -0.6, 0.6);
    this.lastX = x;
    const height = (y / SPACE.y) * 40;
    const [left, right]: [number, number] = [90 + height - wings, 90 + height + wings];
    this.hero.show(session.hero, heroPose({ left: [left, left], right: [right, right] }), { shield: run.shield, rocket: true });
    this.hero.position.set(x, y - 1.2, 0);
    // Lies forward, like a superhero.
    this.hero.body.rotation.set(-0.95, 0, -turn - wings * 0.008);
    this.hero.body.position.set(0, 0.35, 1);
    this.blink(run);

    this.camera.position.set(x * 0.55, y * 0.5 + 1.2, 8);
    this.camera.lookAt(x * 0.6, y * 0.55 + 0.4, -8);
  }

  private lastX = 0;

  private showRings(rings: Ring[], run: FlightRun) {
    const near = rings.filter((r) => r.at < run.distance + AHEAD);
    while (this.hoops.length < near.length) this.hoops.push(this.hoop(COLORS[this.hoops.length % COLORS.length]!));
    this.hoops.forEach((hoop, i) => {
      const ring = near[i];
      hoop.visible = !!ring;
      if (!ring) return;
      const z = run.distance - ring.at;
      const color = ring.passed === 'missed' ? '#6a6f8a' : COLORS[Math.floor(ring.at) % COLORS.length]!;
      hoop.material.color.set(color);
      hoop.material.emissive.set(color);
      hoop.position.set(ring.x, ring.y, z);
      // Bursts open once the hero is through.
      const grow = ring.passed === 'through' ? 1 + Math.max(0, z) * 0.25 : 1;
      hoop.scale.setScalar(ring.radius * 1.15 * grow);
    });
  }
}

/** How much the real arms are tilted, in degrees. */
function armsOf({ leftWrist, rightWrist }: Session['player']['joints'], torso: number) {
  if (!leftWrist || !rightWrist) return 0;
  return clamp(((leftWrist.y - rightWrist.y) / torso) * 25, -35, 35);
}
