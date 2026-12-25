import { chromium, type Browser } from 'playwright';
import { preview, type PreviewServer } from 'vite';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createGames } from '../../src/games';
import { lobbyCards } from '../../src/lobby';
import { homeOf } from '../../src/stage';
import { END_BUTTONS } from '../../src/session';
import { Child, toPose } from '../../src/virtual';

// The built game in a real browser. Only the pose model is replaced, by a
// simulated child, so everything from the worker messages to the canvas is real.

const FAKE_WORKER = `
  let poses = [];
  new BroadcastChannel('child').onmessage = (e) => (poses = e.data);
  onmessage = ({ data }) => {
    if (data.type === 'init') postMessage({ type: 'ready', delegate: 'CPU' });
    if (data.type !== 'frame') return;
    data.bitmap.close();
    postMessage({ type: 'result', poses, timestamp: data.timestamp, inferenceMs: 1 });
  };`;
const SHOTS = process.env.SHOTS;

let server: PreviewServer;
let browser: Browser;
let url: string;

beforeAll(async () => {
  server = await preview({ preview: { port: 5190 + Number(process.env.VITEST_POOL_ID ?? 0) }, logLevel: 'silent' });
  url = server.resolvedUrls!.local[0]!;
  browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  });
});
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function open(start = '#begin:enabled') {
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('request', (r) => {
    if (!r.url().startsWith(url) && !/^(data|blob):/.test(r.url())) problems.push(`external: ${r.url()}`);
  });
  await page.route('**/assets/worker-*.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_WORKER }),
  );
  await page.goto(url);
  await page.evaluate(() => Object.assign(window, { child: new BroadcastChannel('child') }));
  await page.click(start);
  const child = new Child();
  const friend = new Child();
  const people = [child];
  let think = () => {};
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    think();
    for (const one of people) one.move((now - last) / 1000);
    last = now;
    const poses = people.map((one) => toPose(one.joints));
    page.evaluate((p) => (window as unknown as { child: BroadcastChannel }).child.postMessage(p), poses).catch(() => {});
  }, 33);
  return {
    page,
    child,
    friend,
    people,
    problems,
    think: (next: () => void) => (think = next),
    shot: (name: string) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null),
    close: async () => {
      clearInterval(timer);
      await page.close();
    },
  };
}

type Player = Awaited<ReturnType<typeof open>>;
const center = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Software rendering is slow here, so wait for the game instead of the clock. */
const reach = (p: Player, screen: string) =>
  p.page.waitForSelector(`#stage[data-screen="${screen}"]`, { timeout: 150_000 });

async function toLobby(p: Player, people = [p.child]) {
  await p.shot('calibrate');
  await p.page.waitForTimeout(3000);
  for (const { target } of people) target.left = target.right = [165, 175];
  await reach(p, 'lobby');
  for (const one of people) one.rest();
}

/** Chooses a game by hand. */
async function pick(p: Player, index: number, games = createGames()) {
  const { id } = games[index]!;
  for (let page = 0; ; page++) {
    const cards = lobbyCards(games, page, true);
    const card = cards.find((c) => c.id === id);
    if (card) return press(p, center(card));
    const next = cards.find((c) => c.id === 'next')!;
    p.think(() => p.child.point(center(next)));
    await p.page.waitForSelector(`#stage[data-page="${page + 1}"]`, { timeout: 150_000 });
  }
}

async function press(p: Player, at: { x: number; y: number }) {
  p.think(() => p.child.point(at));
  await reach(p, 'intro');
  p.think(() => {});
  p.child.rest();
}

function wave(p: Player) {
  p.think(() => {
    const t = performance.now() / 1000;
    const arm = 95 + Math.sin(t * 3) * 65;
    p.child.target.left = p.child.target.right = [arm, arm];
    if (Math.sin(t * 2) > 0.98) p.child.jump();
  });
}

test.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])('game %i runs from calibration to a pause', async (i) => {
  const p = await open();
  await toLobby(p);
  await p.shot('lobby');
  await pick(p, i);
  await p.page.waitForTimeout(1500);
  await p.shot(`demo-${i}`);
  await reach(p, 'play');
  wave(p);
  await p.page.waitForTimeout(7000);
  await p.shot(`play-${i}`);
  await p.page.keyboard.press('Space');
  await reach(p, 'paused');
  expect(p.problems).toEqual([]);
  await p.close();
}, 240_000);

test('two play together', async () => {
  const p = await open();
  await toLobby(p);
  await p.page.keyboard.press('KeyP');
  await reach(p, 'calibrate');
  p.people.push(p.friend);
  [p.child, p.friend].forEach((one, who) => (one.x = one.target.x = homeOf(who, 2)));
  await toLobby(p, [p.child, p.friend]);
  await p.shot('lobby-two');
  await pick(p, 2, createGames().filter((g) => g.duo));
  await reach(p, 'play');
  await p.page.waitForTimeout(5000);
  await p.shot('play-two');
  p.people.pop();
  await reach(p, 'paused');
  expect(p.problems).toEqual([]);
  await p.close();
}, 240_000);

test('the keyboard is enough to play, and never opens the camera', async () => {
  const p = await open('#keyboard:enabled');
  await reach(p, 'lobby');
  await p.page.keyboard.press('Digit1');
  await reach(p, 'play');
  await p.page.keyboard.press('ArrowLeft');
  await p.page.waitForTimeout(3000);
  await p.shot('keyboard');
  expect(await p.page.evaluate(() => document.querySelector('video')!.srcObject)).toBeNull();
  expect(p.problems).toEqual([]);
  await p.close();
}, 240_000);

test('without a camera there is a way on', async () => {
  const p = await open();
  await p.page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
    document.getElementById('retry')!.click();
  });
  await p.page.click('#no-camera');
  await reach(p, 'lobby');
  await p.close();
}, 240_000);

test('the pose worker cannot send anything out', async () => {
  const p = await open();
  await p.page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('#run')!.disabled);
  const blocked = await p.page.workers()[0]!.evaluate(
    () =>
      new Promise((done) => {
        addEventListener('securitypolicyviolation', (e) => done(e.effectiveDirective));
        fetch('https://play.googleapis.com/log').then(() => done('sent'), () => setTimeout(() => done('failed'), 1000));
      }),
  );
  expect(blocked).toBe('connect-src');
  await p.close();
}, 240_000);

test('Hebrew runs from right to left', async () => {
  const p = await open();
  await p.page.evaluate(() => localStorage.setItem('lang', 'he'));
  await p.page.reload();
  await p.page.waitForSelector('#begin:enabled');
  await p.shot('welcome-he');
  expect(await p.page.evaluate(() => document.documentElement.dir)).toBe('rtl');
  expect(await p.page.innerText('#begin')).toMatch(/[א-ת]/);
  await p.close();
}, 240_000);

test('a whole round saves a score and starts again by hand', async () => {
  const p = await open();
  await toLobby(p);
  await pick(p, 3);
  await reach(p, 'play');
  wave(p);
  await p.page.waitForSelector('#stage[data-screen="end"]', { timeout: 300_000 });
  p.think(() => {});
  p.child.rest();
  await p.page.waitForTimeout(700);
  await p.shot('end');
  expect(Number(await p.page.evaluate(() => localStorage.getItem('best.bubbles')))).toBeGreaterThan(5);
  await press(p, center(END_BUTTONS[0]!));
  expect(p.problems).toEqual([]);
  await p.close();
}, 400_000);
