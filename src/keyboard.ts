import { POSES, type Copycat } from './games/copycat';
import type { Walls } from './games/walls';
import { t } from './i18n';
import type { Session } from './session';
import { STAGE, clamp, type Point } from './stage';
import { ASPECT, Child, toPose } from './virtual';

const MIDDLE = STAGE.w / 2;
/** In torsos. Enough to change lanes. */
const SIDESTEP = 0.8;
const WALK = 2.5;

/** Plays with keys and mouse by moving a virtual body, for whoever has no camera at hand. */
export class KeyboardPlayer {
  private child = new Child();
  private held = new Set<string>();
  private mouse: Point | null = null;
  private lane = 0;

  constructor(private session: Session) {}

  /** True when the key is used for playing. */
  press(code: string): boolean {
    if (!/^(Arrow(Left|Right|Up|Down)|Enter)$/.test(code)) return false;
    this.held.add(code);
    const { game } = this.session;
    if (code === 'ArrowLeft') this.lane = Math.max(-1, this.lane - 1);
    if (code === 'ArrowRight') this.lane = Math.min(1, this.lane + 1);
    if (code === 'ArrowUp' && game?.id !== 'space') this.child.jump(0.5);
    return true;
  }

  release(code: string) {
    this.held.delete(code);
  }

  releaseAll() {
    this.held.clear();
  }

  point(at: Point) {
    this.mouse = at;
  }

  /** Feeds the session, as a camera would. `now` is in seconds. */
  update(now: number, dt: number) {
    this.act(dt);
    this.child.move(dt);
    this.session.detect([toPose(this.child.joints)], ASPECT, now);
  }

  /** The keys of the open game. */
  get help(): string | null {
    const { game, screen } = this.session;
    if (!game || (screen !== 'intro' && screen !== 'play')) return null;
    switch (game.id) {
      case 'trains':
      case 'dino': return t.controls.runner;
      case 'space': return t.controls.flight;
      case 'lava': return t.controls.lava;
      case 'copycat': return t.controls.copycat;
      case 'walls': return t.controls.walls;
      default: return t.controls.hands;
    }
  }

  private act(dt: number) {
    const { child, session, held } = this;
    const { target } = child;
    child.rest();
    if (session.screen !== 'play') {
      this.lane = 0;
      target.x = MIDDLE;
      if (session.screen === 'calibrate' && session.calibration.step === 'hands') target.left = target.right = [165, 175];
      return;
    }
    const across = Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft'));
    const down = held.has('ArrowDown');
    const action = held.has('Enter');
    const game = session.game!;
    if (game.id === 'space') {
      const arm = held.has('ArrowUp') ? 150 : down ? 35 : 90;
      target.left = target.right = [arm, arm];
      target.x = MIDDLE + across * SIDESTEP * child.torso;
      return;
    }
    if (down) target.crouch = 0.65;
    if (game.id === 'trains' || game.id === 'dino' || game.id === 'walls') target.x = MIDDLE + this.lane * SIDESTEP * child.torso;
    if (game.id === 'trains' || game.id === 'dino') {
      if (action) target.left = target.right = [165, 175];
    } else if (game.id === 'copycat') {
      if (action) Object.assign(target, ((game as Copycat).pose ?? POSES[0]!).move);
    } else if (game.id === 'walls') {
      if (action) Object.assign(target, (game as Walls).wall?.shape.arms);
    } else if (game.id !== 'lava') {
      target.x = clamp(target.x + across * WALK * child.torso * dt, 300, STAGE.w - 300);
      if (this.mouse) child.reach(this.mouse.x < child.x ? 'left' : 'right', this.mouse);
    }
  }
}
