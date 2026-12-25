import { Group, Mesh, SphereGeometry, type MeshPhysicalMaterial } from 'three';
import { figure } from '../../figure';
import type { Bubbles } from '../../games/bubbles';
import type { Session } from '../../session';
import type { Point } from '../../stage';
import type { Models } from '../models';
import { UNIT, toWorld } from '../space';
import { bubbleMaterial } from './lobby';
import { PictureView } from './picture';

const SHAPE = new SphereGeometry(1, 32, 24);

interface Ball {
  group: Group;
  skin: MeshPhysicalMaterial;
  star: Group;
}

/** Bubbles around the child's own picture. */
export class BubblesView extends PictureView {
  private pool: Ball[] = [];

  constructor(private models: Models, video: HTMLVideoElement) {
    super(models, video, ['#123a63', '#3fb0ee']);
  }

  update(session: Session, clock: number) {
    this.showPlayers(session);
    if (session.screen === 'intro') this.demo(session.elapsed, clock);
    else this.show((session.game as Bubbles).bubbles, clock);
  }

  private demo(t: number, clock: number) {
    const swing = (Math.sin(t * 3 - 1.5) + 1) / 2;
    const raised: [number, number] = [30 + swing * 110, 40 + swing * 110];
    this.cast.of(1)[0]!.pose(figure({ x: 800, ground: 800, torso: 165, left: [20, 10], right: raised }), 165);
    this.show(swing < 0.8 ? [{ x: 1000, y: 230, r: 80, color: '#ff8fc7', rainbow: false }] : [], clock);
  }

  private show(bubbles: (Point & { r: number; color: string; rainbow: boolean })[], clock: number) {
    while (this.pool.length < bubbles.length) this.pool.push(this.create());
    this.pool.forEach(({ group, skin, star }, i) => {
      const b = bubbles[i];
      group.visible = !!b;
      if (!b) return;
      group.position.copy(toWorld(b));
      const wobble = Math.sin(clock * 4 + b.x) * 0.03;
      const r = b.r / UNIT;
      group.scale.set(r * (1 + wobble), r * (1 - wobble), r);
      skin.color.set(b.rainbow ? '#ffffff' : b.color);
      skin.emissive.copy(skin.color);
      skin.iridescence = b.rainbow ? 1 : 0.35;
      skin.opacity = b.rainbow ? 0.35 : 0.75;
      star.visible = b.rainbow;
      star.rotation.y = clock * 3;
    });
  }

  private create(): Ball {
    const group = new Group();
    const skin = bubbleMaterial('#ffffff');
    const star = this.models.get('star');
    star.scale.setScalar(0.62);
    group.add(star, new Mesh(SHAPE, skin));
    this.scene.add(group);
    return { group, skin, star };
  }
}
