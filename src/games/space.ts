import type { PlayerState } from '../tracking';
import { clamp } from '../stage';
import { FlightRun, type FlightMoves } from './flight';
import { LevelGame } from './level';
import type { Difficulty, Play } from './run';

/** Flying with the arms as wings: up and down together, and tilted or leaning to turn. */
export class Space extends LevelGame<FlightMoves, FlightRun> {
  id = 'space' as const;
  color = '#5b4be0';
  private height = 0;
  private tilt = 0;

  protected create(d: Difficulty, random: () => number, play: Play) {
    return new FlightRun(d, random, play);
  }

  protected override reset() {
    super.reset();
    this.height = this.tilt = 0;
  }

  protected moves({ hands: { left, right }, joints, torso }: PlayerState, offset: number): FlightMoves {
    const { leftShoulder, rightShoulder } = joints;
    // A hidden hand keeps the last course.
    if (left && right && leftShoulder && rightShoulder) {
      const shoulders = (leftShoulder.y + rightShoulder.y) / 2;
      this.height = (shoulders - (left.y + right.y) / 2) / torso;
      this.tilt = (right.y - left.y) / torso;
    }
    return { x: clamp(offset * 1.2 + this.tilt * 0.6, -1, 1), y: clamp(this.height / 0.8, -1, 1) };
  }

  protected spot() {
    return { x: 800 + this.run.x * 55, y: 450 - this.run.y * 55 };
  }
}
