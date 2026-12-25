import { Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, MathUtils, SphereGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { lobbyCards, type Card } from '../../lobby';
import type { Shape } from '../../games/walls';
import { PLAYER_COLORS } from '../../players';
import type { Session } from '../../session';
import { HeroFigure, dancing, heroPose } from '../hero';
import { gradient, type Models } from '../models';
import { UNIT, coverAt, toWorld } from '../space';
import { ShapeWall, wallPictures } from '../wall';
import { View } from './view';

const DEPTH = 0.5;
const ICON_Y = 0.72;
const HERO_COLOR = '#e0578f';
const PLAYERS_COLOR = '#0f9f9a';
const ARROW_COLOR = '#4760c9';

interface CardModel {
  group: Group;
  box: Mesh;
  /** Built for this width. */
  w: number;
  face: MeshStandardMaterial;
  icon: Group;
  color: string;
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
  else if (id === 'copycat') add(models.get('monkey'), 2.1);
  else if (id === 'moles') {
    add(models.get('burrow'), 0.95);
    add(models.get('mole'), 1.7, 0, -0.05, 0.4);
  } else if (id === 'walls') add(new ShapeWall(wallPictures(ICON_SHAPE), '#ffc531'), 0.3, 0, -1);
  else {
    const halves = [-1, 1].map((side) => {
      const half = models.get('watermelon');
      half.rotation.set(0, side < 0 ? -0.75 : Math.PI + 0.75, side * -0.25);
      return half;
    });
    add(halves[0]!, 0.75, -0.55, -0.1);
    add(halves[1]!, 0.75, 0.55, 0.15, -0.2);
  }
  return icon;
}

const ICON_SHAPE: Shape = { arms: { left: [130, 130], right: [130, 130] }, duck: false, side: 0 };

export class LobbyView extends View {
  private cards = new Map<Card['id'], CardModel>();
  private stars: Group[] = [];
  private hero: HeroFigure;
  private crowds: Group[];

  constructor(models: Models, session: Session) {
    super(gradient('#1b1f52', '#5b3a9e'));
    this.light(-4, 7, 12);
    this.hero = new HeroFigure(models, false);
    this.hero.scale.setScalar(0.72);
    this.hero.position.y = -1.1;
    this.crowds = [1, 2].map((count) => kids(models, count));
    const everything = lobbyCards(session.games, 0, true);
    const { w, h } = everything[0]!;
    for (const game of session.games) this.add(game.id, game.color, w, h, gameIcon(models, game.id));
    this.add('hero', HERO_COLOR, w, h, this.hero);
    this.add('players', PLAYERS_COLOR, w, h, ...this.crowds);
    const arrow = everything.find((c) => c.id === 'next')!;
    for (const id of ['previous', 'next'] as const) this.add(id, ARROW_COLOR, arrow.w, arrow.h);
    for (let i = 0; i < 14; i++) {
      const star = models.get('star');
      star.scale.setScalar(0.18 + (i % 4) * 0.07);
      star.position.set(((i * 5.3) % 24) - 12, ((i * 3.7) % 13) - 6.5, -5 - (i % 3) * 2);
      this.stars.push(star);
      this.scene.add(star);
    }
  }

  private add(id: Card['id'], color: string, w: number, h: number, ...icons: Group[]) {
    const group = new Group();
    group.position.z = -DEPTH / 2;
    const face = new MeshStandardMaterial({ color, roughness: 0.45 });
    const box = new Mesh(new RoundedBoxGeometry(w / UNIT, h / UNIT, DEPTH, 6, 0.24), face);
    box.receiveShadow = true;
    const icon = new Group();
    if (icons.length) icon.add(...icons);
    icon.position.set(0, ICON_Y, 1);
    icon.scale.setScalar(0.82);
    group.add(box, icon);
    this.scene.add(group);
    this.cards.set(id, { group, box, w, face, icon, color });
  }

  update(session: Session, clock: number) {
    const { cursor } = session.players[session.pointer] ?? session.player;
    const shown = new Map(session.cards.map((card, i) => [card.id, { card, i }]));
    for (const [id, { group, box, w, face, icon, color }] of this.cards) {
      const place = shown.get(id);
      group.visible = !!place;
      if (!place) continue;
      const { card: r, i } = place;
      box.scale.x = r.w / w;
      const locked = !!r.game && session.locked(r.game);
      const active = session.hover === i && !locked;
      const ease = (from: number, to: number) => MathUtils.lerp(from, to, 0.15);
      // Leans towards the hand, like a real card would.
      const [dx, dy] = active && cursor
        ? [(cursor.x - r.x) / r.w - 0.5, (cursor.y - r.y) / r.h - 0.5]
        : [0, 0];
      const at = toWorld({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, ease(group.position.z, active ? 0.75 : -DEPTH / 2));
      group.position.copy(at);
      group.rotation.y = ease(group.rotation.y, dx * 0.35);
      group.rotation.x = ease(group.rotation.x, dy * 0.35);
      face.color.set(locked ? '#565b70' : color);
      icon.visible = !locked;
      // Closer than the card, so without this it would drift to the edge of the screen.
      icon.position.x = at.x * (coverAt(1) - 1);
      const swing = active ? 5 : 1.2;
      icon.rotation.y = id === 'goalie' ? clock * (active ? 3 : 0.7) : Math.sin(clock * swing) * 0.35;
      icon.position.y = ICON_Y + Math.abs(Math.sin(clock * swing)) * (active ? 0.22 : 0.05);
    }
    const changing = session.hover === shown.get('hero')?.i;
    this.hero.show(session.hero, changing ? dancing(clock) : heroPose({ right: [140, 165 + Math.sin(clock * 6) * 20] }));
    // Shows how many would play after choosing the card.
    this.crowds.forEach((crowd, i) => (crowd.visible = i !== session.players.length - 1));
    this.stars.forEach((star, i) => (star.rotation.y = clock * 0.5 + i));
  }
}

/** One kid, or two side by side. */
function kids(models: Models, count: number) {
  const group = new Group();
  for (let i = 0; i < count; i++) {
    const kid = new HeroFigure(models, false);
    kid.show({ head: 'kid', price: 0, colors: count > 1 ? { shirt: PLAYER_COLORS[i]! } : {} }, heroPose());
    kid.scale.setScalar(0.66);
    kid.position.set((i - (count - 1) / 2) * 1.25, -1, 0);
    group.add(kid);
  }
  return group;
}
