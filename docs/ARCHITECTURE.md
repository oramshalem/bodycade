# Architecture

## From a camera frame to a move

1. `src/pose/client.ts` sends camera frames to a web worker, one at a time. While the worker is busy only the newest frame waits, so delay never builds up.
2. `src/pose/worker.ts` runs MediaPipe Pose Landmarker (Lite) and returns the joints of up to two people.
3. `src/tracking.ts` mirrors the picture, keeps following the same person, smooths the joints with a One Euro filter and turns a raised hand into a pointer.
4. `src/gestures.ts` detects jumps and crouches relative to how this player stands, which `src/calibration.ts` learned at the start.
5. `src/players.ts` decides which body belongs to which player.
6. `src/session.ts` moves between the screens and feeds the open game.

The session knows nothing about the camera, the page or the time of day. It receives poses and a clock, and exposes state that the views read.

## Two players

Each player has a tracker and a calibration of their own. The model returns bodies in no fixed order, so `src/players.ts` matches them again in every frame: it compares all ways to pair bodies with players, by where each one was heading and by size. When one hides the other it waits instead of guessing, and then finds both where they were walking to. Until both have been calibrated, the one on the left is simply the left player.

Games get an array of players and keep a score for each. Those that suit two set `duo`, and the lobby for two shows only them.

A player who is gone pauses the round. After 12 seconds the one who stayed goes on alone, because a child can't be expected to find that in a menu.

## Drawing

Two canvases lie on top of each other. The lower one is WebGL: `src/three/world.ts` shows one view for each screen and game. The upper one is 2D and holds text, buttons and hints (`src/ui/screens.ts`). Both use the same stage of 1600 by 900, so a bubble in 3D is exactly where the hand touches it in 2D.

In the running games the world is straight, and a vertex shader (`src/three/bend.ts`) curves it away from the camera.

## Hands and places

`src/games/swipe.ts` remembers the last 0.12 seconds of a hand. Only a hand that moves fast enough, through the target, counts as a strike. So resting hands never score, in Fruit Slice and in Mole Bop.

Where players should stand still in the picture, `src/games/spot.ts` shows everyone in one size at one place, and measures steps from where that player was standing.

The hole in a shape wall is computed from the pose it asks for (`src/three/wall.ts`), so a new shape is one line in `src/games/walls.ts`.

## Levels

`src/games/run.ts` holds what every level game shares: hearts, coins, powers and `difficulty(level, losses)`, the only place that decides how hard a level is. `lanes.ts` adds three lanes with obstacles, and `flight.ts` adds free flight. Neither knows about bodies: a run receives moves such as "lane 1, jump". So the demos and the balance tests play them directly.

## Tests

`src/virtual.ts` is a body with limited speed. It produces the same 33 landmarks as the model, so everything after the worker is real.

- `test/sim.ts` drives it with bots of adjustable skill, and adds noise, delay and lost frames.
- `test/session.test.ts` covers the hard cases, like a sibling in the background or 20 minutes of random behaviour.
- `test/two.test.ts` has two bodies pass in front of each other, leave, and compete.
- `test/levels.test.ts` checks that levels can be won, and that they get harder.
- `test/browser/` runs the built game in Chromium.
- `src/keyboard.ts` lets a person drive the same body.
- `scripts/capture/` records the pictures of the README with it.

What they can't check is a real living room: light, clothes, and how fast a real child reacts.

## Privacy

MediaPipe reports usage metrics to Google, though never video. The `Content-Security-Policy` in `index.html` allows connections only to the page's own host, which blocks the reports.

A worker loaded from a file ignores the policy of the page and takes one from its own HTTP headers, which static hosts can't always set. `src/pose/client.ts` therefore starts the worker from a blob, and such a worker inherits the policy. A browser test tries to send a request from inside the worker and expects the policy to stop it.

## Art

`art/build.py` builds every model in Blender and exports `public/models/art.glb`. Blender isn't needed to play or to change the code. After a change to the script:

```
pip install bpy
python art/build.py
```
