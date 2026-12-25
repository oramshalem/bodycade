import { Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import { figure, type FigureOptions, type Joints } from '../figure';
import type { Hero } from '../heroes';
import { Character } from './character';
import type { Models } from './models';

const PLACE = { x: 800, ground: 450, torso: 100 };
const SOLE = 0.135;

/** The chosen hero, one unit per torso, standing on the origin of this group. */
export class HeroFigure extends Group {
  private known = new Map<Hero, Character>();
  private bubble: Mesh;
  private pack: Group;
  /** Leans and tilts the body without moving the shield. */
  readonly body = new Group();

  constructor(private models: Models, private back: boolean) {
    super();
    this.bubble = new Mesh(
      new SphereGeometry(1.75, 32, 20),
      new MeshStandardMaterial({ color: '#7cd4ff', transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false }),
    );
    this.bubble.position.y = 1.4;
    this.pack = models.get('rocket');
    this.pack.position.set(0, 2.05, back ? 0.42 : -0.42);
    this.pack.scale.setScalar(1.3);
    this.body.position.y = SOLE;
    this.body.add(this.pack);
    this.add(this.body, this.bubble);
  }

  show(hero: Hero, joints: Joints, extras: { shield?: boolean; rocket?: boolean } = {}) {
    let mine = this.known.get(hero);
    if (!mine) {
      mine = new Character(this.models, { head: hero.head, back: this.back, ...hero.colors });
      this.known.set(hero, mine);
      this.body.add(mine);
    }
    for (const character of this.known.values()) character.visible = false;
    mine.pose(joints, PLACE.torso);
    this.bubble.visible = !!extras.shield;
    this.pack.visible = !!extras.rocket;
  }
}

/** A body for HeroFigure. */
export const heroPose = (move: Omit<FigureOptions, 'x' | 'ground' | 'torso'> = {}) => figure({ ...PLACE, ...move });

export function running(time: number, speed: number, move: Pick<FigureOptions, 'jump' | 'crouch' | 'left' | 'right'> = {}) {
  const run = Math.sin(time * speed);
  const joints = heroPose({ left: [28 + run * 22, -25], right: [28 - run * 22, -25], ...move });
  joints.leftAnkle.y -= Math.max(0, run) * 38;
  joints.rightAnkle.y -= Math.max(0, -run) * 38;
  return joints;
}

export function dancing(time: number) {
  const swing = Math.sin(time * 6);
  return heroPose({
    left: [130 + swing * 35, 150 + swing * 25], right: [130 - swing * 35, 150 - swing * 25],
    jump: Math.max(0, Math.sin(time * 12)) * 0.18, crouch: Math.max(0, -Math.sin(time * 12)) * 0.12,
  });
}
