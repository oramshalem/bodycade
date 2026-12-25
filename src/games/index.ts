import { Bubbles } from './bubbles';
import { Copycat } from './copycat';
import { Fruit } from './fruit';
import type { Game } from './game';
import { Goalie } from './goalie';
import { Lava } from './lava';
import { Moles } from './moles';
import { Dino, Trains } from './runner';
import { Space } from './space';
import { Walls } from './walls';

/** Lobby order. */
export const createGames = (): Game[] => [
  new Trains(), new Dino(), new Space(), new Bubbles(), new Lava(), new Goalie(), new Copycat(),
  new Fruit(), new Moles(), new Walls(),
];
