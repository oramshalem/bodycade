import { Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, MathUtils, SphereGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CARDS, HERO_CARD, type Session } from '../../session';
import { HeroFigure, dancing, heroPose } from '../hero';
import { gradient, type Models } from '../models';
import { UNIT, toWorld } from '../space';
import { View } from './view';

const DEPTH = 0.5;
const ICON_Y = 0.72;
const HERO_COLOR = '#e0578f';

interface Card {
  group: Group;
  face: MeshStandardMaterial;
  icon: Group;
}

export function bubbleMaterial(color: string) {
  return new MeshPhysicalMaterial({
    color, transparent: true, opacity: 0.6, roughness: 0.05, clearcoat: 1,
    iridescence: 0.35, iridescenceIOR: 1.5, emissive: color, emissiveIntensity: 0.3, depthWrite: false,
  });
}

/** The 3D object that stands for each game. About two units tall, centred. */
export function gameIcon(models: Models, id: string): Group {
  const icon = new Group();
  const add = (child: Group | Mesh, scale: number, x = 0, y = 0, z = 0) => {
    child.scale.setScalar(scale);
    child.position.set(x, y, z);
    icon.add(child);
  };
  if (id === 'bubbles') {
    const ball = new SphereGeometry(1, 32, 24);
    add(new Mesh(ball, bubbleMaterial('#8fe3ff')), 0.85, -0.2, 0.1);
    add(new Mesh(ball, bubbleMaterial('#ffa6d6')), 0.45, 0.75, 0.75, 0.4);
    add(new Mesh(ball, bubbleMaterial('#fff0a0')), 0.38, 0.8, -0.55, 0.5);
  } else if (id === 'trains') {
    const train = models.get('train', { paint: '#ffb52e' });
    train.rotation.y = -0.5;
    add(train, 0.5, -0.45, -0.85);
  } else if (id === 'dino') add(models.get('dino'), 0.68, 0, -1.1);
  else if (id === 'space') {
    add(models.get('planet', { paint: '#ff8a5c' }), 0.62, 0.1, 0);
    const rocket = models.get('rocket', { paint: '#5ad1ff' });
    rocket.rotation.z = -0.6;
    add(rocket, 0.95, -0.7, 0.45, 0.7);
  } else if (id === 'lava') add(models.get('volcano'), 1.25, 0, -0.95);
  else if (id === 'goalie') add(models.get('football'), 1);
  else add(models.get('monkey'), 2.1);
  return icon;
}

export class LobbyView extends View {
  private cards: Card[];
  private stars: Group[] = [];
  private hero: HeroFigure;

  constructor(models: Models, session: Session) {
    super(gradient('#1b1f52', '#5b3a9e'));
    this.light(-4, 7, 12);
    this.hero = new HeroFigure(models, false);
    this.hero.scale.setScalar(0.72);
    this.hero.position.y = -1.1;
    this.cards = CARDS.map((r, i) => {
      const game = session.games[i];
      const group = new Group();
      group.position.copy(toWorld({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, -DEPTH / 2));
      const face = new MeshStandardMaterial({ color: game?.color ?? HERO_COLOR, roughness: 0.45 });
      const box = new Mesh(new RoundedBoxGeometry(r.w / UNIT, r.h / UNIT, DEPTH, 6, 0.24), face);
      box.receiveShadow = true;
      const icon = new Group().add(game ? gameIcon(models, game.id) : this.hero);
      icon.position.set(0, ICON_Y, 1);
      icon.scale.setScalar(0.82);
      group.add(box, icon);
      this.scene.add(group);
      return { group, face, icon };
    });
    for (let i = 0; i < 14; i++) {
      const star = models.get('star');
      star.scale.setScalar(0.18 + (i % 4) * 0.07);
      star.position.set(((i * 5.3) % 24) - 12, ((i * 3.7) % 13) - 6.5, -5 - (i % 3) * 2);
      this.stars.push(star);
      this.scene.add(star);
    }
  }

  update(session: Session, clock: number) {
    const { cursor } = session.player;
    this.cards.forEach(({ group, face, icon }, i) => {
      const game = session.games[i];
      const locked = !!game && session.locked(game);
      const active = session.hover === i && !locked;
      const ease = (from: number, to: number) => MathUtils.lerp(from, to, 0.15);
      const r = CARDS[i]!;
      // Leans towards the hand, like a real card would.
      const [dx, dy] = active && cursor
        ? [(cursor.x - r.x) / r.w - 0.5, (cursor.y - r.y) / r.h - 0.5]
        : [0, 0];
      group.position.z = ease(group.position.z, active ? 0.75 : -DEPTH / 2);
      group.rotation.y = ease(group.rotation.y, dx * 0.35);
      group.rotation.x = ease(group.rotation.x, dy * 0.35);
      face.color.set(locked ? '#565b70' : (game?.color ?? HERO_COLOR));
      icon.visible = !locked;
      const swing = active ? 5 : 1.2;
      icon.rotation.y = game?.id === 'goalie' ? clock * (active ? 3 : 0.7) : Math.sin(clock * swing) * 0.35;
      icon.position.y = ICON_Y + Math.abs(Math.sin(clock * swing)) * (active ? 0.22 : 0.05);
    });
    this.hero.show(session.hero, session.hover === HERO_CARD ? dancing(clock) : heroPose({ right: [140, 165 + Math.sin(clock * 6) * 20] }));
    this.stars.forEach((star, i) => (star.rotation.y = clock * 0.5 + i));
  }
}
