import { CylinderGeometry, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { LIMBS, trunk, type JointName, type Joints } from '../figure';
import type { Colors, HeadName, Models } from './models';
import { UNIT, toWorld } from './space';

const TUBE = new CylinderGeometry(1, 1, 1, 14);
const KNOB = new SphereGeometry(1, 14, 10);
const UP = new Vector3(0, 1, 0);

/** Usual lengths in torsos. A limb that looks shorter is pointing forward. */
const LENGTH: Partial<Record<JointName, number>> = {
  leftElbow: 0.6, rightElbow: 0.6, leftWrist: 0.55, rightWrist: 0.55, leftKnee: 0.68, rightKnee: 0.68,
};

const RADIUS: Partial<Record<JointName, number>> = {
  leftElbow: 0.1, rightElbow: 0.1, leftWrist: 0.085, rightWrist: 0.085,
  leftKnee: 0.15, rightKnee: 0.15, leftAnkle: 0.105, rightAnkle: 0.105,
};

interface Limb {
  from: JointName;
  to: JointName;
  tube: Mesh;
  knob: Mesh;
  radius: number;
}

export interface Look extends Colors {
  head: HeadName;
  /** True to see the back, like a keeper from inside the goal. */
  back?: boolean;
}

/** A 3D body that follows flat stage joints. */
export class Character extends Group {
  private torso: Group;
  private head: Group;
  private hands: Record<'left' | 'right', Group>;
  private shoes: Record<'left' | 'right', Group>;
  private limbs: Limb[];
  private forward: number;
  private depth = new Map<JointName, number>();

  constructor(models: Models, { head, back = false, ...colors }: Look) {
    super();
    this.forward = back ? -1 : 1;
    const { shirt = '#ffcf5a', pants = '#34406b', skin = '#f3bf96' } = colors;
    const [sleeve, shorts, bare] = [shirt, pants, skin].map((color) => new MeshStandardMaterial({ color, roughness: 0.6 }));
    this.torso = models.get('torso', colors);
    this.head = models.get(head, colors);
    this.hands = { left: models.get('hand', colors), right: models.get('hand', colors) };
    this.shoes = { left: models.get('shoe'), right: models.get('shoe') };
    this.limbs = LIMBS.map(([from, to]) => {
      const material = to.endsWith('Elbow') ? sleeve : to.endsWith('Knee') ? shorts : bare;
      const [tube, knob] = [new Mesh(TUBE, material), new Mesh(KNOB, material)];
      tube.castShadow = knob.castShadow = true;
      this.add(tube, knob);
      return { from, to, tube, knob, radius: RADIUS[to]! };
    });
    this.add(this.torso, this.head, this.hands.left, this.hands.right, this.shoes.left, this.shoes.right);
  }

  /** `torso` is the standing length in stage pixels, which keeps sizes steady. */
  pose(joints: Joints, torso: number) {
    const body = trunk(joints);
    this.visible = !!body && body.length > 1;
    if (!body || !this.visible) return;
    const size = torso / UNIT;
    const hips = toWorld(body.hips);
    const shoulders = toWorld(body.shoulders);
    const up = shoulders.clone().sub(hips);
    const length = up.length();
    up.divideScalar(length);

    // The front of every part looks along `ahead`, `side` completes the frame.
    const ahead = new Vector3(0, 0, this.forward);
    const side = up.clone().cross(ahead).normalize();
    const frame = new Matrix4().makeBasis(side, up, ahead);
    this.torso.position.copy(hips);
    this.torso.quaternion.setFromRotationMatrix(frame);
    this.torso.scale.set(size, length, size);

    this.head.position.copy(joints.head ? toWorld(joints.head) : shoulders.clone().addScaledVector(up, 0.55 * size));
    this.head.position.z = 0.04 * size * this.forward;
    this.head.quaternion.copy(this.torso.quaternion);
    this.head.scale.setScalar(size * 1.05);

    const at = this.bend(joints, size);
    for (const limb of this.limbs) {
      const [a, b] = [at.get(limb.from), at.get(limb.to)];
      limb.tube.visible = limb.knob.visible = !!a && !!b;
      if (!a || !b) continue;
      const along = b.clone().sub(a);
      const reach = Math.max(1e-3, along.length());
      const radius = limb.radius * size;
      limb.tube.position.copy(a).addScaledVector(along, 0.5);
      limb.tube.quaternion.setFromUnitVectors(UP, along.divideScalar(reach));
      limb.tube.scale.set(radius, reach, radius);
      // Rounds off the shoulder and the hip as well as the elbow and the knee.
      limb.knob.position.copy(a);
      limb.knob.scale.setScalar(radius * 1.04);
    }
    this.end('left', at, size);
    this.end('right', at, size);
  }

  /** Adds depth to the flat joints: what a limb lacks in length goes forward. */
  private bend(joints: Joints, size: number): Map<JointName, Vector3> {
    const at = new Map<JointName, Vector3>();
    for (const [name, p] of Object.entries(joints) as [JointName, NonNullable<Joints[JointName]>][]) {
      at.set(name, toWorld(p));
    }
    for (const { from, to } of this.limbs) {
      const [a, b] = [at.get(from), at.get(to)];
      const full = LENGTH[to];
      if (!a || !b || !full) continue;
      // The margin keeps nearly straight limbs from shaking back and forth.
      const flat = Math.hypot(a.x - b.x, a.y - b.y) / size;
      const missing = Math.sqrt(Math.max(0, (full * 0.88) ** 2 - flat ** 2));
      const depth = MathUtils.lerp(this.depth.get(to) ?? missing, missing, 0.25);
      this.depth.set(to, depth);
      b.z = a.z + depth * size * this.forward;
    }
    return at;
  }

  private end(which: 'left' | 'right', at: Map<JointName, Vector3>, size: number) {
    const [elbow, wrist, ankle] = [at.get(`${which}Elbow`), at.get(`${which}Wrist`), at.get(`${which}Ankle`)];
    const [hand, shoe] = [this.hands[which], this.shoes[which]];
    hand.visible = !!wrist;
    shoe.visible = !!ankle;
    if (wrist) {
      const along = elbow ? wrist.clone().sub(elbow).normalize() : UP;
      hand.position.copy(wrist).addScaledVector(along, 0.1 * size);
      hand.quaternion.setFromUnitVectors(UP, along);
      // Thumbs point in.
      hand.scale.set(which === 'left' ? size : -size, size, size);
    }
    if (ankle) {
      shoe.position.copy(ankle);
      shoe.rotation.y = this.forward > 0 ? 0 : Math.PI;
      shoe.scale.setScalar(size);
    }
  }
}
