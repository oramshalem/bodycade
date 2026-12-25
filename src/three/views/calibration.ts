import { Color, Mesh, MeshStandardMaterial, type Scene } from 'three';
import { figure } from '../../figure';
import type { Session } from '../../session';
import { PLAYER_COLORS } from '../../players';
import { homeOf } from '../../stage';
import { Character } from '../character';
import type { Models } from '../models';
import { View, VideoWall } from './view';

/** The camera picture with a see-through figure for everyone to stand in. */
export class CalibrationView extends View {
  private wall: VideoWall;
  private ghosts: { body: Character; glass: MeshStandardMaterial }[];

  constructor(models: Models, video: HTMLVideoElement) {
    super();
    (this.scene as Scene).background = new Color('#10131a');
    this.wall = new VideoWall(video);
    this.ghosts = PLAYER_COLORS.map(() => {
      const body = new Character(models, { head: 'kid' });
      const glass = new MeshStandardMaterial({ transparent: true, roughness: 0.3, depthWrite: false });
      body.traverse((o) => {
        if (o instanceof Mesh) {
          o.material = glass;
          o.castShadow = false;
        }
      });
      return { body, glass };
    });
    this.scene.add(this.wall, ...this.ghosts.map((g) => g.body));
    this.light(3, 6, 10);
  }

  update({ calibrations }: Session, clock: number) {
    this.wall.update();
    const lift = 8 * Math.sin(clock * 5);
    this.ghosts.forEach(({ body, glass }, who) => {
      const mine = calibrations[who];
      body.visible = !!mine;
      if (!mine) return;
      const { step, hint } = mine;
      const arms: [number, number] | undefined = step === 'hands' ? [165 + lift, 175 + lift] : undefined;
      const x = homeOf(who, calibrations.length);
      body.pose(figure({ x, ground: 800, torso: 150, left: arms, right: arms }), 150);
      glass.color.set(!hint ? '#7ee04a' : calibrations.length > 1 ? PLAYER_COLORS[who]! : '#ffffff');
      glass.opacity = hint ? 0.3 : 0.22;
    });
  }
}
