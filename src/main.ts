import { Speaker } from './audio';
import { CameraError, listCameras, openCamera } from './camera';
import { rtl, t } from './i18n';
import { KeyboardPlayer } from './keyboard';
import { LIMITS } from './metrics';
import { PoseClient } from './pose/client';
import type { Delegate } from './pose/protocol';
import { Session } from './session';
import { STAGE } from './stage';
import { loadBest, loadTuning, read, saveBest, write } from './storage';
import { Models } from './three/models';
import { World } from './three/world';
import { $ } from './ui/dom';
import { translatePage } from './ui/page';
import { text } from './ui/paint';
import { Panel } from './ui/panel';
import { Screens } from './ui/screens';

translatePage();

const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('stage');
const g = canvas.getContext('2d')!;
const message = $('message');
const cameraSelect = $<HTMLSelectElement>('camera');
const delegateSelect = $<HTMLSelectElement>('delegate');
const posesSelect = $<HTMLSelectElement>('poses');

/** Drawing more pixels than this costs time the detection needs. */
const MAX_CANVAS_HEIGHT = 1080;
const MAX_STEP = 0.1;
const SLOW_SECONDS = 5;
const BUSY_MS = 35;
const SMOOTH = 45;
const DARK = 40;

const tuning = loadTuning();
const audio = new Speaker();
const session = new Session({
  audio,
  tuning,
  random: Math.random,
  scores: { load: loadBest, save: saveBest },
});
const screens = new Screens(session);
const panel = new Panel(session, video, tuning);

let stream: MediaStream | null = null;
let client: PoseClient | null = null;
let world: World | null = null;
/** Set when playing without a camera. */
let keyboard: KeyboardPlayer | null = null;
let started = false;
let startId = 0;
let lastFrame = 0;
let dark = false;
let slowFor = 0;

// Camera and detection

function showMessage(value: string) {
  $('message-text').textContent = value;
  message.hidden = false;
  session.pause('parent');
}

function stopAll() {
  client?.stop();
  client = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  panel.reset(null);
}

async function start() {
  const id = ++startId;
  keyboard = null;
  session.most = 2;
  stopAll();
  message.hidden = true;
  try {
    const opened = await openCamera(read('camera'));
    if (id !== startId) return opened.getTracks().forEach((t) => t.stop());
    stream = opened;
    video.srcObject = opened;
    await video.play();
    const track = opened.getVideoTracks()[0]!;
    track.addEventListener('ended', () => {
      if (stream !== opened) return;
      startId++;
      stopAll();
      showMessage(t.problems.unplugged);
    });
    await fillCameras(track.getSettings().deviceId);
    if (id === startId) startPose();
  } catch (e) {
    if (id !== startId) return;
    stopAll();
    if (e instanceof CameraError) {
      showMessage(t.problems[e.problem] + (e.problem === 'other' ? ` (${e.message})` : ''));
    } else {
      showMessage(t.problems.unexpected((e as Error).message));
    }
  }
}

function startPose() {
  client?.stop();
  panel.reset(null);
  slowFor = 0;
  client = new PoseClient(
    video,
    { delegate: delegateSelect.value as Delegate, numPoses: Number(posesSelect.value) },
    {
      onReady: (delegate) => panel.reset(delegate),
      onDetection(detection) {
        panel.onDetection(detection);
        session.detect(detection.poses, video.videoWidth / video.videoHeight, detection.receivedAt / 1000);
      },
      onError(detail) {
        panel.reset(null);
        showMessage(t.problems.detection(detail));
      },
    },
  );
}

async function fillCameras(current: string | undefined) {
  const cameras = await listCameras();
  cameraSelect.replaceChildren(
    ...cameras.map((c, i) => new Option(c.label || t.check.camera(i + 1), c.deviceId, false, c.deviceId === current)),
  );
}

const probe = Object.assign(document.createElement('canvas'), { width: 32, height: 18 });
const probeContext = probe.getContext('2d', { willReadFrequently: true })!;

/** Once a second: is the room dark, and is detection keeping up? */
function checkConditions() {
  if (!stream || !video.videoWidth || document.hidden) return;
  probeContext.drawImage(video, 0, 0, probe.width, probe.height);
  const { data } = probeContext.getImageData(0, 0, probe.width, probe.height);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i]! + data[i + 1]! + data[i + 2]!;
  dark = sum / ((data.length / 4) * 3) < DARK;

  const rate = panel.detections.rate(performance.now());
  // Cameras slow down in dim light. Only a slow computer is helped by doing less.
  const slow = rate < LIMITS.detectionsPerSecond && panel.inferenceMs > BUSY_MS;
  slowFor = panel.delegate && (slow || panel.drawRate < SMOOTH) ? slowFor + 1 : 0;
  if (slowFor >= SLOW_SECONDS) {
    slowFor = 0;
    // Both share the graphics card, and looks matter less than quick answers.
    if (!world?.lighten() && slow) client?.lighten();
  }
}

// Screen

function draw(now: number) {
  requestAnimationFrame(draw);
  const dt = Math.min(MAX_STEP, (now - lastFrame) / 1000);
  lastFrame = now;
  // Detections are stamped as they arrive, which can be after this frame began.
  const seconds = performance.now() / 1000;
  keyboard?.update(seconds, dt);
  client?.need(session.players.length);
  if (started) session.update(seconds, dt);
  world?.render(now / 1000);

  const { clientWidth, clientHeight } = canvas;
  const density = Math.min(devicePixelRatio, MAX_CANVAS_HEIGHT / clientHeight);
  const [w, h] = [Math.round(clientWidth * density), Math.round(clientHeight * density)];
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.setTransform(w / STAGE.w, 0, 0, h / STAGE.h, 0, 0);
  screens.draw(g, dt, dark);
  const help = keyboard?.help;
  if (help) text(g, help, STAGE.w / 2, 868, 34, { color: 'rgb(255 255 255 / .85)' });
  // For the browser test.
  canvas.dataset.screen = session.paused ? 'paused' : session.screen;
  canvas.dataset.page = String(session.page);
  panel.onDraw(now);
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

function begin(withCamera: boolean) {
  audio.unlock();
  $('welcome').hidden = true;
  message.hidden = true;
  started = true;
  // Asked for only now, so that visitors know why.
  if (withCamera) return void start();
  startId++;
  stopAll();
  video.srcObject = null;
  dark = false;
  keyboard = new KeyboardPlayer(session);
  // The keys move one body.
  session.most = 1;
  session.setPlayers(1);
}

function toStagePoint(e: MouseEvent) {
  return { x: (e.offsetX / canvas.clientWidth) * STAGE.w, y: (e.offsetY / canvas.clientHeight) * STAGE.h };
}

// Parent controls

delegateSelect.value = read('delegate') === 'CPU' ? 'CPU' : 'GPU';
posesSelect.value = read('poses') === '1' ? '1' : '2';
cameraSelect.onchange = () => {
  write('camera', cameraSelect.value);
  void start();
};
for (const [select, key] of [[delegateSelect, 'delegate'], [posesSelect, 'poses']] as const) {
  select.onchange = () => {
    write(key, select.value);
    if (stream) startPose();
  };
}
$('retry').onclick = () => void start();
$('begin').onclick = () => begin(true);
$('keyboard').onclick = $('no-camera').onclick = () => begin(false);

canvas.onclick = (e) => {
  if (!started) return;
  session.click(toStagePoint(e));
};
canvas.onmousemove = (e) => keyboard?.point(toStagePoint(e));

// By key position, so the shortcuts work with every keyboard layout.
const KEYS: Record<string, () => void> = {
  ...Object.fromEntries(session.games.map((_, i) => [`Digit${(i + 1) % 10}`, () => session.open(i)])),
  Escape: () => session.lobby(),
  KeyC: () => session.recalibrate(),
  KeyP: () => session.setPlayers(3 - session.players.length),
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  // A focused button or list keeps its own keys.
  const busy = (e.target as Element).closest('button, select, input');
  const across = Number(e.code === 'ArrowRight') - Number(e.code === 'ArrowLeft');
  if (!busy && across && session.screen === 'lobby') return session.turn(rtl ? -across : across);
  if (!busy && keyboard?.press(e.code)) e.preventDefault();
  else if (e.code === 'KeyF') toggleFullscreen();
  else if (e.code === 'KeyD') panel.toggle();
  else if (e.code === 'KeyT') panel.startTest();
  else if (!started) return;
  else if (e.code === 'Space') {
    // There it presses the focused button.
    if ((e.target as Element).closest('#panel, #message, #report')) return;
    e.preventDefault();
    if (session.screen === 'calibrate') session.skipHands();
    else session.togglePause();
  } else KEYS[e.code.replace('Numpad', 'Digit')]?.();
});
addEventListener('keyup', (e) => keyboard?.release(e.code));
addEventListener('blur', () => keyboard?.releaseAll());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) session.pause('parent');
});

setInterval(checkConditions, 1000);
requestAnimationFrame((now) => {
  lastFrame = now;
  draw(now);
});
const beginButton = $<HTMLButtonElement>('begin');
beginButton.textContent = t.loading;
Models.load(`${import.meta.env.BASE_URL}models/art.glb`).then(
  (models) => {
    world = new World($<HTMLCanvasElement>('world'), models, session, video);
    beginButton.disabled = $<HTMLButtonElement>('keyboard').disabled = false;
    beginButton.textContent = t.page.camera;
    beginButton.focus();
  },
).catch((e: Error) => showMessage(t.problems.graphics(e.message)));
