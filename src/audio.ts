import { lang, t, type LineId } from './i18n';

export type Sound =
  | 'slice' | 'bop' | 'hover' | 'select' | 'tick' | 'go' | 'pop' | 'rainbow' | 'up' | 'down'
  | 'coin' | 'ring' | 'hop' | 'power' | 'crash' | 'smash' | 'good' | 'oops' | 'kick' | 'gold' | 'win';

/** frequency, end frequency, start and length in seconds, wave */
type Note = [from: number, to: number, at: number, length: number, wave?: OscillatorType];

const SOUNDS: Record<Sound, Note[]> = {
  hover: [[520, 520, 0, 0.06]],
  select: [[520, 520, 0, 0.1], [780, 780, 0.09, 0.16]],
  tick: [[440, 440, 0, 0.12]],
  go: [[880, 880, 0, 0.35]],
  pop: [[420, 1100, 0, 0.09]],
  slice: [[1500, 380, 0, 0.1, 'triangle'], [240, 520, 0.05, 0.08]],
  bop: [[330, 110, 0, 0.1, 'triangle'], [700, 1050, 0.07, 0.1]],
  rainbow: [[520, 520, 0, 0.1], [660, 660, 0.07, 0.1], [780, 780, 0.14, 0.1], [1040, 1040, 0.21, 0.2]],
  up: [[300, 760, 0, 0.28]],
  down: [[760, 260, 0, 0.28]],
  good: [[620, 620, 0, 0.09], [930, 930, 0.08, 0.16]],
  oops: [[260, 120, 0, 0.3, 'triangle'], [180, 90, 0.18, 0.3, 'triangle']],
  kick: [[150, 60, 0, 0.12, 'triangle']],
  gold: [[780, 780, 0, 0.1], [980, 980, 0.09, 0.1], [1170, 1170, 0.18, 0.25]],
  coin: [[880, 880, 0, 0.05], [1320, 1320, 0.05, 0.12]],
  ring: [[660, 1320, 0, 0.16], [990, 1980, 0.06, 0.18]],
  hop: [[260, 620, 0, 0.14]],
  power: [[440, 880, 0, 0.12], [660, 1320, 0.1, 0.14], [880, 1760, 0.2, 0.25]],
  crash: [[190, 45, 0, 0.35, 'sawtooth'], [320, 60, 0, 0.2, 'square']],
  smash: [[240, 50, 0, 0.22, 'sawtooth'], [700, 1400, 0.1, 0.2]],
  win: [[520, 520, 0, 0.16], [660, 660, 0.15, 0.16], [780, 780, 0.3, 0.16], [1040, 1040, 0.45, 0.5]],
};

const MELODY = [523, 659, 784, 659, 587, 698, 880, 698, 523, 784, 659, 784, 587, 494, 523, 0];
const BEAT = 0.32;

/** Four bars of eighth notes for the running games. 0 is a rest. */
const RUN_LEAD = [
  659, 0, 659, 784, 0, 880, 784, 0, 659, 0, 587, 659, 0, 0, 494, 0,
  587, 0, 587, 698, 0, 784, 698, 0, 659, 587, 523, 587, 659, 0, 988, 0,
];
const RUN_BASS = [110, 110, 87, 98];
const RUN_BEAT = 0.2;

export type Track = 'lobby' | 'run';

const VOICES = { en: /^en\b/i, he: /^(he|iw)\b/i };

export interface AudioOut {
  /** `pitch` multiplies the frequencies. */
  play(sound: Sound, pitch?: number): void;
  say(line: LineId): void;
  /** `tempo` 1 is the usual speed. */
  music(track: Track | null, tempo?: number): void;
}

/** By language and line, like "en/hands". They replace the computer voice. */
const RECORDINGS = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('./voice/*/*.{mp3,m4a,wav,ogg}', { eager: true, query: '?url', import: 'default' }),
  ).map(([path, url]) => [path.replace(/^\.\/voice\/|\.\w+$/g, ''), url]),
);

export class Speaker implements AudioOut {
  private ctx = new AudioContext();
  private voice = new Audio();
  private musicTimer = 0;
  private nextBeat = 0;
  private beat = 0;
  private track: Track = 'lobby';
  private tempo = 1;

  /** Browsers keep sound off until the first click or key. */
  unlock() {
    void this.ctx.resume();
  }

  play(sound: Sound, pitch = 1) {
    if (this.ctx.state !== 'running') return;
    for (const [from, to, at, length, wave] of SOUNDS[sound]) {
      this.note(from * pitch, to * pitch, this.ctx.currentTime + at, length, 0.2, wave);
    }
  }

  say(line: LineId) {
    if (this.ctx.state !== 'running') return;
    this.voice.pause();
    globalThis.speechSynthesis?.cancel();
    const recording = RECORDINGS[`${lang}/${line}`];
    if (recording) {
      this.voice.src = recording;
      void this.voice.play().catch(() => {}); // Cut off by the next line.
      return;
    }
    // Remote voices would send the text out of the laptop.
    const voice = globalThis.speechSynthesis
      ?.getVoices()
      .find((v) => v.localService && VOICES[lang].test(v.lang));
    if (!voice) return;
    const speech = new SpeechSynthesisUtterance(t.lines[line]);
    speech.voice = voice;
    speech.lang = voice.lang;
    speechSynthesis.speak(speech);
  }

  music(track: Track | null, tempo = 1) {
    clearInterval(this.musicTimer);
    this.musicTimer = 0;
    if (!track) return;
    Object.assign(this, { track, tempo, beat: 0, nextBeat: 0 });
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 200);
  }

  private scheduleMusic() {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // A background tab wakes rarely. Skip what was missed instead of catching up.
    if (this.nextBeat < now) this.nextBeat = now + 0.05;
    const beat = (this.track === 'run' ? RUN_BEAT : BEAT) / this.tempo;
    for (; this.nextBeat < now + 0.5; this.nextBeat += beat) {
      const n = this.beat++;
      if (this.track === 'run') this.runBeat(n, this.nextBeat, beat);
      else {
        const pitch = MELODY[n % MELODY.length]!;
        if (pitch) this.note(pitch, pitch, this.nextBeat, beat * 0.9, 0.035, 'triangle');
      }
    }
  }

  private runBeat(n: number, at: number, beat: number) {
    const lead = RUN_LEAD[n % RUN_LEAD.length]!;
    if (lead) this.note(lead, lead, at, beat * 0.8, 0.018, 'square');
    const bass = RUN_BASS[Math.floor(n / 8) % RUN_BASS.length]! * (n % 2 ? 2 : 1);
    this.note(bass, bass, at, beat * 0.85, 0.07, 'triangle');
    // Drums: a kick on the beat, and a tick after it.
    if (n % 2 === 0) this.note(150, 42, at, 0.13, 0.16);
    else this.note(7000, 5000, at, 0.03, 0.012, 'square');
  }

  private note(from: number, to: number, at: number, length: number, volume: number, wave: OscillatorType = 'sine') {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }
}
