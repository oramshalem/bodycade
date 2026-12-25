import {
  BoxGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, Vector3,
} from 'three';
import { figure } from '../../figure';
import type { Ball, Goalie } from '../../games/goalie';
import type { Session } from '../../session';
import { clamp } from '../../stage';
import { Cast } from '../cast';
import { gradient, paintTexture, type Models } from '../models';
import { UNIT, coverAt, toWorld } from '../space';
import { View } from './view';

const KICK_Z = -34;
const SOLE = 0.135;

/** From inside the goal: the backs of the players, the field, and the balls coming in. */
export class GoalieView extends View {
  private cast: Cast;
  private field = new Group();
  private balls: Group[];
  private gold: MeshStandardMaterial;
  private white: MeshStandardMaterial;
  private clouds: Group[] = [];

  constructor(models: Models) {
    super(gradient('#4fb2f2', '#d8f1ff'));
    this.light(-6, 12, 9);
    this.cast = new Cast(models, this.scene, { back: true });
    this.balls = [0, 1].map(() => models.get('football'));
    const skin = (this.balls[0]!.children as Mesh[]).find((m) => (m.material as MeshStandardMaterial).name === 'white')!;
    this.white = skin.material as MeshStandardMaterial;
    this.gold = new MeshStandardMaterial({ color: '#ffc531', metalness: 0.7, roughness: 0.25, emissive: '#7a5200' });
    this.buildField(models);
    this.buildGoal();
    this.scene.add(...this.balls, this.field);
  }

  private buildField(models: Models) {
    // Two shades of mown grass.
    const stripes = paintTexture(1, 2, (_, v) => (v < 0.5 ? [72, 168, 78] : [88, 188, 92]));
    stripes.wrapS = stripes.wrapT = RepeatWrapping;
    stripes.repeat.set(1, 14);
    const grass = new Mesh(new PlaneGeometry(140, 90), new MeshStandardMaterial({ map: stripes, roughness: 1 }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.z = -35;
    grass.receiveShadow = true;
    this.field.add(grass);

    const paint = new MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
    const line = (x: number, z: number, w: number, d: number) => {
      const mesh = new Mesh(new BoxGeometry(w, 0.02, d), paint);
      mesh.position.set(x, 0.01, z);
      mesh.receiveShadow = true;
      this.field.add(mesh);
    };
    line(0, 1.2, 40, 0.15);
    line(0, -12, 22, 0.2);
    line(-11, -5.4, 0.18, 13.2);
    line(11, -5.4, 0.18, 13.2);
    line(0, -45, 70, 0.4);

    const post = (x: number, y: number, w: number, h: number) => {
      const mesh = new Mesh(new BoxGeometry(w, h, 0.25), paint);
      mesh.position.set(x, y, -62);
      this.field.add(mesh);
    };
    post(-5, 1.8, 0.3, 3.6);
    post(5, 1.8, 0.3, 3.6);
    post(0, 3.6, 10.3, 0.3);
    for (let i = 0; i < 17; i++) {
      const tree = models.get('tree');
      tree.scale.setScalar(3 + ((i * 7) % 4) * 0.5);
      tree.position.set(-44 + i * 5.5, -0.1, -68 - (i % 3) * 2);
      tree.rotation.y = i;
      this.field.add(tree);
    }
    for (let i = 0; i < 5; i++) {
      const cloud = models.get('cloud');
      cloud.scale.setScalar(5 + (i % 3));
      cloud.position.set(i * 15 - 30, 12 + (i % 2) * 4, -75);
      cloud.traverse((o) => (o.castShadow = false));
      this.clouds.push(cloud);
      this.scene.add(cloud);
    }
  }

  private buildGoal() {
    const paint = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
    const bar = (length: number, x: number, y: number, flat = false) => {
      const mesh = new Mesh(new CylinderGeometry(0.13, 0.13, length, 14), paint);
      mesh.position.set(x, y, 0.4);
      if (flat) mesh.rotation.z = Math.PI / 2;
      this.scene.add(mesh);
    };
    bar(9, -7.6, -0.2);
    bar(9, 7.6, -0.2);
    bar(15.4, 0, 4.25, true);
  }

  update(session: Session, clock: number) {
    this.clouds.forEach((c, i) => (c.position.x = ((i * 15 + clock * 0.4) % 75) - 37));
    if (session.screen === 'intro') return this.demo(session.elapsed);
    const { players } = session;
    this.cast.of(players.length).forEach((keeper, who) => keeper.pose(players[who]!.joints, players[who]!.torso));
    // The grass is where the closest one stands, and doesn't follow their jumps.
    const soles = players.flatMap(({ joints: { leftAnkle, rightAnkle }, torso, jumping }) =>
      leftAnkle && rightAnkle && !jumping ? [Math.max(leftAnkle.y, rightAnkle.y) + SOLE * torso] : []);
    if (soles.length === players.length) this.stand(toWorld({ x: 0, y: Math.max(...soles) }).y, 0.05);
    this.balls.forEach((_, i) => this.fly((session.game as Goalie).balls[i] ?? null, i));
  }

  private stand(y: number, ease = 1) {
    // Kept below the horizon even if the feet are hidden or very high.
    this.field.position.y = MathUtils.lerp(this.field.position.y, clamp(y, -4.4, -1.5), ease);
  }

  private demo(t: number) {
    const phase = t % 2;
    const side = t < 2 ? 1 : -1;
    const stretch = clamp((phase - 0.5) / 0.8, 0, 1);
    const arm: [number, number] = [20 + stretch * 75, 10 + stretch * 85];
    const joints = figure({
      x: 800 + side * stretch * 60, ground: 800, torso: 150, ...(side > 0 ? { right: arm } : { left: arm }),
    });
    this.cast.of(1)[0]!.pose(joints, 150);
    this.stand(toWorld({ x: 0, y: 800 }).y - SOLE * 1.5);
    const target = { x: 800 + side * 270, y: 340 };
    this.fly({ target, r: 52, t: phase, flight: 1.4, gold: false, result: phase > 1.4 ? 'saved' : null });
    this.fly(null, 1);
  }

  private fly(ball: Ball | null, index = 0) {
    const model = this.balls[index]!;
    model.visible = !!ball;
    if (!ball) return;
    const r = ball.r / UNIT;
    const to = toWorld(ball.target);
    // Kicked from right behind its target, so the child's own body doesn't hide it.
    const from = new Vector3(to.x * coverAt(KICK_Z), this.field.position.y + r, KICK_Z);
    const p = ball.t / ball.flight;
    const at = from.clone().lerp(to, Math.min(1, p));
    at.y += Math.sin(Math.min(1, p) * Math.PI) * 1.6;
    const after = Math.max(0, ball.t - ball.flight);
    if (ball.result === 'saved') {
      // Bounces back to the field.
      at.z -= after * 16;
      at.y += after * 5 - after * after * 7;
    } else if (p > 1) at.z += after * 14; // Into the net, past the camera.
    model.position.copy(at);
    model.rotation.set(ball.t * 7, ball.t * 3, 0);
    model.scale.setScalar(r);
    for (const mesh of model.children as Mesh[]) {
      if (mesh.material === this.white || mesh.material === this.gold) mesh.material = ball.gold ? this.gold : this.white;
    }
  }
}
