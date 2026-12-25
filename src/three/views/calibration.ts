import { Color, Mesh, MeshStandardMaterial, type Scene } from 'three';
import { figure } from '../../figure';
import type { Session } from '../../session';
import { Character } from '../character';
import type { Models } from '../models';
import { View, VideoWall } from './view';

/** The camera picture with a see-through figure to stand in. */
export class CalibrationView extends View {
  private wall: VideoWall;
  private ghost: Character;
  private glass = new MeshStandardMaterial({ transparent: true, roughness: 0.3, depthWrite: false });

  constructor(models: Models, video: HTMLVideoElement) {
    super();
    (this.scene as Scene).background = new Color('#10131a');
    this.wall = new VideoWall(video);
    this.ghost = new Character(models, { head: 'kid' });
    this.ghost.traverse((o) => {
      if (o instanceof Mesh) {
        o.material = this.glass;
        o.castShadow = false;
      }
    });
    this.scene.add(this.wall, this.ghost);
    this.light(3, 6, 10);
  }

  update({ calibration }: Session, clock: number) {
    this.wall.update();
    const { step, hint } = calibration;
    const lift = 8 * Math.sin(clock * 5);
    const arms: [number, number] | undefined = step === 'hands' ? [165 + lift, 175 + lift] : undefined;
    this.ghost.pose(figure({ x: 800, ground: 800, torso: 150, left: arms, right: arms }), 150);
    this.glass.color.set(hint ? '#ffffff' : '#7ee04a');
    this.glass.opacity = hint ? 0.3 : 0.22;
  }
}
