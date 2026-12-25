import type { Group, Object3D, Scene } from 'three';
import type { ModelName, Models } from './models';

/** Reuses models for things that come and go. Call `begin`, `take` for each one, then `end`. */
export class Pool {
  private groups = new Map<string, Group[]>();
  private used = new Map<string, number>();

  constructor(private scene: Scene, private models: Models) {}

  begin() {
    this.used.clear();
  }

  take(name: ModelName, paint?: string): Object3D {
    const key = `${name} ${paint}`;
    const groups = this.groups.get(key) ?? [];
    this.groups.set(key, groups);
    const index = this.used.get(key) ?? 0;
    this.used.set(key, index + 1);
    if (!groups[index]) {
      groups[index] = this.models.get(name, paint ? { paint } : {});
      this.scene.add(groups[index]);
    }
    const group = groups[index];
    group.visible = true;
    group.rotation.set(0, 0, 0);
    group.scale.setScalar(1);
    return group;
  }

  end() {
    for (const [key, groups] of this.groups) {
      const used = this.used.get(key) ?? 0;
      groups.forEach((group, i) => (group.visible = i < used));
    }
  }
}
