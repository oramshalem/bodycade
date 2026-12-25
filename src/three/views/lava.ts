import { Fog, Group, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, Vector3, type Texture } from 'three';
import type { Lava, Obstacle } from '../../games/lava';
import type { Session } from '../../session';
import { Cast } from '../cast';
import { heroPose, running } from '../hero';
import { gradient, paintTexture, type Crowd, type Models } from '../models';
import { View } from './view';

/** World units a second. */
const SPEED = 8;
const PATH = { from: 7, count: 48 };
const SPIKES = { count: 26, gap: 4 };
const SOLE = 0.135;
/** Where the runners are, and how wide the way is, for one and for two. */
const LAYOUT = [{ x: [0], wide: 1 }, { x: [-1.25, 1.25], wide: 1.6 }];

/** Seen from behind the runners, with everything coming closer. */
export class LavaView extends View {
  private cast: Cast;
  private path: Crowd;
  private spikes: Crowd;
  private lava: Texture;
  private gates: Record<Obstacle['kind'], Group[]> = { jump: [], duck: [] };

  constructor(private models: Models) {
    super(gradient('#190b2a', '#c2401c'));
    this.scene.fog = new Fog('#7a2a1c', 18, 70);
    this.camera.fov = 48;
    this.camera.position.set(0, 5.1, 8.2);
    this.camera.lookAt(0, 1.7, -5);
    this.camera.updateProjectionMatrix();
    this.light(-5, 12, 7, 2.4);
    const glow = new PointLight('#ff6a1f', 60, 30);
    glow.position.set(0, -1.5, -4);

    this.cast = new Cast(models, this.scene, { shirt: '#35c48b', back: true });
    this.path = models.many('bridge', PATH.count);
    this.spikes = models.many('spike', SPIKES.count);
    this.lava = paintTexture(128, 128, lavaColor);
    this.lava.repeat.set(12, 12);
    const sea = new Mesh(
      new PlaneGeometry(160, 160),
      new MeshStandardMaterial({ map: this.lava, emissiveMap: this.lava, emissive: '#ffffff', emissiveIntensity: 0.9 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -2.6, -50);
    const volcano = models.get('volcano');
    volcano.scale.setScalar(15);
    volcano.position.set(-15, -3, -58);
    this.scene.add(glow, this.path, this.spikes, sea, volcano);
  }

  update(session: Session) {
    if (session.screen === 'intro') return this.demo(session.elapsed);
    const game = session.game as Lava;
    this.show(game.time, game.obstacles, session.players.map((player, who) => game.runner(player, who)));
  }

  private demo(t: number) {
    const kind = t < 2 ? 'jump' : 'duck';
    const local = (t % 2) - 1;
    const move = Math.abs(local) < 0.45 ? Math.cos((local / 0.45) * (Math.PI / 2)) : 0;
    const at = t - local;
    this.show(t, [{ kind, at }], [kind === 'jump' ? { jump: move * 1.1, crouch: 0 } : { jump: 0, crouch: move * 0.75 }]);
  }

  private show(time: number, obstacles: Pick<Obstacle, 'kind' | 'at'>[], moves: { jump: number; crouch: number }[]) {
    const { x, wide } = LAYOUT[moves.length - 1]!;
    this.cast.of(moves.length).forEach((runner, who) => {
      const move = moves[who]!;
      const joints = move.jump ? heroPose({ left: [28, -25], right: [28, -25], ...move }) : running(time, 12, move);
      runner.pose(joints, 100);
      runner.position.set(x[who]!, SOLE, 0);
    });
    this.path.scale.x = wide;

    const moved = time * SPEED;
    for (let i = 0; i < PATH.count; i++) {
      this.path.place(i, place(0, 0, PATH.from - i + (moved % 1)));
    }
    const length = SPIKES.count * SPIKES.gap;
    for (let i = 0; i < SPIKES.count; i++) {
      // Wraps around, so the same rocks pass again and again.
      const z = ((i * SPIKES.gap + moved) % length) - length + 8;
      const side = i % 2 ? 1 : -1;
      this.spikes.place(i, place(side * (6 + ((i * 7) % 5) * 1.6), -2.8, z, 3 + ((i * 3) % 4)));
    }
    this.lava.offset.set(Math.sin(time * 0.3) * 0.1, (moved * 12) / 160);

    for (const kind of ['jump', 'duck'] as const) {
      const near = obstacles.filter((o) => o.kind === kind);
      const pool = this.gates[kind];
      while (pool.length < near.length) pool.push(this.gate(kind));
      pool.forEach((gate, i) => {
        const o = near[i];
        gate.visible = !!o;
        if (!o) return;
        gate.position.z = (time - o.at) * SPEED;
        gate.scale.x = GATE_WIDTH[kind] * wide;
      });
    }
  }

  private gate(kind: Obstacle['kind']): Group {
    const gate = this.models.get(kind === 'jump' ? 'rock' : 'branch');
    // The log passes just over a crouching head.
    if (kind === 'jump') gate.scale.set(1, 1.15, 1.2);
    else gate.scale.set(1, 1.75, 1);
    this.scene.add(gate);
    return gate;
  }
}

const GATE_WIDTH: Record<Obstacle['kind'], number> = { jump: 2.3, duck: 0.95 };

const still = new Quaternion();
const place = (x: number, y: number, z: number, scale = 1) =>
  new Matrix4().compose(new Vector3(x, y, z), still, new Vector3(scale, scale, scale));

/** Bright veins between dark crusts. Whole waves, so the tiles join. */
function lavaColor(u: number, v: number): [number, number, number] {
  const wave = (a: number, b: number, shift: number) => Math.sin((u * a + v * b) * 2 * Math.PI + shift);
  const bend = wave(1, 2, 0) + wave(-2, 1, 1.3);
  const vein = Math.abs(wave(2, 1, bend) + wave(-1, 3, bend * 1.4) * 0.8) / 1.8;
  const heat = (1 - vein) ** 2.5;
  return [110 + heat * 145, 22 + heat * 150, 12 + heat * 40];
}
