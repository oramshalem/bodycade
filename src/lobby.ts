import type { Game } from './games/game';
import { rtl } from './i18n';
import { STAGE, type Rect } from './stage';

export interface Card extends Rect {
  /** A game, or one of the cards around the games. */
  id: Game['id'] | 'hero' | 'players' | 'previous' | 'next';
  game?: Game;
}

const PER_PAGE = 6;
/** Few games on a page get wider cards, up to a limit. */
const SIZE = { w: 310, h: 395 };
const WIDEST = 460;
const GAP = 20;
const TOP = 40;
const ROW = 425;
const EDGE = 15;
/** Where the fixed cards begin. */
const FIXED = STAGE.w - EDGE - SIZE.w;
const ARROW = { y: TOP, w: 110, h: ROW + SIZE.h };

export const pagesOf = (games: Game[]) => Math.max(1, Math.ceil(games.length / PER_PAGE));

/** What a hand can choose in the lobby: one page of games, the ways to other pages, and two fixed cards. */
export function lobbyCards(games: Game[], page: number, choosePlayers: boolean): Card[] {
  const pages = pagesOf(games);
  // Pages are equally full, so the last one doesn't look forgotten.
  const from = Math.ceil((games.length / pages) * page);
  const shown = games.slice(from, Math.ceil((games.length / pages) * (page + 1)));
  const top = Math.ceil(shown.length / 2);
  const [left, right] = [EDGE + (page > 0 ? ARROW.w + GAP : GAP), FIXED - GAP - (page < pages - 1 ? ARROW.w + GAP : GAP)];
  const w = Math.min(WIDEST, (right - left - GAP * (top - 1)) / top);
  const cards: Card[] = shown.map((game, i) => {
    const row = i < top ? 0 : 1;
    const [column, columns] = row ? [i - top, shown.length - top] : [i, top];
    const x = (left + right + GAP) / 2 + (column - columns / 2) * (w + GAP);
    return { id: game.id, game, x, y: TOP + row * ROW, w, h: SIZE.h };
  });
  cards.push({ id: 'hero', x: FIXED, y: TOP, ...SIZE });
  if (choosePlayers) cards.push({ id: 'players', x: FIXED, y: TOP + ROW, ...SIZE });
  if (page > 0) cards.push({ id: 'previous', x: EDGE, ...ARROW });
  if (page < pages - 1) cards.push({ id: 'next', x: FIXED - GAP - ARROW.w, ...ARROW });
  return rtl ? cards.map((c) => ({ ...c, x: STAGE.w - c.x - c.w })) : cards;
}
