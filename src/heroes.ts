import type { Colors, HeadName } from './three/models';

export interface Hero {
  head: HeadName;
  /** Coins collected in all rounds together that unlock it. */
  price: number;
  colors: Colors;
}

/** From the first to the last to unlock. */
export const HEROES: Hero[] = [
  { head: 'kid', price: 0, colors: {} },
  { head: 'monkey', price: 40, colors: { shirt: '#e8574a', pants: '#8a5a3a', skin: '#8a5a3a' } },
  { head: 'rabbit', price: 150, colors: { shirt: '#7cc7ff', pants: '#ffffff', skin: '#ffffff' } },
  { head: 'penguin', price: 350, colors: { shirt: '#ffffff', pants: '#2c3553', skin: '#2c3553' } },
  { head: 'bear', price: 650, colors: { shirt: '#4fae4a', pants: '#a9713f', skin: '#a9713f' } },
  { head: 'lion', price: 1000, colors: { shirt: '#d8423c', pants: '#f4b64a', skin: '#f4b64a' } },
  { head: 'panda', price: 1500, colors: { shirt: '#ffffff', pants: '#2b2530', skin: '#2b2530' } },
  { head: 'duck', price: 2200, colors: { shirt: '#ffd84a', pants: '#ffd84a', skin: '#ff9a2e' } },
  { head: 'flamingo', price: 3000, colors: { shirt: '#ff8fb0', pants: '#ff8fb0', skin: '#ff8fb0' } },
];

export const unlocked = (coins: number) => HEROES.filter((hero) => coins >= hero.price);
