# Contributing

Bug reports, ideas and pull requests are welcome. For a problem with detection, please include the numbers from the check panel (D).

Before a pull request, run `npm test` and `npm run test:browser`.

## Adding a game

1. **Logic**: a class in `src/games/` that extends `BaseGame`, or `LevelGame` for a game with levels. Take time from `dt` and random numbers from `ctx.random()`.
2. **View**: a class in `src/three/views/` that extends `View`. It reads the session and never changes it.
3. **Register it**: the id in `Game` (`src/games/game.ts`), `createGames` (`src/games/index.ts`) and the view in `src/three/world.ts`. The type checker points at whatever is missing.
4. **Texts**: a title and an opening line in every file in `src/i18n/`.
5. **Tests**: teach `player()` in `test/sim.ts` to play it.

The lobby finds a place for it by itself, on another page when needed (`src/lobby.ts`).

`update` receives an array of players. For a game that two can play together, set `duo` to true, keep the state of each player apart, and pass `who` to `hit`. `test/two.test.ts` then plays it with two bots.

## Adding a language

Copy `src/i18n/en.ts`, translate it, and add it to `src/i18n/index.ts`, to `VOICES` in `src/audio.ts` and to the list in `index.html`.

## Style

- Comments say why, not what.
- Distances on the body are in torsos, times in seconds.
- No new dependency without a good reason.
