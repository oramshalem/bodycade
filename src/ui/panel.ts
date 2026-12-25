import { t } from '../i18n';
import { RateMeter, judge, summarize, type Sample } from '../metrics';
import { BONES, isSeen, pickPlayer, seesPart, type Part } from '../pose/body';
import type { Detection } from '../pose/client';
import type { Delegate, Pose } from '../pose/protocol';
import type { Session } from '../session';
import { saveTuning } from '../storage';
import { DEFAULT_TUNING, TUNING_RANGES, type Tuning } from '../tuning';
import { $ } from './dom';

const COUNTDOWN_MS = 5000;
const TEST_MS = 30_000;
const STALE_MS = 500;

const SLIDERS = Object.keys(DEFAULT_TUNING) as (keyof Tuning)[];

/** The parent's check screen: live numbers, thresholds and the 30 second detection test. */
export class Panel {
  delegate: Delegate | null = null;
  readonly detections = new RateMeter();
  private draws = new RateMeter();
  private pose: Pose | null = null;
  private last: Detection | null = null;
  private test: { start: number; samples: Sample[] } | null = null;
  private view = $<HTMLCanvasElement>('skeleton');
  private report = $('report');
  private countdown = $('countdown');
  private run = $<HTMLButtonElement>('run');

  constructor(private session: Session, private video: HTMLVideoElement, tuning: Tuning) {
    this.run.onclick = () => this.startTest();
    this.addSliders(tuning);
    setInterval(() => this.open && this.updateStats(), 250);
  }

  get open() {
    return !$('panel').hidden;
  }

  toggle() {
    $('panel').hidden = this.open;
    if (this.open) this.updateStats();
    else this.cancelTest();
  }

  get drawRate() {
    return this.draws.rate(performance.now());
  }

  get inferenceMs() {
    return this.last?.inferenceMs ?? 0;
  }

  private get aspect() {
    return this.video.videoHeight ? this.video.videoWidth / this.video.videoHeight : 16 / 9;
  }

  /** Call when detection starts over or stops. */
  reset(delegate: Delegate | null) {
    this.delegate = delegate;
    this.pose = this.last = null;
    this.run.disabled = !delegate;
    this.cancelTest();
  }

  onDetection(detection: Detection) {
    this.last = detection;
    this.pose = pickPlayer(detection.poses, this.aspect);
    this.detections.tick(detection.receivedAt);
    if (this.test && detection.receivedAt >= this.test.start) {
      this.test.samples.push({
        pose: this.pose,
        receivedAt: detection.receivedAt,
        latencyMs: detection.receivedAt - detection.capturedAt,
      });
    }
  }

  onDraw(now: number) {
    this.draws.tick(now);
    this.updateTest(now);
    if (this.open) this.drawSkeleton(now);
  }

  startTest() {
    if (this.run.disabled || !this.open) return;
    this.report.hidden = true;
    this.test = { start: performance.now() + COUNTDOWN_MS, samples: [] };
  }

  private cancelTest() {
    this.test = null;
    this.countdown.hidden = true;
  }

  private updateTest(now: number) {
    if (!this.test) return;
    const { start, samples } = this.test;
    const end = start + TEST_MS;
    if (now >= end) {
      this.showReport(samples, start, end);
      this.cancelTest();
      return;
    }
    this.countdown.hidden = false;
    this.countdown.textContent =
      now < start
        ? t.check.startsIn(Math.ceil((start - now) / 1000))
        : t.check.move(Math.ceil((end - now) / 1000));
  }

  private showReport(samples: Sample[], from: number, to: number) {
    const checks = judge(summarize(samples, from, to, this.aspect));
    const title = document.createElement('h2');
    title.textContent = checks.every((c) => c.pass) ? t.check.passed : t.check.failed;
    const table = document.createElement('table');
    table.createTHead().innerHTML = `<tr><th>${t.check.measure}</th><th>${t.check.result}</th><th>${t.check.limit}</th></tr>`;
    const body = table.createTBody();
    for (const c of checks) {
      const row = body.insertRow();
      row.insertCell().textContent = c.label;
      const value = row.insertCell();
      value.textContent = `${c.pass ? '✓' : '✗'} ${c.value}`;
      value.className = c.pass ? 'good' : 'bad';
      row.insertCell().textContent = c.limit;
    }
    const close = document.createElement('button');
    close.textContent = t.check.close;
    close.onclick = () => (this.report.hidden = true);
    this.report.replaceChildren(title, table, close);
    this.report.hidden = false;
    close.focus();
  }

  private addSliders(tuning: Tuning) {
    for (const key of SLIDERS) {
      const label = document.createElement('label');
      const input = Object.assign(document.createElement('input'), { type: 'range', id: `tune-${key}`, ...stringRange(key) });
      const value = document.createElement('output');
      const show = () => (value.textContent = String(tuning[key]));
      input.value = String(tuning[key]);
      input.oninput = () => {
        tuning[key] = Number(input.value);
        saveTuning(key, tuning[key]);
        show();
      };
      show();
      label.append(t.check[key], input, value);
      $('sliders').append(label);
    }
    $('defaults').onclick = () => {
      for (const key of SLIDERS) {
        const input = $<HTMLInputElement>(`tune-${key}`);
        input.value = String(DEFAULT_TUNING[key]);
        input.dispatchEvent(new Event('input'));
      }
    };
  }

  private drawSkeleton(now: number) {
    const { view, video, pose, last } = this;
    if (!video.videoWidth) return;
    const [w, h] = [view.clientWidth * devicePixelRatio, (view.clientWidth * devicePixelRatio) / this.aspect];
    if (view.width !== Math.round(w) || view.height !== Math.round(h)) {
      view.width = w;
      view.height = h;
    }
    const g = view.getContext('2d')!;
    g.setTransform(-1, 0, 0, 1, w, 0);
    g.drawImage(video, 0, 0, w, h);
    if (!pose || !last || now - last.receivedAt > STALE_MS) return;
    g.lineWidth = h * 0.014;
    g.lineCap = 'round';
    g.strokeStyle = '#ffd44d';
    g.beginPath();
    for (const [from, to] of BONES) {
      const [a, b] = [pose[from], pose[to]];
      if (!a || !b || !isSeen(a) || !isSeen(b)) continue;
      g.moveTo(a.x * w, a.y * h);
      g.lineTo(b.x * w, b.y * h);
    }
    g.stroke();
    g.fillStyle = '#52d6ff';
    for (const i of new Set([0, ...BONES.flat()])) {
      const joint = pose[i];
      if (!joint || !isSeen(joint)) continue;
      g.beginPath();
      g.arc(joint.x * w, joint.y * h, h * 0.018, 0, Math.PI * 2);
      g.fill();
    }
  }

  private updateStats() {
    const now = performance.now();
    const rate = this.detections.rate(now);
    const drawRate = this.draws.rate(now);
    const fresh = this.last && now - this.last.receivedAt < STALE_MS ? this.last : null;
    const pose = fresh ? this.pose : null;
    const part = (key: Part): [string, boolean] => (seesPart(pose, key) ? [t.check.seen, true] : [t.check.unseen, false]);
    const ms = (x: number) => t.check.ms(Math.round(x));
    const { gestures } = this.session;
    const { videoWidth, videoHeight } = this.video;
    const rows: [string, string, boolean?][] = [
      [t.check.detections, rate.toFixed(0), rate >= 20],
      [t.check.frames, drawRate.toFixed(0), drawRate >= 45],
      [t.check.inference, fresh ? ms(fresh.inferenceMs) : '-'],
      [t.check.latency, fresh ? ms(fresh.receivedAt - fresh.capturedAt) : '-'],
      [t.page.runsOn, this.delegate ? (this.delegate === 'GPU' ? t.page.gpu : t.page.cpu) : t.loading],
      [t.check.video, videoWidth ? `${videoWidth}×${videoHeight}` : '-'],
      [t.check.head, ...part('head')],
      [t.check.torso, ...part('torso')],
      [t.check.hands, ...part('hands')],
      [t.check.feet, ...part('feet')],
      [t.check.jump, gestures ? gestures.jumpHeight.toFixed(2) : '-', gestures?.jumping || undefined],
      [t.check.crouch, gestures ? gestures.crouchDepth.toFixed(2) : '-', gestures?.crouching || undefined],
    ];
    $('stats').replaceChildren(
      ...rows.flatMap(([label, value, good]) => {
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dd.textContent = value;
        if (good !== undefined) dd.className = good ? 'good' : 'bad';
        return [dt, dd];
      }),
    );
  }
}

function stringRange(key: keyof Tuning) {
  const { min, max, step } = TUNING_RANGES[key];
  return { min: String(min), max: String(max), step: String(step) };
}
