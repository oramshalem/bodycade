import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Delegate, FromWorker, ToWorker } from './protocol';

// Detection blocks its thread for the whole inference, so it lives here and the
// page stays free to draw.

const post = (message: FromWorker) => self.postMessage(message);
let landmarker: PoseLandmarker | null = null;

async function checkFile(path: string) {
  const response = await fetch(path, { method: 'HEAD' });
  // The dev server answers a missing file with index.html and status 200.
  const isPage = response.headers.get('content-type')?.includes('text/html');
  if (!response.ok || isPage) throw new Error(`missing file: ${path}`);
}

async function init(delegate: Delegate, numPoses: number, root: string) {
  const model = `${root}models/pose_landmarker_lite.task`;
  const wasm = `${root}wasm`;
  await Promise.all([model, `${wasm}/vision_wasm_module_internal.wasm`].map(checkFile));
  const fileset = await FilesetResolver.forVisionTasks(wasm, true);
  const create = (d: Delegate) =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: model, delegate: d },
      runningMode: 'VIDEO',
      numPoses,
    });
  try {
    landmarker = await create(delegate);
  } catch (e) {
    if (delegate === 'CPU') throw e;
    console.warn('GPU delegate failed, using CPU', e);
    delegate = 'CPU';
    landmarker = await create(delegate);
  }
  post({ type: 'ready', delegate });
}

function detect(bitmap: ImageBitmap, timestamp: number) {
  try {
    if (!landmarker) return;
    const start = performance.now();
    const result = landmarker.detectForVideo(bitmap, timestamp);
    const poses = result.landmarks.map((pose) =>
      pose.map(({ x, y, visibility }) => ({ x, y, visibility: visibility ?? 0 })),
    );
    post({ type: 'result', poses, timestamp, inferenceMs: performance.now() - start });
  } finally {
    bitmap.close();
  }
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if (data.type === 'init') await init(data.delegate, data.numPoses, data.root);
    else if (data.type === 'people') await landmarker?.setOptions({ numPoses: data.numPoses });
    else detect(data.bitmap, data.timestamp);
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
