import type { Scene } from 'three';
import { PLAYER_COLORS } from '../players';
import { Character, type Look } from './character';
import type { Models } from './models';

/** The kids who move like the players: one in the usual shirt, or two in their own colours. */
export class Cast {
  private readonly groups: Character[][];

  constructor(models: Models, scene: Scene, look: Partial<Look> = {}) {
    const kid = (colors: Partial<Look> = {}) => new Character(models, { head: 'kid', ...look, ...colors });
    this.groups = [[kid()], PLAYER_COLORS.map((shirt) => kid({ shirt }))];
    scene.add(...this.groups.flat());
  }

  /** Those who are on for this many players. */
  of(players: number): Character[] {
    this.groups.forEach((group, i) => group.forEach((c) => (c.visible = i === players - 1)));
    return this.groups[players - 1]!;
  }

  hide() {
    for (const character of this.groups.flat()) character.visible = false;
  }
}
