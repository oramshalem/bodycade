import { Color, Fog, HemisphereLight, MathUtils, Matrix4, Quaternion, Vector3, type Texture } from 'three';
import type { LevelGame } from '../../games/level';
import type { Coin, Prize, Run } from '../../games/run';
import type { Session } from '../../session';
import { HeroFigure } from '../hero';
import { gradient, type Crowd, type ModelName, type Models } from '../models';
import { Pool } from '../pool';
import { View } from './view';

/** Light and colours. Each level uses the next one. */
export interface Theme {
  sky: [top: string, bottom: string];
  ground: string;
  /** 0 is night and 1 is noon. */
  day: number;
}

const COINS = 70;
const FOV = 56;
const PRIZE_MODELS: Record<Prize['power'], ModelName> = { magnet: 'magnet', shield: 'shield', double: 'star', rocket: 'rocket' };

/** What all level games look like: a hero from behind, and a world that comes closer. */
export abstract class LevelView<R extends Run<unknown>> extends View {
  protected hero: HeroFigure;
  protected pool: Pool;
  private coins: Crowd;
  private skies: Texture[];
  private theme: Theme | null = null;
  private soft = new HemisphereLight('#ffffff', '#8a7a60', 0.6);
  protected fog = new Fog('#ffffff', 30, 85);

  protected constructor(protected models: Models, private themes: Theme[]) {
    super();
    this.skies = themes.map(({ sky }) => gradient(...sky));
    this.camera.fov = FOV;
    this.light(-6, 14, 9, 2.4);
    this.scene.fog = this.fog;
    this.hero = new HeroFigure(models, true);
    this.pool = new Pool(this.scene, models);
    this.coins = models.many('coin', COINS);
    this.scene.add(this.soft, this.hero, this.coins);
    this.wear(themes[0]!);
  }

  update(session: Session, clock: number) {
    const game = session.game as unknown as LevelGame<unknown, R>;
    this.wear(this.themes[(game.level - 1) % this.themes.length]!);
    // The real level waits behind the countdown.
    const run = session.screen === 'intro' && session.countdown === null ? game.trial : game.run;
    this.pool.begin();
    this.showCoins(run, clock);
    this.show(run, session, clock);
    this.pool.end();
    this.shake(run);
  }

  protected abstract show(run: R, session: Session, clock: number): void;

  protected wear(theme: Theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    const { day, sky } = theme;
    this.scene.background = this.skies[this.themes.indexOf(theme)]!;
    this.fog.color.set(sky[1]);
    this.soft.intensity = 0.35 + 0.5 * day;
    this.soft.groundColor = new Color(theme.ground);
    this.sun.intensity = 0.7 + 1.9 * day;
    this.scene.environmentIntensity = 0.3 + 0.3 * day;
    this.models.lamps(1 - day);
  }

  private showCoins(run: R, clock: number) {
    const spin = new Quaternion();
    let index = 0;
    for (const c of run.coinsAhead) {
      const z = run.distance - c.at;
      if (z < -70 || index === COINS) break;
      if (z > 3) continue;
      spin.setFromAxisAngle(UP, clock * 3.5 + c.at * 0.3);
      this.coins.place(index++, new Matrix4().compose(this.coinPlace(c, z), spin, BIG));
    }
    while (index < COINS) this.coins.place(index++, HIDDEN);
    for (const p of run.prizes) {
      const z = run.distance - p.at;
      if (z < -70 || z > 3) continue;
      const model = this.pool.take(PRIZE_MODELS[p.power], p.power === 'rocket' ? '#e8483f' : undefined);
      model.position.copy(this.coinPlace(p, z));
      model.position.y += 0.35 + Math.sin(clock * 4) * 0.15;
      model.rotation.y = clock * 2.5;
      model.scale.setScalar(p.power === 'double' ? 0.85 : 1.35);
    }
  }

  protected abstract coinPlace(c: Coin, z: number): Vector3;

  /** Widens when flying, and shakes after a crash. */
  private shake(run: R) {
    const { camera } = this;
    const fov = MathUtils.lerp(camera.fov, FOV + (run.has('rocket') ? 16 : run.progress * 6), 0.08);
    if (Math.abs(fov - camera.fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const since = run.time - run.hurtAt;
    if (since > 0.5) return;
    const force = 0.35 * (1 - since / 0.5);
    camera.position.x += Math.sin(since * 70) * force;
    camera.position.y += Math.cos(since * 55) * force;
  }

  /** Blinks while nothing can hurt the hero after a crash. */
  protected blink(run: R) {
    this.hero.body.visible = !(run.safe && !run.has('rocket') && !run.outcome && Math.sin(run.time * 28) > 0.3);
  }
}

const UP = new Vector3(0, 1, 0);
const BIG = new Vector3(1.15, 1.15, 1.15);
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
