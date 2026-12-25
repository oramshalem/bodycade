import { CylinderGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, SpotLight, Vector3 } from 'three';
import { figure, trunk, type Joints } from '../../figure';
import { ANIMAL_X, CHILD_X, POSES, type Copycat, type PoseCard } from '../../games/copycat';
import { HEROES } from '../../heroes';
import type { Session } from '../../session';
import type { PlayerState } from '../../tracking';
import { Character } from '../character';
import { gradient, type HeadName, type Models } from '../models';
import { toWorld } from '../space';
import { View } from './view';

const GROUND = 765;
const TORSO = 150;
/** Seconds. */
const TURN = 0.45;

/** Two spotlights on a stage: the animal and the child, facing us. */
export class CopycatView extends View {
  private child: Character;
  private animals = new Map<HeadName, Character>();
  /** Turns the animal around while the next one comes in. */
  private turnedAt = -Infinity;
  private last: PoseCard | null = null;

  constructor(models: Models) {
    super(gradient('#241046', '#7a3fc4'));
    this.light(2, 9, 10, 1.6);
    const floorY = toWorld({ x: 0, y: GROUND }).y - 0.21;
    const floor = new Mesh(new PlaneGeometry(60, 30), new MeshStandardMaterial({ color: '#5a2f95', roughness: 0.5 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, floorY - 0.3, -8);
    floor.receiveShadow = true;
    this.scene.add(floor);
    for (const [x, color] of [[ANIMAL_X, '#ff9a5a'], [CHILD_X, '#5ad1ff']] as const) {
      const at = toWorld({ x, y: 0 });
      const disc = new Mesh(new CylinderGeometry(1.9, 2.05, 0.3, 48), new MeshStandardMaterial({ color, roughness: 0.4 }));
      disc.position.set(at.x, floorY - 0.15, 0);
      disc.receiveShadow = true;
      const spot = new SpotLight('#fff2d0', 160, 30, 0.3, 0.6);
      spot.position.set(at.x * 0.7, 9, 7);
      spot.target.position.set(at.x, -1, 0);
      this.scene.add(disc, spot, spot.target);
    }
    this.child = new Character(models, { head: 'kid' });
    this.scene.add(this.child);
    for (const { animal } of POSES) {
      const character = new Character(models, { head: animal, ...HEROES.find((h) => h.head === animal)!.colors });
      this.animals.set(animal, character);
      this.scene.add(character);
    }
  }

  update(session: Session, clock: number) {
    if (session.screen === 'intro') return this.demo(session.elapsed, clock);
    this.showAnimal((session.game as Copycat).pose, clock);
    this.showChild(session.player);
  }

  private demo(t: number, clock: number) {
    const pose = POSES[t < 2 ? 1 : 0]!;
    this.showAnimal(pose, clock);
    const copying = t % 2 > 0.7;
    this.child.pose(figure({ x: CHILD_X, ground: GROUND, torso: TORSO, ...(copying && pose.move) }), TORSO);
  }

  private showAnimal(pose: PoseCard | null, clock: number) {
    if (pose && pose !== this.last) {
      this.last = pose;
      this.turnedAt = clock;
    }
    const angle = Math.PI * Math.max(0, 1 - (clock - this.turnedAt) / TURN) ** 2;
    for (const [name, character] of this.animals) {
      character.visible = false;
      if (name !== this.last?.animal) continue;
      // Rests between poses, so a new one is easy to notice.
      const move = pose?.move ?? {};
      const ground = GROUND - Math.abs(Math.sin(clock * 3)) * (pose ? 0 : 12);
      character.pose(figure({ x: ANIMAL_X, ground, torso: TORSO, ...move }), TORSO);
      const pivot = toWorld({ x: ANIMAL_X, y: 0 }).x;
      character.rotation.y = angle;
      character.position.copy(new Vector3(pivot - Math.cos(angle) * pivot, 0, Math.sin(angle) * pivot));
    }
  }

  /** Same spot and size for every child, wherever they stand. */
  private showChild({ joints, torso }: PlayerState) {
    const body = trunk(joints);
    this.child.visible = !!body;
    if (!body) return;
    const scale = TORSO / torso;
    const { leftAnkle, rightAnkle } = joints;
    const feet = leftAnkle && rightAnkle ? Math.max(leftAnkle.y, rightAnkle.y) : body.hips.y + 1.4 * torso;
    const moved = Object.fromEntries(
      Object.entries(joints).map(([name, p]) => [
        name,
        { x: CHILD_X + (p.x - body.hips.x) * scale, y: GROUND + (p.y - feet) * scale },
      ]),
    ) as Joints;
    this.child.pose(moved, TORSO);
  }
}
