import {
  AmbientLight, DirectionalLight, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, SRGBColorSpace, Vector2, VideoTexture,
  type PerspectiveCamera, type Texture,
} from 'three';
import type { Session } from '../../session';
import { videoRect } from '../../stage';
import { UNIT, coverAt, stageCamera } from '../space';

/** One 3D place. Reads the session and never changes it. */
export abstract class View {
  readonly scene = new Scene();
  camera: PerspectiveCamera = stageCamera();
  /** See bend.ts. Flat unless a view changes it. */
  readonly bend = new Vector2();
  protected sun!: DirectionalLight;

  protected constructor(sky?: Texture) {
    if (sky) this.scene.background = sky;
    this.scene.environmentIntensity = 0.55;
  }

  /** `clock` is in seconds and never stops. It is for decoration only. */
  abstract update(session: Session, clock: number): void;

  protected light(x: number, y: number, z: number, strength = 2.2) {
    const sun = new DirectionalLight('#fff4e0', strength);
    sun.position.set(x, y, z);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 8, bottom: -8, near: 1, far: 50 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.sun = sun;
    this.scene.add(sun, sun.target, new AmbientLight('#ffffff', 0.35));
  }
}

const VIDEO_DEPTH = -6;

/** The mirrored camera picture, behind everything else. */
export class VideoWall extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  constructor(private video: HTMLVideoElement) {
    const map = new VideoTexture(video);
    map.colorSpace = SRGBColorSpace;
    super(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map, toneMapped: false }));
    this.position.z = VIDEO_DEPTH;
  }

  update() {
    const { videoWidth, videoHeight } = this.video;
    this.visible = videoWidth > 0;
    if (!this.visible) return;
    const r = videoRect(videoWidth / videoHeight);
    const cover = coverAt(VIDEO_DEPTH) / UNIT;
    // Mirrored in the texture, because a negative size would show the back.
    this.scale.set(r.w * cover, r.h * cover, 1);
    this.material.map!.repeat.x = -1;
    this.material.map!.offset.x = 1;
  }
}
