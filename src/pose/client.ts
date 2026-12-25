import workerUrl from './worker?worker&url';
import type { Delegate, FromWorker, Pose, ToWorker } from './protocol';

export interface Detection {
  poses: Pose[];
  inferenceMs: number;
  /** performance.now() at capture, or at delivery if the camera doesn't say. */
  capturedAt: number;
  receivedAt: number;
}

interface Handlers {
  onReady(delegate: Delegate): void;
  onDetection(detection: Detection): void;
  onError(message: string): void;
}

// The model scales its input to 256px, so sending full 720p frames is waste.
const FRAME_WIDTH = 640;
const SMALL_FRAME_WIDTH = 320;

const ROOT = new URL(import.meta.env.BASE_URL, location.href).href;

/**
 * A worker takes its security policy from its own response, and simple hosts like
 * GitHub Pages can't add one. A worker made from a blob takes the policy of the
 * page, so it can't send anything out either.
 */
function startWorker() {
  const code = `import ${JSON.stringify(new URL(workerUrl, location.href).href)};`;
  const blob = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  return new Worker(blob, { type: 'module' });
}

/** Feeds video frames to the worker, one at a time. While it is busy only the newest frame waits. */
export class PoseClient {
  private worker: Worker;
  private ready = false;
  private busy = false;
  private stopped = false;
  private frameCallback = 0;
  private capturedAt = 0;
  /** Capture time of a frame that arrived while the worker was busy. */
  private waiting: number | null = null;
  private lastTimestamp = 0;
  private frameWidth = FRAME_WIDTH;
  /** Bodies to look for, bodies the game can't do without, and what the worker was told. */
  private numPoses: number;
  private needed = 1;
  private told: number;

  constructor(
    private video: HTMLVideoElement,
    options: { delegate: Delegate; numPoses: number },
    private handlers: Handlers,
  ) {
    this.worker = startWorker();
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.receive(data);
    this.worker.onerror = (e) => this.fail(e.message || 'pose worker failed to load');
    this.numPoses = this.told = options.numPoses;
    this.send({ type: 'init', ...options, root: ROOT });
    this.waitForFrame();
  }

  /** Trades quality for speed, one step per call. False when nothing is left to give. */
  lighten(): boolean {
    if (this.frameWidth > SMALL_FRAME_WIDTH) {
      this.frameWidth = SMALL_FRAME_WIDTH;
    } else if (this.numPoses > 1 && this.needed === 1) {
      // Looking for a second person nearly doubles the work.
      this.numPoses = 1;
      this.tell();
    } else return false;
    return true;
  }

  /** Two who play together both have to be found, however slow that is. */
  need(people: number) {
    this.needed = people;
    this.tell();
  }

  private tell() {
    const people = Math.max(this.numPoses, this.needed);
    if (!this.ready || people === this.told) return;
    this.told = people;
    this.send({ type: 'people', numPoses: people });
  }

  stop() {
    this.stopped = true;
    this.video.cancelVideoFrameCallback(this.frameCallback);
    this.worker.terminate();
  }

  private send(message: ToWorker, transfer: Transferable[] = []) {
    this.worker.postMessage(message, transfer);
  }

  private fail(message: string) {
    if (this.stopped) return;
    this.stop();
    this.handlers.onError(message);
  }

  private receive(data: FromWorker) {
    if (this.stopped) return;
    if (data.type === 'ready') {
      this.ready = true;
      this.handlers.onReady(data.delegate);
    } else if (data.type === 'error') {
      this.fail(data.message);
    } else {
      this.busy = false;
      this.handlers.onDetection({
        poses: data.poses,
        inferenceMs: data.inferenceMs,
        capturedAt: this.capturedAt,
        receivedAt: performance.now(),
      });
      if (this.waiting !== null && !this.stopped) void this.sendFrame(this.waiting);
    }
  }

  private waitForFrame() {
    this.frameCallback = this.video.requestVideoFrameCallback((now, meta) => {
      this.waitForFrame();
      if (!this.ready) return;
      const capturedAt = meta.captureTime ?? now;
      if (this.busy) this.waiting = capturedAt;
      else void this.sendFrame(capturedAt);
    });
  }

  private async sendFrame(capturedAt: number) {
    this.busy = true;
    this.waiting = null;
    try {
      const { videoWidth, videoHeight } = this.video;
      const width = Math.min(this.frameWidth, videoWidth);
      const bitmap = await createImageBitmap(this.video, {
        resizeWidth: width,
        resizeHeight: Math.round((width * videoHeight) / videoWidth),
      });
      if (this.stopped) return bitmap.close();
      this.capturedAt = capturedAt;
      // MediaPipe rejects timestamps that don't increase.
      this.lastTimestamp = Math.max(this.lastTimestamp + 1, Math.round(performance.now()));
      this.send({ type: 'frame', bitmap, timestamp: this.lastTimestamp }, [bitmap]);
    } catch {
      this.busy = false; // No usable frame, e.g. mid camera switch. The next one retries.
    }
  }
}
