import type { PlayerState } from '../tracking';
import { circle, text } from '../ui/paint';
import { LANE_WIDTH, LaneRun, type Lane, type LaneMoves, type Unlocks } from './lanes';
import { LevelGame } from './level';
import type { Difficulty, Play } from './run';

/** In torsos from the middle. Leaving a lane needs a bigger move than staying in it. */
const ENTER = 0.5;
const LEAVE = 0.3;
const HINT_LEVELS = 3;

/** Running in three lanes: step or lean sideways, jump, duck, and raise both hands to smash. */
abstract class Runner extends LevelGame<LaneMoves, LaneRun> {
  override needsFeet = true;
  protected abstract unlocks: Unlocks;
  protected abstract wallLengths(level: number): number[];
  private lane: Lane = 0;

  protected create(d: Difficulty, random: () => number, play: Play) {
    return new LaneRun(d, random, play, this.unlocks, this.wallLengths(d.level));
  }

  protected override reset() {
    super.reset();
    this.lane = 0;
  }

  protected moves({ jumping, crouching, hands, joints, torso }: PlayerState, offset: number): LaneMoves {
    if (Math.abs(offset) > ENTER) this.lane = offset < 0 ? -1 : 1;
    else if (offset * this.lane < LEAVE) this.lane = 0;
    const shoulders = Math.min(joints.leftShoulder?.y ?? 0, joints.rightShoulder?.y ?? 0);
    const up = (hand: typeof hands.left) => !!hand && hand.y < shoulders - 0.35 * torso;
    return { lane: this.lane, jump: jumping, duck: crouching, smash: up(hands.left) && up(hands.right) };
  }

  protected spot() {
    return { x: 800 + (this.run.x / LANE_WIDTH) * 110, y: 560 - this.run.y * 30 };
  }

  override draw(g: CanvasRenderingContext2D) {
    super.draw(g);
    if (this.level <= HINT_LEVELS) this.hint(g);
  }

  /** What to do next, for children who are still learning the moves. */
  private hint(g: CanvasRenderingContext2D) {
    const { lane, jump, duck, smash } = this.run.autopilot(1.1);
    const aside = this.run.has('rocket') ? 0 : lane - this.lane;
    const icon = jump ? '⬆' : duck ? '⬇' : smash ? '🙌' : aside > 0 ? '➡' : aside < 0 ? '⬅' : null;
    if (!icon) return;
    const bounce = Math.sin(this.time * 10) * 12;
    circle(g, { x: 800, y: 270 }, 95, 'rgb(0 0 0 / .45)');
    text(g, icon, 800 + (aside ? bounce : 0), 276 + (aside ? 0 : bounce), 130, { color: '#ffe15a' });
  }
}

export class Trains extends Runner {
  id = 'trains' as const;
  color = '#f0592b';
  protected unlocks: Unlocks = [['dodge', 1], ['jump', 1], ['duck', 2], ['ramp', 3], ['moving', 4]];
  protected wallLengths = (level: number) => (level < 3 ? [6, 12] : [6, 12, 18]);
}

export class Dino extends Runner {
  id = 'dino' as const;
  color = '#3f9b3a';
  protected unlocks: Unlocks = [['dodge', 1], ['smash', 1], ['jump', 2], ['duck', 3], ['moving', 4]];
  protected wallLengths = () => [1.6];
}
