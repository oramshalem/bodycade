# Bodycade

[![CI](https://github.com/oramshalem/bodycade/actions/workflows/ci.yml/badge.svg)](https://github.com/oramshalem/bodycade/actions/workflows/ci.yml)

Ten 3D games for the living room TV, played with your whole body. A webcam is the only controller, and everything runs in the browser.

**[Play it in the browser](https://oramshalem.github.io/bodycade/)**, with a webcam or just a keyboard.

![A stick figure of the player's body, and the character on screen doing the same](docs/images/demo.gif)

*The corner shows the body that plays. In this recording it is the simulated player from the tests.*

- **No hardware.** Any laptop with a webcam, connected to a TV.
- **Private.** The video is processed on your computer and never leaves it. The page's security policy blocks every outgoing request, and a test checks that.
- **For small children.** Games start with a demo, are chosen by raising a hand, and adapt to how well it goes. No reading needed.
- **One player or two.** Side by side, in the seven games that suit it.
- **Works offline** once installed.

## Run it yourself

You need Node 22.12 or newer, and Chrome or Edge.

```
npm install
npm run dev
```

Open http://localhost:5173. No camera at hand? Choose **Try it with the keyboard**.

## The games

| | | |
|---|---|---|
| ![Train Dash](docs/images/trains.jpg) | ![Dino Escape](docs/images/dino.jpg) | ![Space Flight](docs/images/space.jpg) |
| **Train Dash.** Step aside, jump, duck. | **Dino Escape.** The same, and raise both hands to smash walls. | **Space Flight.** Your arms are the wings. |
| ![Goalie](docs/images/goalie.jpg) | ![Copycat](docs/images/copycat.jpg) | ![Floor Is Lava](docs/images/lava.jpg) |
| **Goalie.** Save the ball with your hands. | **Copycat.** Strike the same pose. | **Floor Is Lava.** Jump and duck in time. |
| ![Fruit Slice](docs/images/fruit.jpg) | ![Mole Bop](docs/images/moles.jpg) | ![Shape Walls](docs/images/walls.jpg) |
| **Fruit Slice.** Swing your hands, but not at the rocks. | **Mole Bop.** Quick hands, and be nice to the rabbits. | **Shape Walls.** Fit through the hole before the wall arrives. |

The tenth is **Bubble Pop**, where you stand inside the camera picture and pop bubbles.

All but the first three can also be played by two at once, each with a score.

![Two players copy the same pose](docs/images/two.jpg)

The first three have endless levels, each faster and denser than the one before. Losing makes the level a little easier. Coins unlock new heroes.

## How it works

```mermaid
flowchart LR
  camera[Camera] --> worker[Pose model<br/>in a worker]
  keyboard[Keyboard] --> body[Virtual body]
  test[Test bots] --> body
  worker --> tracker[Tracker<br/>smooths, tells players apart]
  body --> tracker
  tracker --> session[Session<br/>gestures, games, screens]
  session --> world[3D view]
  session --> overlay[2D overlay]
  session --> audio[Sound and voice]
```

A few decisions that shaped the code:

- **Logic never touches the screen, the camera or the clock.** Time and random numbers are passed in, so a whole round can be replayed exactly, in milliseconds.
- **The tests have a body.** A simulated player with limited speed, slow reactions and mistakes plays the real session through noise, delay and lost frames. The keyboard mode drives that same body.
- **Distances are measured in torsos.** A small child and a tall adult get the same game at any distance from the camera.
- **Quick answers before good looks.** On a slow computer the game first gives up shadows and resolution, then the size of the detection image.
- **The art is code.** One Blender script builds every model.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Playing

1. Clear 2 by 2 metres and stand about 2.5 metres from the camera, visible from head to feet.
2. Stand still for 2 seconds, then raise both hands.
3. Hold a hand over a card to choose a game. The arrow leads to more games.
4. For two, choose **Two players** and stand side by side. When one leaves, the other goes on alone.

A lock on a card means that the camera did not see the feet. Move back and press C.

| Key | Action |
|-----|--------|
| 1 to 9, 0 | Open a game |
| Space | Pause and continue |
| Esc | Back to the games |
| P | One player or two |
| ← → | Pages of the lobby |
| C | Calibrate again |
| D | Check panel: skeleton, live numbers and thresholds |
| F | Full screen |

The game speaks English and Hebrew. It uses the voices installed on the computer, and [your own recordings](src/voice/README.md) can replace them.

## Development

| Command | What it does |
|---------|--------------|
| `npm test` | Type check, then the logic against the simulated player |
| `npm run test:browser` | The built game in Chromium. Run `npx playwright install chromium` once |
| `npm run build` | Static files in `dist/`, for any host and any folder |
| `npm run capture` | Records the pictures on this page. Needs ffmpeg |

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to add a game or a language.

## Known limits

- Tested in Chromium. Firefox and Safari are untested.
- Gesture thresholds and difficulty were tuned mostly in simulation. The check panel (D) has sliders for them, and a 30 second test of the detection.
- Up to two players. The model looks for two people, so a third one in the picture can take a place.
- The train, dino and space games are for one, and so is the keyboard.

## Credits

Built with [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker), [three.js](https://threejs.org) and [Blender](https://www.blender.org), and with AI assistance from Claude Code.

[MIT](LICENSE) licensed. Third-party parts keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
