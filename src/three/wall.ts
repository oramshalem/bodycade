import {
  DataTexture, Group, LinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, RGBAFormat, SRGBColorSpace,
} from 'three';
import { LIMBS, trunk } from '../figure';
import { SPOT } from '../games/spot';
import { bodyOf, type Shape } from '../games/walls';
import { distance, distanceToSegment, middle, type Point } from '../stage';

/** Stage pixels covered by one wall, and for each pixel of its picture. */
export const WALL = { w: 740, top: 90, h: SPOT.ground - 90 + 20 };
const STEP = 4;
const RIM = 0.09;
const LAYERS = 5;
const DEPTH = 0.5;

/** How far a point is from the body in the hole, in torsos. Negative inside the hole. */
function outside(shape: Shape): (p: Point) => number {
  const { torso } = SPOT;
  const joints = bodyOf(shape, 0);
  const { shoulders, hips } = trunk(joints)!;
  return (p) =>
    Math.min(
      distance(p, joints.head) / torso - 0.56,
      distanceToSegment(p, shoulders, hips) / torso - 0.5,
      distanceToSegment(p, hips, middle(joints.leftAnkle, joints.rightAnkle)) / torso - 0.34,
      ...LIMBS.map(([a, b]) => distanceToSegment(p, joints[a], joints[b]) / torso - 0.24),
    );
}

/** One picture from the same distances. `paint` gives the light and how solid a pixel is, 0 to 255. */
function picture(distances: Float32Array, w: number, paint: (d: number, x: number, y: number) => [light: number, solid: number]) {
  const h = distances.length / w;
  const data = new Uint8Array(distances.length * 4);
  distances.forEach((d, i) => {
    const [light, solid] = paint(d, i % w, Math.floor(i / w));
    data.set([light, light, light, Math.min(255, Math.max(0, solid))], i * 4);
  });
  const texture = new DataTexture(data, w, h, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The bricks and the rim of a hole. Takes a moment, so walls of one shape share them. */
export function wallPictures(shape: Shape) {
  const [w, h] = [WALL.w / STEP, Math.round(WALL.h / STEP)];
  const hole = outside(shape);
  // Rows of a texture start at the bottom.
  const distances = Float32Array.from({ length: w * h }, (_, i) =>
    hole({ x: (i % w) * STEP - WALL.w / 2, y: SPOT.ground + 20 - Math.floor(i / w) * STEP }));
  // Half solid exactly at the edge, so that the edge is smooth.
  const edge = (d: number) => 128 + d * 1500;
  const bricks = picture(distances, w, (d, x, y) => {
    const row = Math.floor(y / 14);
    const gap = y % 14 < 1.5 || (x + (row % 2) * 14) % 28 < 1.5;
    return [gap ? 185 : 235 + ((row * 7 + Math.floor((x + (row % 2) * 14) / 28) * 5) % 4) * 6, edge(d)];
  });
  const rim = picture(distances, w, (d) => [255, Math.min(edge(d), edge(RIM - d))]);
  return { bricks, rim };
}

/** A toy brick wall with a hole in the shape of a body. Its origin is at the ground in the middle. */
export class ShapeWall extends Group {
  private rim: MeshStandardMaterial;
  private materials: MeshStandardMaterial[];

  constructor({ bricks, rim }: ReturnType<typeof wallPictures>, color: string) {
    super();
    const plane = new PlaneGeometry(WALL.w / 100, WALL.h / 100);
    const make = (map: DataTexture, tint: string, z: number) => {
      const material = new MeshStandardMaterial({ map, color: tint, roughness: 0.7, transparent: true, alphaTest: 0.5 });
      const mesh = new Mesh(plane, material);
      mesh.position.set(0, WALL.h / 200 - 0.2, z);
      this.add(mesh);
      return material;
    };
    const dark = `#${color.slice(1).replace(/../g, (c) => Math.round(parseInt(c, 16) * 0.55).toString(16).padStart(2, '0'))}`;
    this.materials = Array.from({ length: LAYERS }, (_, i) => make(bricks, dark, (-DEPTH * (LAYERS - i)) / LAYERS));
    this.materials.push(make(bricks, color, 0));
    this.rim = make(rim, '#ffffff', 0.03);
    this.rim.emissiveIntensity = 0.6;
    this.materials.push(this.rim);
  }

  /** `solid` is from 1 to 0. */
  show(fits: boolean, solid = 1) {
    this.rim.color.set(fits ? '#7ee04a' : '#ffffff');
    this.rim.emissive.set(fits ? '#4fbf1e' : '#555555');
    for (const material of this.materials) {
      material.opacity = solid;
      material.alphaTest = 0.5 * solid;
    }
  }
}
