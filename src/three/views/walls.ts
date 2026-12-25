import { Fog, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from 'three';
import { figure, moved } from '../../figure';
import { SPOT, toSpot } from '../../games/spot';
import { LEAVE, bodyOf, wallSpot, type Shape, type Wall, type Walls } from '../../games/walls';
import type { Session } from '../../session';
import { Cast } from '../cast';
import { gradient, paintTexture, type Models } from '../models';
import { toWorld } from '../space';
import { ShapeWall, wallPictures } from '../wall';
import { View } from './view';

/** World units a second. */
const SPEED = 9;
const COLORS = ['#ff7a5c', '#5a8cff', '#ffc531', '#b46ae8', '#3fc48a'];
const DEMO: Shape[] = [
  { arms: { left: [90, 90], right: [90, 90] }, duck: false, side: 0 },
  { arms: { left: [165, 175], right: [165, 175] }, duck: false, side: 0 },
];

/** Walls slide towards the players, who are seen from behind. */
export class WallsView extends View {
  private cast: Cast;
  /** Built when first needed, and kept. */
  private built = new Map<string, ShapeWall[]>();

  constructor(models: Models) {
    super(gradient('#231a5e', '#ff9ec4'));
    this.scene.fog = new Fog('#e08fc0', 22, 60);
    // From above, or the players would hide the hole while it is far.
    this.camera.position.set(0, 5.5, 13);
    this.camera.lookAt(0, -0.3, -4);
    this.light(-5, 10, 12);
    this.cast = new Cast(models, this.scene, { back: true });
    const tiles = paintTexture(64, 64, (u, v) => ((u < 0.5) === v < 0.5 ? [92, 74, 170] : [108, 90, 190]));
    tiles.repeat.set(20, 20);
    const floor = new Mesh(new PlaneGeometry(80, 80), new MeshStandardMaterial({ map: tiles, roughness: 0.6 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, this.ground, -30);
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  private get ground() {
    return toWorld({ x: 0, y: SPOT.ground }).y - 0.21;
  }

  update(session: Session) {
    for (const wall of [...this.built.values()].flat()) wall.visible = false;
    if (session.screen === 'intro') return this.demo(session.elapsed);
    const game = session.game as Walls;
    const { players } = session;
    this.cast.of(players.length).forEach((kid, who) => {
      const player = players[who]!;
      const place = toSpot(player, game.x(player, who));
      kid.visible = !!place;
      if (place) kid.pose(moved(player.joints, place), SPOT.torso);
    });
    if (game.wall) players.forEach((_, who) => this.show(game.wall!, who, players.length, game.time));
  }

  private demo(t: number) {
    const shape = DEMO[t < 2 ? 0 : 1]!;
    const phase = t % 2;
    const fit = phase > 0.6 && phase < 1.8;
    const body = fit ? bodyOf(shape, 800) : figure({ x: 800, ...SPOT });
    this.cast.of(1)[0]!.pose(body, SPOT.torso);
    this.show({ shape, at: 1.3, results: [phase > 1.3 ? 'through' : null], fits: [fit] }, 0, 1, phase);
  }

  private show({ shape, at, results, fits }: Wall, who: number, players: number, time: number) {
    const wall = this.wall(shape, who);
    const after = time - at;
    if (after > LEAVE) return;
    wall.visible = true;
    const hit = results[who] === 'hit';
    const z = after * SPEED;
    const { x } = toWorld({ x: wallSpot(who, players), y: 0 });
    // Comes straight at its player, instead of out of the middle of the screen.
    wall.position.set(x * (this.away(z) / this.away(0)), this.ground, z);
    wall.rotation.x = 0;
    if (hit) {
      // Falls over backwards, away from whoever it met.
      wall.position.z = -Math.min(1, after * 4) * 1.2;
      wall.rotation.x = -Math.min(Math.PI / 2, after * 4);
    }
    wall.show(fits[who]! || results[who] === 'through', after < 0.1 || hit ? 1 : Math.max(0, 1 - (after - 0.1) / 0.35));
  }

  /** How far from the camera something in the middle is. */
  private away(z: number) {
    const { position } = this.camera;
    return new Vector3(0, 0, z).sub(position).dot(this.camera.getWorldDirection(new Vector3()));
  }

  private wall(shape: Shape, who: number) {
    const key = JSON.stringify(shape);
    let walls = this.built.get(key);
    if (!walls) {
      const pictures = wallPictures(shape);
      const color = this.built.size;
      walls = [0, 1].map((i) => new ShapeWall(pictures, COLORS[(color + i * 2) % COLORS.length]!));
      this.built.set(key, walls);
      this.scene.add(...walls);
    }
    return walls[who]!;
  }
}
