import { Group } from 'three';
import { figure } from '../../figure';
import type { Fruit, Thrown } from '../../games/fruit';
import type { Session } from '../../session';
import type { Models } from '../models';
import { Pool } from '../pool';
import { UNIT, toWorld } from '../space';
import { PictureView } from './picture';

/** Fruit thrown up around the players, in two halves that come apart. */
export class FruitView extends PictureView {
  private pool: Pool;
  /** Only turns things, so it isn't in the scene. */
  private holder = new Group();

  constructor(models: Models, video: HTMLVideoElement) {
    super(models, video, ['#3a1650', '#ff9a76']);
    this.pool = new Pool(this.scene, models);
  }

  update(session: Session) {
    this.showPlayers(session);
    if (session.screen === 'intro') return this.demo(session.elapsed);
    const game = session.game as Fruit;
    this.show(game.thrown, game.time);
  }

  private demo(t: number) {
    const phase = t % 2;
    const swing = Math.min(1, Math.max(0, (phase - 0.7) / 0.3)) * (phase < 1.6 ? 1 : (2 - phase) / 0.4);
    const arm: [number, number] = [20 + swing * 130, 10 + swing * 130];
    this.cast.of(1)[0]!.pose(figure({ x: 800, ground: 800, torso: 165, right: arm }), 165);
    const height = 4 * (phase / 2.2) * (1 - phase / 2.2);
    const cutAt = t - phase + 0.86;
    this.show([{
      kind: t < 2 ? 'watermelon' : 'orange', x: 1035, y: 980 - height * 590, r: 72, vx: 0, vy: 0, gravity: 0,
      cut: t > cutAt ? { at: cutAt, angle: -1 } : null,
    }], t);
  }

  private show(thrown: Thrown[], time: number) {
    this.pool.begin();
    const { holder } = this;
    for (const f of thrown) {
      const at = toWorld(f);
      const size = f.r / UNIT;
      const spin = f.x * 0.01 + time * 2.2;
      if (f.kind === 'rock') {
        const rock = this.pool.take('meteor');
        rock.position.copy(at);
        rock.scale.setScalar(size * (f.cut ? Math.max(0.01, 1 - (time - f.cut.at) * 3) : 1));
        rock.rotation.set(spin, spin * 0.6, 0);
        continue;
      }
      const apart = f.cut ? time - f.cut.at : 0;
      holder.position.copy(at);
      // The halves leave to both sides of the cut. The stage counts down, the world up.
      holder.rotation.z = f.cut ? -f.cut.angle + Math.PI / 2 : spin;
      holder.updateMatrix();
      for (const side of [-1, 1]) {
        const half = this.pool.take(f.kind);
        half.position.set(side * (0.01 + apart * 2.4), 0, 0).applyMatrix4(holder.matrix);
        half.rotation.set(0, side < 0 ? 0 : Math.PI, 0);
        // Turns the cut side to the camera while falling.
        half.rotation.y += f.cut ? side * Math.min(1.1, apart * 6) : 0.5;
        half.quaternion.premultiply(holder.quaternion);
        half.scale.setScalar(size);
      }
    }
    this.pool.end();
  }
}
