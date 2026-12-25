import { Group } from 'three';
import { LevelGame } from '../../games/level';
import type { Hero } from '../../heroes';
import { PLAYER_COLORS } from '../../players';
import type { Session } from '../../session';
import { HeroFigure, dancing, heroPose } from '../hero';
import { gradient, type Models } from '../models';
import { toWorld } from '../space';
import { gameIcon } from './lobby';
import { View } from './view';

const KIDS: Hero[] = PLAYER_COLORS.map((shirt) => ({ head: 'kid', price: 0, colors: { shirt } }));

/** Next to the score: the hero after a level, a trophy for a record, or the game's own icon. Or two players, and the winner dances. */
export class EndView extends View {
  private trophy = new Group();
  private hero: HeroFigure;
  private pair: HeroFigure[];
  private icons = new Map<string, Group>();

  constructor(models: Models, session: Session) {
    super(gradient('#1b1f52', '#2f8f8a'));
    this.light(-4, 7, 12);
    const at = toWorld({ x: 1010, y: 225 }, 1);
    const cup = models.get('trophy');
    cup.scale.setScalar(1.7);
    cup.position.y = -0.95;
    this.trophy.add(cup);
    this.trophy.position.copy(at);
    this.hero = new HeroFigure(models, false);
    this.hero.position.copy(toWorld({ x: 260, y: 535 }, 1));
    this.pair = PLAYER_COLORS.map((_, who) => {
      const kid = new HeroFigure(models, false);
      kid.position.copy(toWorld({ x: who ? 1350 : 250, y: 540 }, 1));
      return kid;
    });
    this.scene.add(this.trophy, this.hero, ...this.pair);
    for (const { id } of session.games) {
      const icon = gameIcon(models, id);
      icon.position.copy(at);
      this.icons.set(id, icon);
      this.scene.add(icon);
    }
  }

  update({ record, game, elapsed, hero, won, winner, players }: Session, clock: number) {
    const two = players.length > 1;
    const pop = Math.min(1, elapsed * 2);
    const levels = game instanceof LevelGame;
    this.hero.visible = levels;
    this.hero.show(hero, won ? dancing(clock) : heroPose({ left: [40, -60], right: [40, -60], crouch: 0.1 }));
    this.pair.forEach((kid, who) => {
      kid.visible = two;
      kid.show(KIDS[who]!, winner === who || winner === null ? dancing(clock) : heroPose({ right: [140, 165 + Math.sin(clock * 6) * 20] }));
    });
    this.trophy.visible = record && !levels;
    this.trophy.rotation.y = clock * 1.5;
    this.trophy.scale.setScalar(pop);
    for (const [id, icon] of this.icons) {
      icon.visible = !two && !record && !levels && id === game?.id;
      icon.rotation.y = Math.sin(clock * 2) * 0.5;
      icon.scale.setScalar(pop);
    }
  }
}
