import { Color, type Texture } from 'three';
import type { Session } from '../../session';
import { Cast } from '../cast';
import { gradient, type Models } from '../models';
import { View, VideoWall } from './view';

const BLACK = new Color('#10131a');

/** Games around the players' own picture. */
export abstract class PictureView extends View {
  protected cast: Cast;
  private wall: VideoWall;
  private sky: Texture;

  protected constructor(models: Models, private video: HTMLVideoElement, sky: [top: string, bottom: string]) {
    super();
    this.sky = gradient(...sky);
    this.wall = new VideoWall(video);
    this.cast = new Cast(models, this.scene);
    this.scene.add(this.wall);
    this.light(4, 7, 10);
  }

  /** Without a camera there is no picture to stand in, so the kids stand there instead. */
  protected showPlayers({ screen, players }: Session) {
    const demo = screen === 'intro';
    const picture = !demo && this.video.videoWidth > 0;
    this.scene.background = picture ? BLACK : this.sky;
    if (picture) this.cast.hide();
    else if (!demo) this.cast.of(players.length).forEach((kid, who) => kid.pose(players[who]!.joints, players[who]!.torso));
    if (demo) this.wall.visible = false;
    else this.wall.update();
  }
}
