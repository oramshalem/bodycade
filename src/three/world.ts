import { Light, NeutralToneMapping, PCFShadowMap, PMREMGenerator, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Game } from '../games/game';
import type { Session } from '../session';
import { BEND } from './bend';
import type { Models } from './models';
import { BubblesView } from './views/bubbles';
import { CalibrationView } from './views/calibration';
import { CopycatView } from './views/copycat';
import { EndView } from './views/end';
import { FruitView } from './views/fruit';
import { GoalieView } from './views/goalie';
import { LavaView } from './views/lava';
import { LobbyView } from './views/lobby';
import { MolesView } from './views/moles';
import { DinoView, TrainsView } from './views/runner';
import { SpaceView } from './views/space';
import { WallsView } from './views/walls';
import type { View } from './views/view';

/** Every 3D place, without a renderer, so tests can run it. */
export class Views {
  private calibration: View;
  private lobby: View;
  private end: View;
  private games: Record<Game['id'], View>;

  constructor(models: Models, private session: Session, video: HTMLVideoElement) {
    this.calibration = new CalibrationView(models, video);
    this.lobby = new LobbyView(models, session);
    this.end = new EndView(models, session);
    this.games = {
      trains: new TrainsView(models),
      dino: new DinoView(models),
      space: new SpaceView(models),
      bubbles: new BubblesView(models, video),
      lava: new LavaView(models),
      goalie: new GoalieView(models),
      copycat: new CopycatView(models),
      fruit: new FruitView(models, video),
      moles: new MolesView(models),
      walls: new WallsView(models),
    };
  }

  get all(): View[] {
    return [this.calibration, this.lobby, this.end, ...Object.values(this.games)];
  }

  /** The place for the current screen, brought up to date. */
  show(clock: number): View {
    const { screen, game } = this.session;
    const view =
      screen === 'calibrate' ? this.calibration
      : screen === 'lobby' ? this.lobby
      : screen === 'end' ? this.end
      : this.games[game!.id];
    view.update(this.session, clock);
    return view;
  }
}

const HEIGHTS = [1080, 720];

/** Draws the views on the lower canvas. */
export class World {
  private renderer: WebGLRenderer;
  readonly views: Views;
  private quality = 0;

  constructor(private canvas: HTMLCanvasElement, models: Models, session: Session, video: HTMLVideoElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.views = new Views(models, session, video);
    const room = new PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    for (const { scene, camera } of this.views.all) {
      scene.environment = room;
      // Compiling now avoids a stutter when a game first opens.
      this.renderer.compile(scene, camera);
    }
  }

  /** Trades looks for speed. False when nothing is left to give. */
  lighten(): boolean {
    if (this.quality === HEIGHTS.length - 1) return false;
    this.quality++;
    this.renderer.shadowMap.enabled = false;
    // Otherwise the last shadows stay on the ground.
    for (const { scene } of this.views.all) scene.traverse((o) => void (o instanceof Light && (o.castShadow = false)));
    return true;
  }

  dispose() {
    this.renderer.dispose();
  }

  render(clock: number) {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientHeight) return;
    const density = Math.min(devicePixelRatio, HEIGHTS[this.quality]! / clientHeight);
    const [w, h] = [Math.round(clientWidth * density), Math.round(clientHeight * density)];
    if (this.canvas.width !== w || this.canvas.height !== h) this.renderer.setSize(w, h, false);
    const { scene, camera, bend } = this.views.show(clock);
    BEND.value.copy(bend);
    this.renderer.render(scene, camera);
  }
}
