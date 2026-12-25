import { Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { figure, moved } from '../../figure';
import { GONE, RISE, holeAt, holesFor, type Guest, type Moles } from '../../games/moles';
import { SPOT, toSpot } from '../../games/spot';
import type { Session } from '../../session';
import { Cast } from '../cast';
import { gradient, paintTexture, type Models } from '../models';
import { Pool } from '../pool';
import { coverAt, toWorld } from '../space';
import { View } from './view';

const HOLE = 0.57;
/** The bank of earth is a bit behind the players. */
const BANK_Z = -1;

/** A grassy bank full of holes. The players are seen from behind. */
export class MolesView extends View {
  private cast: Cast;
  /** The holes, for one and for two. */
  private sets: Group[];
  private pool: Pool;

  constructor(models: Models) {
    super(gradient('#4fb2f2', '#d8f1ff'));
    this.light(-4, 9, 12);
    this.cast = new Cast(models, this.scene, { back: true });
    this.pool = new Pool(this.scene, models);
    const grass = paintTexture(64, 64, (u, v) => {
      const wild = Math.abs(Math.sin(u * 917 + v * 6131) * 43758.5) % 1;
      return [74 + wild * 14, 160 + wild * 22, 70 + wild * 12];
    });
    grass.repeat.set(5, 3);
    const bank = new Mesh(new PlaneGeometry(40, 9.2), new MeshStandardMaterial({ map: grass, roughness: 1 }));
    bank.position.set(0, -1, BANK_Z - 0.05);
    bank.receiveShadow = true;
    const ground = new Mesh(new PlaneGeometry(40, 12), new MeshStandardMaterial({ color: '#7a5a3c', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, toWorld({ x: 0, y: SPOT.ground }).y - 0.21, 4);
    ground.receiveShadow = true;
    this.scene.add(bank, ground);
    for (let i = 0; i < 9; i++) {
      const tree = models.get('tree');
      tree.scale.setScalar(1.5 + (i % 3) * 0.25);
      tree.position.set(i * 2.6 - 10.4, 3.4, BANK_Z - 1.5);
      this.scene.add(tree);
    }
    this.sets = [1, 2].map((players) => {
      const set = new Group();
      for (let who = 0; who < players; who++) {
        holesFor(players).forEach((_, i) => {
          const burrow = models.get('burrow');
          burrow.position.copy(this.place(i, who, players));
          burrow.scale.setScalar(HOLE);
          set.add(burrow);
        });
      }
      this.scene.add(set);
      return set;
    });
  }

  /** Further back, but where the stage has it. */
  private place(hole: number, who: number, players: number) {
    const at = toWorld(holeAt(hole, who, players), BANK_Z);
    at.x *= coverAt(BANK_Z);
    at.y *= coverAt(BANK_Z);
    return at;
  }

  update(session: Session) {
    const demo = session.screen === 'intro';
    const players = demo ? 1 : session.players.length;
    this.sets.forEach((set, i) => (set.visible = i === players - 1));
    this.pool.begin();
    if (demo) this.demo(session.elapsed);
    else {
      const game = session.game as Moles;
      this.cast.of(players).forEach((kid, who) => {
        const player = session.players[who]!;
        const place = toSpot(player, game.x(player, who));
        kid.visible = !!place;
        if (place) kid.pose(moved(player.joints, place), SPOT.torso);
      });
      for (const guest of game.guests) this.show(guest, game.time, players);
    }
    this.pool.end();
  }

  private demo(t: number) {
    const phase = t % 2;
    const reach = phase > 0.8 && phase < 1.4 && t < 2 ? 1 : 0;
    this.cast.of(1)[0]!.pose(figure({ x: 800, ...SPOT, right: [12 + reach * 88, 6 + reach * 78] }), SPOT.torso);
    const bopped = t < 2 && phase > 0.9 ? 0.9 : null;
    this.show({ hole: 3, who: 0, kind: t < 2 ? 'mole' : 'rabbit', at: t < 2 ? 0.2 : 2.1, stay: 1.7, bopped }, t, 1);
  }

  private show({ hole, who, kind, at, stay, bopped }: Guest, time: number, players: number) {
    if (time < at) return;
    const age = time - at;
    // Ducks back in when its time is over.
    const up = bopped === null ? Math.max(0, Math.min(1, age / RISE, (stay - age) / RISE)) : 1;
    const model = this.pool.take(kind === 'rabbit' ? 'rabbit' : 'mole');
    model.position.copy(this.place(hole, who, players));
    model.position.z += up * 0.75 - 0.35;
    const size = 0.5 + up * (kind === 'rabbit' ? 0.62 : 0.85);
    model.scale.setScalar(size);
    model.rotation.set(0, Math.sin(time * 5 + hole) * 0.25, 0);
    if (kind === 'gold') {
      const star = this.pool.take('star');
      star.position.copy(model.position);
      star.position.y += 0.72;
      star.scale.setScalar(0.32);
      star.rotation.y = time * 4;
    }
    if (bopped === null) return;
    const gone = (time - bopped) / GONE;
    model.scale.set(size * (1 + gone * 0.5), size * (1 - gone * 0.8), size);
    model.rotation.z = Math.sin(gone * 25) * 0.3;
    model.position.z -= gone * 1.2;
  }
}
