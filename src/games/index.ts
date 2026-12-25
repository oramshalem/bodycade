import { Bubbles } from './bubbles';
import { Copycat } from './copycat';
import type { Game } from './game';
import { Goalie } from './goalie';
import { Lava } from './lava';
import { Dino, Trains } from './runner';
import { Space } from './space';

/** Lobby order. */
export const createGames = (): Game[] => [
  new Trains(), new Dino(), new Space(), new Bubbles(), new Lava(), new Goalie(), new Copycat(),
];
