import type { StageId } from './types';

const SAMPLE_RATE = 22050;

type WaveType = 'square' | 'pulse25' | 'tri' | 'saw' | 'sine';

function seededRand(seed: { v: number }): number {
  seed.v = (seed.v * 1664525 + 1013904223) >>> 0;
  return (seed.v / 0xffffffff) * 2 - 1;
}

function note(name: string): number {
  if (!name || name === '-') return 0;
  const map: Record<string, number> = {
    C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
    'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
  };
  const m = /^([A-G][#b]?)(-?\d)$/.exec(name);
  if (!m) return 0;
  const semi = map[m[1]] ?? 0;
  const oct = Number(m[2]);
  const midi = (oct + 1) * 12 + semi;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function nList(str: string): number[] {
  return str.trim().split(/\s+/).map(note);
}

function sampleWave(phase: number, wave: WaveType): number {
  const s = Math.sin(phase);
  switch (wave) {
    case 'square':
      return s >= 0 ? 0.72 : -0.72;
    case 'pulse25': {
      const p = ((phase / (Math.PI * 2)) % 1 + 1) % 1;
      return p < 0.25 ? 0.8 : -0.35;
    }
    case 'tri':
      return (2 / Math.PI) * Math.asin(s);
    case 'saw': {
      const p = ((phase / (Math.PI * 2)) % 1 + 1) % 1;
      return p * 1.4 - 0.7;
    }
    default:
      return s;
  }
}


// ---------------------------------------------------------------------------
// Main background theme: an ORIGINAL theatrical piano rock-opera, written for
// this game. It borrows only the broad idea of contrasted sections (piano
// ballad -> operatic choir/claps -> hard-rock burst -> quiet coda); melody,
// harmony and arrangement are new and quote nothing.
// 28 bars of 4/4 at 92 bpm (~73 s loop), synthesized note by note.
// ---------------------------------------------------------------------------

type Voice = 'piano' | 'choir' | 'guitar' | 'bass' | 'kick' | 'snare' | 'hat' | 'clap';

interface NoteEvent {
  t: number;      // start, seconds
  dur: number;    // seconds
  freq: number;   // 0 for drums
  voice: Voice;
  vol: number;
}

// Chord per bar: [root, third, fifth] as note names (D minor, theatrical).
const THEME_CHORDS: string[][] = [
  // A. Piano ballad (bars 1-8)
  ['D3', 'F3', 'A3'], ['G3', 'Bb3', 'D4'], ['A2', 'C#3', 'E3'], ['D3', 'F3', 'A3'],
  ['F3', 'A3', 'C4'], ['C3', 'E3', 'G3'], ['G3', 'Bb3', 'D4'], ['A2', 'C#3', 'E3'],
  // B. Operatic choir + claps (bars 9-16)
  ['D3', 'F3', 'A3'], ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['A2', 'C#3', 'E3'],
  ['G3', 'Bb3', 'D4'], ['Eb3', 'G3', 'Bb3'], ['D3', 'F3', 'A3'], ['A2', 'C#3', 'E3'],
  // C. Rock burst (bars 17-24)
  ['D3', 'F3', 'A3'], ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['C3', 'E3', 'G3'],
  ['D3', 'F3', 'A3'], ['G3', 'Bb3', 'D4'], ['A2', 'C#3', 'E3'], ['A2', 'C#3', 'E3'],
  // D. Quiet coda (bars 25-28)
  ['D3', 'F3', 'A3'], ['G3', 'Bb3', 'D4'], ['A2', 'C#3', 'E3'], ['D3', 'F3', 'A3'],
];

// Original lead melody, eighth notes, one string per section.
const THEME_MELODY_A = nList(
  'A4 - F4 G4 A4 - D5 -   Bb4 - G4 A4 Bb4 - A4 - ' +
  'E5 - C#5 D5 E5 - A4 -  D5 - F5 E5 D5 - C#5 - ' +
  'F5 - E5 D5 C5 - A4 -   G4 - Bb4 C5 D5 - E5 - ' +
  'F5 - E5 C#5 D5 - - -   E5 - D5 C#5 A4 - - -',
);
const THEME_MELODY_B = nList(
  'D5 - - A4 F4 - A4 -    D5 - - F5 E5 - D5 - ' +
  'Bb4 - - D5 C5 - Bb4 -  A4 - C#5 E5 A5 - - - ' +
  'G5 - - D5 Bb4 - D5 -   Eb5 - - Bb4 G4 - Bb4 - ' +
  'A5 - G5 F5 E5 - D5 -   C#5 - E5 A4 E5 - - -',
);
const THEME_MELODY_C = nList(
  'D5 D5 F5 D5 A5 G5 F5 E5  D5 D5 F5 D5 E5 F5 G5 - ' +
  'Bb4 Bb4 D5 Bb4 F5 E5 D5 C5 C5 C5 E5 G5 E5 - - - ' +
  'D5 D5 F5 D5 A5 G5 F5 E5  G5 - F5 E5 D5 - Bb4 - ' +
  'A4 C#5 E5 A5 G5 F5 E5 D5 C#5 - E5 - A4 - - -',
);
const THEME_MELODY_D = nList(
  'F4 - A4 D5 - C#5 -     Bb4 - A4 G4 F4 - E4 - ' +
  'E4 - G4 C#5 - A4 -     D5 - - - A4 - - -',
);

function buildThemeEvents(): { events: NoteEvent[]; totalDur: number } {
  const bpm = 92;
  const beat = 60 / bpm;
  const eighth = beat / 2;
  const bars = THEME_CHORDS.length;
  const events: NoteEvent[] = [];
  const add = (t: number, dur: number, freq: number, voice: Voice, vol: number) =>
    events.push({ t, dur, freq, voice, vol });
  const up = (f: number, semis: number) => f * Math.pow(2, semis / 12);

  const melodies = [THEME_MELODY_A, THEME_MELODY_B, THEME_MELODY_C, THEME_MELODY_D];
  const sectionStartBar = [0, 8, 16, 24];

  for (let bar = 0; bar < bars; bar++) {
    const bt = bar * 4 * beat;
    const chord = THEME_CHORDS[bar].map(note);
    const [root, third, fifth] = chord;
    const section = bar < 8 ? 0 : bar < 16 ? 1 : bar < 24 ? 2 : 3;

    if (section === 0 || section === 3) {
      // Piano ballad / coda: rolling arpeggio + soft bass on 1 and 3.
      const arp = [root, fifth, up(root, 12), up(third, 12), up(fifth, 12), up(third, 12), up(root, 12), fifth];
      const vol = section === 0 ? 0.16 : 0.13;
      arp.forEach((f, i) => add(bt + i * eighth, beat * 1.6, f, 'piano', vol));
      add(bt, beat * 1.8, root / 2, 'bass', 0.20);
      add(bt + 2 * beat, beat * 1.8, fifth / 2, 'bass', 0.15);
      if (section === 0 && bar >= 4) {
        add(bt + beat, beat * 0.4, 0, 'hat', 0.05);
        add(bt + 3 * beat, beat * 0.4, 0, 'hat', 0.05);
      }
    } else if (section === 1) {
      // Operatic: staccato choir chord stabs, piano octaves, claps on 2 & 4.
      const stabBeats = bar % 2 === 0 ? [0, 1.5, 2, 3.5] : [0, 1, 2.5, 3];
      for (const sb of stabBeats) {
        for (const f of [up(root, 12), up(third, 12), up(fifth, 12)]) {
          add(bt + sb * beat, beat * 0.55, f, 'choir', 0.11);
        }
        add(bt + sb * beat, beat * 0.7, root / 2, 'piano', 0.20);
        add(bt + sb * beat, beat * 0.7, root, 'piano', 0.14);
      }
      add(bt + beat, beat * 0.5, 0, 'clap', 0.16);
      add(bt + 3 * beat, beat * 0.5, 0, 'clap', 0.16);
      add(bt, beat * 0.5, 0, 'kick', 0.22);
      add(bt + 2 * beat, beat * 0.5, 0, 'kick', 0.22);
      // Rising piano run into the rock section.
      if (bar === 15) {
        const run = nList('D4 E4 F4 G4 A4 Bb4 C#5 D5');
        run.forEach((f, i) => add(bt + i * eighth, beat, f, 'piano', 0.18));
      }
    } else {
      // Rock burst: driving eighth-note bass, power-chord chugs, full kit.
      for (let i = 0; i < 8; i++) {
        add(bt + i * eighth, eighth * 0.95, root / 2, 'bass', 0.26);
        if (i % 2 === 0) {
          add(bt + i * eighth, eighth * 1.4, root, 'guitar', 0.13);
          add(bt + i * eighth, eighth * 1.4, fifth, 'guitar', 0.11);
          add(bt + i * eighth, eighth * 1.4, up(root, 12), 'guitar', 0.09);
        }
        add(bt + i * eighth, eighth * 0.5, 0, 'hat', i % 2 ? 0.07 : 0.045);
      }
      add(bt, beat * 0.5, 0, 'kick', 0.34);
      add(bt + 2 * beat, beat * 0.5, 0, 'kick', 0.34);
      add(bt + 2.5 * beat, beat * 0.5, 0, 'kick', 0.26);
      add(bt + beat, beat * 0.5, 0, 'snare', 0.22);
      add(bt + 3 * beat, beat * 0.5, 0, 'snare', 0.22);
      if (bar === 23) {
        // Drum fill down to the coda.
        for (let i = 0; i < 8; i++) add(bt + 2 * beat + i * eighth * 0.5, eighth * 0.4, 0, 'snare', 0.12 + i * 0.02);
      }
    }

    // Lead melody on top (piano in A/D, choir+piano in B, guitar-ish in C).
    const mel = melodies[section];
    const localBar = bar - sectionStartBar[section];
    for (let i = 0; i < 8; i++) {
      const f = mel[localBar * 8 + i] ?? 0;
      if (!f) continue;
      const t = bt + i * eighth;
      if (section === 1) {
        add(t, beat * 0.95, f, 'choir', 0.16);
        add(t, beat * 0.8, f / 2, 'choir', 0.08);
      } else if (section === 2) {
        add(t, beat * 0.9, f, 'guitar', 0.15);
        add(t, beat * 0.9, f, 'piano', 0.07);
      } else {
        add(t, beat * 1.7, f, 'piano', section === 0 ? 0.20 : 0.17);
      }
    }
  }
  return { events, totalDur: bars * 4 * beat };
}

function renderTheme(ctx: AudioContext): AudioBuffer {
  const { events, totalDur } = buildThemeEvents();
  const total = Math.floor(totalDur * SAMPLE_RATE);
  const buf = ctx.createBuffer(1, total, SAMPLE_RATE);
  const data = buf.getChannelData(0);
  const seed = { v: 987654321 };

  for (const ev of events) {
    const start = Math.floor(ev.t * SAMPLE_RATE);
    const n = Math.min(total - start, Math.floor(ev.dur * SAMPLE_RATE));
    if (n <= 0) continue;
    let phase = 0;
    let prevNoise = 0;
    for (let i = 0; i < n; i++) {
      const lt = i / SAMPLE_RATE;
      const ratio = i / n;
      let v = 0;
      switch (ev.voice) {
        case 'piano': {
          phase += (Math.PI * 2 * ev.freq) / SAMPLE_RATE;
          const env = Math.exp(-2.6 * ratio) * Math.min(1, lt / 0.004);
          v = (Math.sin(phase) + 0.45 * Math.sin(phase * 2) + 0.18 * Math.sin(phase * 3) + 0.06 * Math.sin(phase * 4)) * env;
          break;
        }
        case 'choir': {
          const vib = 1 + Math.sin(lt * Math.PI * 2 * 5.2) * 0.006 * Math.min(1, lt / 0.15);
          phase += (Math.PI * 2 * ev.freq * vib) / SAMPLE_RATE;
          const env = Math.min(1, lt / 0.07) * Math.min(1, (1 - ratio) / 0.25);
          v = (Math.sin(phase) + 0.35 * Math.sin(phase * 2) + 0.12 * Math.sin(phase * 3)) * env;
          break;
        }
        case 'guitar': {
          phase += (Math.PI * 2 * ev.freq) / SAMPLE_RATE;
          const env = Math.exp(-1.8 * ratio) * Math.min(1, lt / 0.003);
          v = Math.tanh(Math.sin(phase) * 2.6 + Math.sin(phase * 2) * 0.7) * env * 0.8;
          break;
        }
        case 'bass': {
          phase += (Math.PI * 2 * ev.freq) / SAMPLE_RATE;
          const env = Math.exp(-1.4 * ratio) * Math.min(1, lt / 0.005);
          v = (Math.sin(phase) + 0.3 * Math.sin(phase * 2)) * env;
          break;
        }
        case 'kick': {
          const f = 130 - 88 * Math.min(1, lt / 0.12);
          phase += (Math.PI * 2 * Math.max(40, f)) / SAMPLE_RATE;
          v = Math.sin(phase) * Math.exp(-9 * lt);
          break;
        }
        case 'snare': {
          const noise = seededRand(seed);
          v = (noise * 0.8 + Math.sin(lt * Math.PI * 2 * 190) * 0.35) * Math.exp(-14 * lt);
          break;
        }
        case 'hat': {
          const noise = seededRand(seed);
          v = (noise - prevNoise) * 0.6 * Math.exp(-30 * lt);
          prevNoise = noise;
          break;
        }
        case 'clap': {
          const noise = seededRand(seed);
          const bursts = Math.exp(-40 * Math.abs(lt - 0.0)) + Math.exp(-40 * Math.abs(lt - 0.03)) + Math.exp(-16 * Math.abs(lt - 0.06));
          v = (noise - prevNoise) * 0.5 * Math.min(1.4, bursts);
          prevNoise = noise;
          break;
        }
      }
      data[start + i] += v * ev.vol;
    }
  }
  // Soft limiting + tiny loop fades so the restart does not click.
  const fadeN = Math.floor(0.02 * SAMPLE_RATE);
  for (let i = 0; i < total; i++) {
    const fade = Math.min(1, i / fadeN, (total - i) / fadeN);
    data[i] = Math.tanh(data[i] * 1.1) * 0.82 * fade;
  }
  return buf;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private stageMusicBuffers = new Map<StageId, AudioBuffer>();
  private currentStage: StageId = 'banana';
  private musicSource: AudioBufferSourceNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private unlocked = false;
  public muted = false;

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (!this.muted && !this.musicSource) {
        this.startMusic(this.currentStage);
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.44;
    this.sfxGain.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.18;
    this.musicGain.connect(this.ctx.destination);
    this.buildSfx();
    this.unlocked = true;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.muted) {
      this.startMusic(this.currentStage);
    }
  }

  public playMusicForStage(stageId: StageId): void {
    this.currentStage = stageId;
    if (!this.unlocked || this.muted || this.musicSource) return;
    this.startMusic(stageId);
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopMusic();
    } else {
      this.unlock();
      if (!this.musicSource) {
        this.startMusic(this.currentStage);
      }
    }
    return this.muted;
  }

  public playSfx(name: string): void {
    if (this.muted || !this.unlocked || !this.ctx || !this.sfxGain) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const pitchJitter = name === 'count' || name === 'go' || name === 'ko_boom' ? 1.0 : 0.94 + Math.random() * 0.12;
    src.playbackRate.value = pitchJitter;
    src.connect(this.sfxGain);
    src.start();
  }

  private getStageMusicBuffer(stageId: StageId): AudioBuffer | null {
    if (!this.ctx) return null;
    const cached = this.stageMusicBuffers.get(stageId);
    if (cached) return cached;
    // Single main theme everywhere (menu and all stages), rendered once.
    const buf = renderTheme(this.ctx);
    this.stageMusicBuffers.set(stageId, buf);
    return buf;
  }

  private startMusic(stageId: StageId): void {
    if (!this.ctx || !this.musicGain || this.musicSource) return;
    const buf = this.getStageMusicBuffer(stageId);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.musicGain);
    src.start();
    this.musicSource = src;
  }

  private stopMusic(): void {
    if (this.musicSource) {
      try {
        this.musicSource.stop();
      } catch {
        // already stopped
      }
      this.musicSource.disconnect();
      this.musicSource = null;
    }
  }

  private makeTone(
    freqA: number,
    freqB: number,
    dur: number,
    vol = 0.5,
    wave: WaveType = 'square',
    noiseMix = 0,
    decayExp = 1.4,
  ): AudioBuffer {
    const n = Math.max(1, Math.floor(dur * SAMPLE_RATE));
    const buf = this.ctx!.createBuffer(1, n, SAMPLE_RATE);
    const data = buf.getChannelData(0);
    let phase = 0;
    const seed = { v: 42 };
    for (let i = 0; i < n; i++) {
      const ratio = i / Math.max(1, n);
      const f = freqA + (freqB - freqA) * ratio;
      phase += (Math.PI * 2 * f) / SAMPLE_RATE;
      let v = sampleWave(phase, wave);
      if (noiseMix > 0) {
        v = v * (1 - noiseMix) + seededRand(seed) * noiseMix;
      }
      const env = Math.pow(1 - ratio, decayExp);
      data[i] = Math.max(-1, Math.min(1, v * env * vol * 0.85));
    }
    return buf;
  }

  private makeArpSfx(freqs: number[], stepDur: number, vol: number, wave: WaveType): AudioBuffer {
    const total = Math.max(1, Math.floor(freqs.length * stepDur * SAMPLE_RATE));
    const buf = this.ctx!.createBuffer(1, total, SAMPLE_RATE);
    const data = buf.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < total; i++) {
      const idx = Math.min(freqs.length - 1, Math.floor(i / (stepDur * SAMPLE_RATE)));
      const local = (i % Math.max(1, Math.floor(stepDur * SAMPLE_RATE))) / Math.max(1, stepDur * SAMPLE_RATE);
      phase += (Math.PI * 2 * freqs[idx]) / SAMPLE_RATE;
      const env = Math.pow(1 - local, 0.85) * Math.pow(1 - i / total, 0.35);
      data[i] = Math.max(-1, Math.min(1, sampleWave(phase, wave) * env * vol));
    }
    return buf;
  }

  private buildSfx(): void {
    const defs: Record<string, [number, number, number, number, WaveType, number, number]> = {
      punch: [240, 68, 0.13, 0.68, 'saw', 0.45, 1.5],
      heavy_punch: [190, 42, 0.24, 0.9, 'saw', 0.55, 1.2],
      swing: [920, 280, 0.1, 0.22, 'sine', 0.58, 1.6],
      jump: [300, 740, 0.14, 0.3, 'pulse25', 0, 1.1],
      double_jump: [420, 1080, 0.16, 0.32, 'pulse25', 0.08, 1.0],
      dash: [520, 140, 0.12, 0.28, 'sine', 0.72, 1.8],
      land: [155, 65, 0.09, 0.34, 'tri', 0.55, 2.0],
      shield: [1180, 860, 0.11, 0.32, 'tri', 0, 1.4],
      shield_break: [1480, 150, 0.48, 0.6, 'square', 0.35, 1.1],
      ko: [175, 34, 0.8, 0.9, 'saw', 0.72, 0.9],
      ko_boom: [140, 26, 0.92, 0.96, 'saw', 0.82, 0.8],
      explosion: [130, 30, 0.7, 0.92, 'sine', 0.86, 1.0],
      count: [660, 660, 0.14, 0.4, 'square', 0, 1.2],
      go: [990, 1320, 0.32, 0.46, 'pulse25', 0, 1.0],
      item_spawn: [880, 1560, 0.2, 0.3, 'tri', 0, 1.2],
      item_pickup: [740, 1240, 0.16, 0.36, 'pulse25', 0, 1.2],
      throw: [520, 1020, 0.14, 0.28, 'sine', 0.3, 1.4],
      crate: [190, 58, 0.22, 0.62, 'sine', 0.72, 1.4],
      final: [392, 1568, 0.58, 0.55, 'square', 0.1, 0.9],
      cannon: [90, 440, 0.4, 0.72, 'sine', 0.58, 1.1],
      ghost: [880, 420, 0.42, 0.28, 'sine', 0, 1.1],
      wind: [300, 520, 0.8, 0.2, 'sine', 0.82, 0.8],
      barrel: [145, 78, 0.2, 0.58, 'sine', 0.52, 1.4],
      grab: [420, 260, 0.12, 0.36, 'tri', 0.25, 1.4],
      combo_ping: [880, 1320, 0.1, 0.26, 'pulse25', 0, 1.8],
      block_hit: [210, 460, 0.11, 0.42, 'square', 0.15, 1.7],
      plant_bite: [340, 95, 0.18, 0.55, 'saw', 0.38, 1.4],
    };
    for (const [k, [fa, fb, d, v, w, nm, dec]] of Object.entries(defs)) {
      this.buffers.set(k, this.makeTone(fa, fb, d, v, w, nm, dec));
    }
    this.buffers.set('coin', this.makeArpSfx([988, 1319], 0.065, 0.36, 'pulse25'));
    this.buffers.set(
      'final_charge',
      this.makeArpSfx([392, 494, 587, 784, 988, 1175], 0.055, 0.42, 'pulse25'),
    );
  }

  public dispose(): void {
    this.stopMusic();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
