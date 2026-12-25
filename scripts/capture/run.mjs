// Makes the pictures of the README: npm run capture. Needs ffmpeg.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const FPS = 15;
const STILLS = [
  { name: 'lobby', game: null, level: 1, seed: 3, seconds: 0 },
  { name: 'trains', game: 0, level: 4, seed: 2, seconds: 19.4 },
  { name: 'dino', game: 1, level: 5, seed: 8, seconds: 7.3 },
  { name: 'space', game: 2, level: 3, seed: 7, seconds: 21 },
  { name: 'bubbles', game: 3, level: 1, seed: 5, seconds: 8 },
  { name: 'lava', game: 4, level: 1, seed: 3, seconds: 26 },
  { name: 'goalie', game: 5, level: 1, seed: 3, seconds: 9.4 },
  { name: 'copycat', game: 6, level: 1, seed: 3, seconds: 12 },
  { name: 'fruit', game: 7, level: 1, seed: 3, seconds: 13.25 },
  { name: 'moles', game: 8, level: 1, seed: 3, seconds: 17.7 },
  { name: 'walls', game: 9, level: 1, seed: 3, seconds: 3.75 },
  { name: 'two', game: 6, level: 1, seed: 3, seconds: 12, two: true },
];
const CLIPS = [
  { game: 0, level: 4, seed: 2, seconds: 19 },
  { game: 1, level: 4, seed: 1, seconds: 23 },
  { game: 2, level: 3, seed: 7, seconds: 20 },
];
const CLIP_SECONDS = 3.5;

const out = new URL('../../docs/images/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const frames = mkdtempSync(join(tmpdir(), 'capture-'));
const server = await createServer({ server: { port: 5290 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();

async function open() {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, locale: 'en-US' });
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto('http://localhost:5290/scripts/capture/index.html');
  await page.waitForFunction('window.capture');
  return page;
}

async function still({ name, ...options }) {
  const page = await open();
  await page.evaluate((o) => window.capture.start(o), options);
  await page.evaluate(() => window.capture.frame(1 / 60, false));
  await page.screenshot({ path: join(out, `${name}.jpg`), quality: 85 });
  await page.close();
}

async function clip(options, index) {
  const page = await open();
  await page.evaluate((o) => window.capture.start(o), options);
  const count = Math.round(CLIP_SECONDS * FPS);
  for (let i = 0; i < count; i++) {
    await page.evaluate((s) => window.capture.frame(s, true), 1 / FPS);
    const number = String(index * count + i).padStart(4, '0');
    await page.screenshot({ path: join(frames, `${number}.png`) });
  }
  await page.close();
}

const only = process.argv[2];
if (only !== 'clips') await Promise.all(STILLS.map(still));
if (only !== 'stills') {
  await Promise.all(CLIPS.map(clip));
  const filter = 'scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=bayer:bayer_scale=4';
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.png'),
    '-filter_complex', filter, join(out, 'demo.gif'),
  ]);
}
rmSync(frames, { recursive: true });
await browser.close();
await server.close();
