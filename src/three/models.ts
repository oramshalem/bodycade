import {
  Color, DataTexture, Group, InstancedMesh, LinearFilter, Mesh, MeshStandardMaterial, RGBAFormat,
  RepeatWrapping, SRGBColorSpace, type Material, type Matrix4,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bendable } from './bend';

/** Objects in public/models/art.glb, built by art/build.py. */
export type ModelName =
  | HeadName | 'torso' | 'hand' | 'shoe' | 'football' | 'rock' | 'spike' | 'branch' | 'bridge'
  | 'volcano' | 'trophy' | 'star' | 'tree' | 'cloud'
  | 'train' | 'ramp' | 'barrier' | 'gate' | 'rails' | 'tower' | 'flats' | 'shop' | 'lamp' | 'finishline'
  | 'coin' | 'magnet' | 'shield' | 'rocket' | 'dino' | 'log' | 'vines' | 'stonewall' | 'boulders' | 'meteor'
  | 'palm' | 'fern' | 'trail' | 'planet' | 'mole' | 'burrow'
  | 'watermelon' | 'orange' | 'kiwi' | 'apple' | 'plum';
export type HeadName =
  | 'kid' | 'monkey' | 'penguin' | 'rabbit' | 'bear' | 'lion' | 'panda' | 'duck' | 'flamingo';

/** New colours for materials, by their name in art/build.py. */
export type Colors = Partial<Record<'shirt' | 'pants' | 'skin' | 'paint', string>>;

export class Models {
  private recolored = new Map<string, MeshStandardMaterial>();

  private constructor(private scene: Group) {
    scene.traverse((o) => o instanceof Mesh && bendable(o.material as Material));
  }

  static async load(url: string): Promise<Models> {
    const response = await fetch(url);
    // The dev server answers a missing file with index.html and status 200.
    if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
      throw new Error(`missing file: ${url}`);
    }
    return Models.parse(await response.arrayBuffer());
  }

  static async parse(data: ArrayBuffer): Promise<Models> {
    return new Models((await new GLTFLoader().parseAsync(data, '')).scene);
  }

  private meshes(name: ModelName): Mesh[] {
    const found: Mesh[] = [];
    this.scene.getObjectByName(name)?.traverse((o) => o instanceof Mesh && found.push(o));
    if (!found.length) throw new Error(`no such model: ${name}`);
    return found;
  }

  /** A copy that shares geometry and materials with the others. */
  get(name: ModelName, colors: Colors = {}): Group {
    const group = new Group();
    for (const source of this.meshes(name)) {
      const mesh = new Mesh(source.geometry, this.color(source.material as Material, colors));
      mesh.castShadow = true;
      group.add(mesh);
    }
    return group;
  }

  private color(material: Material, colors: Colors): Material {
    const color = colors[material.name as keyof Colors];
    if (!color) return material;
    const key = `${material.name} ${color}`;
    let own = this.recolored.get(key);
    if (!own) {
      own = bendable((material as MeshStandardMaterial).clone());
      own.color = new Color(color);
      this.recolored.set(key, own);
    }
    return own;
  }

  /** Light in windows and lamps, from 0 to 1. */
  lamps(strength: number) {
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh) || o.material.name !== 'window') return;
      o.material.emissive.copy(o.material.color);
      o.material.emissiveIntensity = strength;
    });
  }

  /** Many copies in one draw call per material. */
  many(name: ModelName, count: number): Crowd {
    return new Crowd(this.meshes(name), count);
  }
}

export class Crowd extends Group {
  private parts: InstancedMesh[];

  constructor(sources: Mesh[], readonly count: number) {
    super();
    this.parts = sources.map((source) => {
      const mesh = new InstancedMesh(source.geometry, source.material, count);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // Copies move, the bounds don't.
      return mesh;
    });
    this.add(...this.parts);
  }

  place(index: number, matrix: Matrix4) {
    for (const part of this.parts) {
      part.setMatrixAt(index, matrix);
      part.instanceMatrix.needsUpdate = true;
    }
  }
}

/** A texture computed per pixel. `paint` returns red, green and blue, 0 to 255. */
export function paintTexture(w: number, h: number, paint: (u: number, v: number) => [number, number, number]) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) data.set([...paint(x / w, y / h), 255], (y * w + x) * 4);
  }
  const texture = new DataTexture(data, w, h, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** A plain sky, from the horizon colour up. */
export function gradient(top: string, bottom: string) {
  const [a, b] = [new Color(bottom), new Color(top)];
  const mixed = new Color();
  return paintTexture(2, 256, (_, v) => {
    mixed.lerpColors(a, b, v).convertLinearToSRGB();
    return [mixed.r * 255, mixed.g * 255, mixed.b * 255];
  });
}
