import type { StageId } from './types';

const SAMPLE_RATE = 22050;

type WaveType = 'square' | 'pulse25' | 'tri' | 'saw' | 'sine';

interface StageMusicDef {
  bpm: number;
  leadWave: WaveType;
  harmonyWave: WaveType;
  bassWave: WaveType;
  lead: number[];      // 64 eighth notes (8 bars of 4/4)
  harmony: number[];   // 64 eighth notes
  bass: number[];      // 32 quarter notes (8 bars)
  chords: number[][];  // 16 half-bar chords for arpeggiator
  drumPattern: string; // 32 sixteenth/eighth steps
  swing: number;
}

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

// 6 completely original 8-bar chiptune themes tailored to each stage
const STAGE_MUSIC_BASE: Record<Exclude<StageId, 'colina' | 'playa' | 'ruinas'>, StageMusicDef> = {
  // Jungle Japes — upbeat sunny island groove
  banana: {
    bpm: 138,
    leadWave: 'pulse25',
    harmonyWave: 'tri',
    bassWave: 'tri',
    swing: 0.04,
    lead: nList(
      'C5 - E5 G5 A5 - G5 E5   D5 - F5 A5 G5 - E5 - ' +
      'C5 - E5 G5 C6 - B5 A5   G5 - E5 D5 C5 - - - ' +
      'F5 - A5 C6 B5 - A5 G5   E5 - G5 B5 A5 - G5 - ' +
      'D5 - F5 A5 G5 - F5 E5   D5 - G5 B4 C5 - - -',
    ),
    harmony: nList(
      'G4 - C5 E5 F5 - E5 C5   A4 - D5 F5 E5 - C5 - ' +
      'G4 - C5 E5 G5 - F5 E5   D5 - C5 B4 G4 - - - ' +
      'C5 - F5 A5 G5 - F5 E5   C5 - E5 G5 F5 - E5 - ' +
      'A4 - D5 F5 E5 - D5 C5   B4 - D5 G4 G4 - - -',
    ),
    bass: nList(
      'C3 G2 C3 G2   D3 A2 G2 B2 ' +
      'C3 G2 A2 E2   G2 D3 C3 G2 ' +
      'F2 C3 G2 D3   E2 B2 A2 E2 ' +
      'D3 A2 F2 C3   G2 B2 C3 -',
    ),
    chords: [
      ['C4', 'E4', 'G4'], ['C4', 'E4', 'G4'], ['D4', 'F4', 'A4'], ['G3', 'B3', 'D4'],
      ['C4', 'E4', 'G4'], ['A3', 'C4', 'E4'], ['G3', 'B3', 'D4'], ['C4', 'E4', 'G4'],
      ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4'], ['E3', 'G3', 'B3'], ['A3', 'C4', 'E4'],
      ['D4', 'F4', 'A4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4'], ['C4', 'E4', 'G4'],
    ].map((c) => c.map(note)),
    drumPattern: 'K.h.S.hK K.h.S.hk',
  },
  // La cazuela de fabada — bouncy Asturian-inspired folk jig in G major
  faba: {
    bpm: 144,
    leadWave: 'square',
    harmonyWave: 'tri',
    bassWave: 'tri',
    swing: 0.06,
    lead: nList(
      'G5 A5 B5 G5 C6 - B5 A5   G5 F#5 E5 D5 E5 - G5 - ' +
      'A5 B5 C6 A5 D6 - C6 B5   A5 G5 F#5 E5 D5 - - - ' +
      'B5 - G5 A5 B5 D6 C6 B5   A5 - F#5 G5 A5 C6 B5 A5 ' +
      'G5 A5 B5 C6 D6 - B5 G5   A5 - F#5 D5 G5 - - -',
    ),
    harmony: nList(
      'D5 - G5 D5 G5 - G5 F#5  D5 - B4 B4 C5 - E5 - ' +
      'F#5 - A5 F#5 A5 - A5 G5 F#5 - D5 C5 B4 - - - ' +
      'G5 - D5 F#5 G5 B5 A5 G5 F#5 - D5 E5 F#5 A5 G5 F#5 ' +
      'D5 - G5 A5 B5 - G5 D5   F#5 - D5 A4 D5 - - -',
    ),
    bass: nList(
      'G2 D3 C3 G2   G2 D3 E2 B2 ' +
      'D3 A2 D3 F#2  A2 E2 D3 A2 ' +
      'G2 B2 C3 G2   D3 A2 D3 F#2 ' +
      'G2 D3 B2 G2   D3 A2 G2 -',
    ),
    chords: [
      ['G3', 'B3', 'D4'], ['C4', 'E4', 'G4'], ['G3', 'B3', 'D4'], ['E3', 'G3', 'B3'],
      ['D4', 'F#4', 'A4'], ['D4', 'F#4', 'A4'], ['A3', 'C4', 'E4'], ['D4', 'F#4', 'A4'],
      ['G3', 'B3', 'D4'], ['C4', 'E4', 'G4'], ['D4', 'F#4', 'A4'], ['D4', 'F#4', 'A4'],
      ['G3', 'B3', 'D4'], ['B3', 'D4', 'G4'], ['D4', 'F#4', 'A4'], ['G3', 'B3', 'D4'],
    ].map((c) => c.map(note)),
    drumPattern: 'K.hS.hK. K.hS.hkh',
  },
  // La taquería — festive fiery harmonic groove in D harmonic minor / A7
  mexican: {
    bpm: 140,
    leadWave: 'saw',
    harmonyWave: 'pulse25',
    bassWave: 'tri',
    swing: 0.03,
    lead: nList(
      'A5 - Bb5 A5 G5 - F5 E5   D5 - F5 A5 D6 - - - ' +
      'C#6 - D6 C#6 Bb5 - A5 G5 A5 - - - - - - - ' +
      'D6 - A5 F5 E5 - G5 Bb5   A5 - G5 F5 E5 - A4 - ' +
      'F5 - G5 A5 Bb5 - A5 G5   F5 - E5 C#5 D5 - - -',
    ),
    harmony: nList(
      'F5 - G5 F5 E5 - D5 C#5  A4 - D5 F5 A5 - - - ' +
      'A5 - Bb5 A5 G5 - F5 E5  E5 - - - - - - - ' +
      'A5 - F5 D5 C#5 - E5 G5  F5 - E5 D5 C#5 - - - ' +
      'D5 - E5 F5 G5 - F5 E5   D5 - C#5 A4 A4 - - -',
    ),
    bass: nList(
      'D3 A2 D3 A2   D3 A2 F2 A2 ' +
      'A2 E2 A2 E2   A2 C#3 E3 A2 ' +
      'D3 A2 G2 Bb2  A2 E2 A2 C#3 ' +
      'Bb2 F2 G2 D3  A2 E2 D3 -',
    ),
    chords: [
      ['D4', 'F4', 'A4'], ['D4', 'F4', 'A4'], ['D4', 'F4', 'A4'], ['D4', 'F4', 'A4'],
      ['A3', 'C#4', 'E4'], ['A3', 'C#4', 'E4'], ['A3', 'C#4', 'E4'], ['A3', 'C#4', 'E4'],
      ['D4', 'F4', 'A4'], ['G3', 'Bb3', 'D4'], ['A3', 'C#4', 'E4'], ['A3', 'C#4', 'E4'],
      ['Bb3', 'D4', 'F4'], ['G3', 'Bb3', 'D4'], ['A3', 'C#4', 'E4'], ['D4', 'F4', 'A4'],
    ].map((c) => c.map(note)),
    drumPattern: 'K.hkS.hK .hK.S.hk',
  },
  // El llagar de sidra — brisk sparkling ciderhouse dance in F major
  sidra: {
    bpm: 148,
    leadWave: 'pulse25',
    harmonyWave: 'square',
    bassWave: 'tri',
    swing: 0.05,
    lead: nList(
      'F5 - G5 A5 C6 A5 G5 F5   Bb5 - A5 G5 A5 - - - ' +
      'C6 - D6 C6 Bb5 A5 G5 F5  E5 - G5 Bb5 C6 - - - ' +
      'A5 - F5 G5 A5 C6 D6 C6   Bb5 - G5 A5 Bb5 - D6 - ' +
      'C6 A5 F5 G5 A5 - G5 E5   F5 - C5 A4 F5 - - -',
    ),
    harmony: nList(
      'C5 - E5 F5 A5 F5 E5 C5   G5 - F5 E5 F5 - - - ' +
      'A5 - Bb5 A5 G5 F5 E5 D5  C5 - E5 G5 A5 - - - ' +
      'F5 - C5 E5 F5 A5 Bb5 A5  G5 - D5 F5 G5 - Bb5 - ' +
      'A5 F5 C5 E5 F5 - E5 C5   C5 - A4 F4 C5 - - -',
    ),
    bass: nList(
      'F2 C3 F2 A2   Bb2 F2 F2 C3 ' +
      'F2 C3 Bb2 F2  C3 G2 C3 E2 ' +
      'F2 C3 A2 F2   Bb2 F2 G2 D3 ' +
      'F2 C3 C3 G2   F2 C3 F2 -',
    ),
    chords: [
      ['F3', 'A3', 'C4'], ['F3', 'A3', 'C4'], ['Bb3', 'D4', 'F4'], ['F3', 'A3', 'C4'],
      ['F3', 'A3', 'C4'], ['Bb3', 'D4', 'F4'], ['C4', 'E4', 'G4'], ['C4', 'E4', 'G4'],
      ['F3', 'A3', 'C4'], ['A3', 'C4', 'F4'], ['Bb3', 'D4', 'F4'], ['G3', 'Bb3', 'D4'],
      ['F3', 'A3', 'C4'], ['C4', 'E4', 'G4'], ['F3', 'A3', 'C4'], ['F3', 'A3', 'C4'],
    ].map((c) => c.map(note)),
    drumPattern: 'K.hS K.hS K.hS KhSS',
  },
  // La mansión — playful spooky minor-key boss groove in E minor
  papita: {
    bpm: 128,
    leadWave: 'square',
    harmonyWave: 'saw',
    bassWave: 'pulse25',
    swing: 0.02,
    lead: nList(
      'E5 - G5 B5 A#5 B5 G5 -   E5 - F#5 G5 A5 - - - ' +
      'B5 - C6 B5 A5 - G5 F#5   E5 - B4 D#5 E5 - - - ' +
      'G5 - B5 E6 D#6 - C6 B5   A5 - C6 E6 D#6 - B5 - ' +
      'C6 B5 A5 G5 F#5 - A5 D#5 E5 - - - - - - -',
    ),
    harmony: nList(
      'B4 - E5 G5 F#5 G5 E5 -   B4 - D5 E5 F#5 - - - ' +
      'G5 - A5 G5 F#5 - E5 D#5  B4 - G4 B4 B4 - - - ' +
      'E5 - G5 B5 B5 - A5 G5    F#5 - A5 C6 B5 - G5 - ' +
      'A5 G5 F#5 E5 D#5 - F#5 B4 B4 - - - - - - -',
    ),
    bass: nList(
      'E2 B2 E2 B2   C2 G2 D2 A2 ' +
      'G2 D3 A2 E2   B2 F#2 E2 B2 ' +
      'E2 B2 C2 G2   A2 E2 B2 F#2 ' +
      'C2 G2 B2 D#2  E2 B2 E2 -',
    ),
    chords: [
      ['E3', 'G3', 'B3'], ['E3', 'G3', 'B3'], ['C3', 'E3', 'G3'], ['D3', 'F#3', 'A3'],
      ['G3', 'B3', 'D4'], ['A3', 'C4', 'E4'], ['B3', 'D#4', 'F#4'], ['E3', 'G3', 'B3'],
      ['E3', 'G3', 'B3'], ['C3', 'E3', 'G3'], ['A3', 'C4', 'E4'], ['B3', 'D#4', 'F#4'],
      ['C3', 'E3', 'G3'], ['B3', 'D#4', 'F#4'], ['E3', 'G3', 'B3'], ['E3', 'G3', 'B3'],
    ].map((c) => c.map(note)),
    drumPattern: 'K..h S.hK K.h. S.hh',
  },
  // Colinas de la Patrulla — bright, bouncy sunny platformer theme in G/C major
  colinas: {
    bpm: 150,
    leadWave: 'square',
    harmonyWave: 'pulse25',
    bassWave: 'tri',
    swing: 0.04,
    lead: nList(
      'E5 G5 A5 G5 C6 - B5 G5   F5 A5 G5 E5 D5 - - - ' +
      'E5 G5 B5 A5 D6 - C6 A5   G5 E5 F5 D5 C5 - - - ' +
      'A5 - C6 B5 G5 - E5 G5    A5 - F5 G5 E5 - C5 - ' +
      'D5 F5 A5 B5 C6 - A5 G5   F5 - D5 B4 C5 - - -',
    ),
    harmony: nList(
      'C5 E5 F5 E5 G5 - G5 E5   D5 F5 E5 C5 B4 - - - ' +
      'C5 E5 G5 F5 A5 - G5 F5   E5 C5 D5 B4 G4 - - - ' +
      'F5 - A5 G5 E5 - C5 E5    F5 - D5 E5 C5 - G4 - ' +
      'B4 D5 F5 G5 A5 - F5 E5   D5 - B4 G4 G4 - - -',
    ),
    bass: nList(
      'C3 G2 F2 G2   C3 G2 G2 D3 ' +
      'C3 E2 F2 C3   G2 D3 C3 G2 ' +
      'F2 C3 C3 G2   F2 D3 C3 G2 ' +
      'D3 G2 F2 C3   G2 D3 C3 -',
    ),
    chords: [
      ['C4', 'E4', 'G4'], ['F3', 'A3', 'C4'], ['C4', 'E4', 'G4'], ['G3', 'B3', 'D4'],
      ['C4', 'E4', 'G4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4'], ['C4', 'E4', 'G4'],
      ['F3', 'A3', 'C4'], ['C4', 'E4', 'G4'], ['F3', 'A3', 'C4'], ['C4', 'E4', 'G4'],
      ['D4', 'F4', 'A4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4'], ['C4', 'E4', 'G4'],
    ].map((c) => c.map(note)),
    drumPattern: 'K.hS K.hK K.hS Khhk',
  },
};

const STAGE_MUSIC: Record<StageId, StageMusicDef> = {
  ...STAGE_MUSIC_BASE,
  colina: { ...STAGE_MUSIC_BASE.colinas, bpm: 134 },
  playa: { ...STAGE_MUSIC_BASE.banana, bpm: 126 },
  ruinas: { ...STAGE_MUSIC_BASE.papita, bpm: 104 },
};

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
    this.musicGain.gain.value = 0.16;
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
    if (this.currentStage === stageId && this.musicSource) return;
    this.currentStage = stageId;
    if (!this.unlocked || this.muted) return;
    this.stopMusic();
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
    const buf = this.synthesizeStageTrack(STAGE_MUSIC[stageId]);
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

  private synthesizeStageTrack(def: StageMusicDef): AudioBuffer {
    const beat = 60 / def.bpm;
    const eighthDur = beat * 0.5;
    const sixteenthDur = beat * 0.25;
    const bars = 8;
    const total = Math.floor(beat * 4 * bars * SAMPLE_RATE);
    const buf = this.ctx!.createBuffer(1, total, SAMPLE_RATE);
    const data = buf.getChannelData(0);
    const drums = def.drumPattern.replace(/\s+/g, '');
    const noiseSeed = { v: 1337 };

    let leadPhase = 0;
    let harmPhase = 0;
    let bassPhase = 0;
    let arpPhase = 0;
    let kickPhase = 0;

    for (let i = 0; i < total; i++) {
      const t = i / SAMPLE_RATE;
      const beatPos = t / beat;
      const eighthIdx = Math.floor(t / eighthDur) % def.lead.length;
      const eighthFrac = (t % eighthDur) / eighthDur;
      const swingOffset = eighthIdx % 2 === 1 ? def.swing : 0;
      const quarterIdx = Math.floor(t / beat) % def.bass.length;
      const quarterFrac = (t % beat) / beat;
      const chordIdx = Math.floor(t / (beat * 2)) % def.chords.length;
      const arpStep = Math.floor(t / sixteenthDur) % 3;
      const arpFrac = (t % sixteenthDur) / sixteenthDur;
      const drumIdx = Math.floor(t / sixteenthDur) % drums.length;
      const drumChar = drums[drumIdx] ?? '.';
      const drumFrac = (t % sixteenthDur) / sixteenthDur;

      let v = 0;

      // Lead melody with crisp envelope and gentle vibrato on sustained notes
      const lf = def.lead[eighthIdx] ?? 0;
      if (lf > 0 && eighthFrac >= swingOffset) {
        const vib = 1 + Math.sin(t * 28) * 0.004 * Math.min(1, eighthFrac * 2);
        leadPhase += (Math.PI * 2 * lf * vib) / SAMPLE_RATE;
        const env = Math.pow(1 - Math.min(1, (eighthFrac - swingOffset) * 1.05), 0.55);
        v += sampleWave(leadPhase, def.leadWave) * env * 0.25;
      }

      // Harmony / counter-melody
      const hf = def.harmony[eighthIdx] ?? 0;
      if (hf > 0) {
        harmPhase += (Math.PI * 2 * hf) / SAMPLE_RATE;
        const env = Math.pow(1 - eighthFrac, 0.72);
        v += sampleWave(harmPhase, def.harmonyWave) * env * 0.12;
      }

      // Punchy bassline
      const bf = def.bass[quarterIdx] ?? 0;
      if (bf > 0) {
        bassPhase += (Math.PI * 2 * bf) / SAMPLE_RATE;
        const env = 0.75 * Math.pow(1 - quarterFrac, 0.35) + 0.25;
        v += sampleWave(bassPhase, def.bassWave) * env * 0.32;
      }

      // Subtle chord arpeggiator shimmer
      const chord = def.chords[chordIdx];
      if (chord && chord.length > 0) {
        const af = chord[arpStep % chord.length];
        arpPhase += (Math.PI * 2 * af) / SAMPLE_RATE;
        const env = Math.pow(1 - arpFrac, 1.2);
        v += sampleWave(arpPhase, 'tri') * env * 0.095;
      }

      // Percussion (Kick, Snare, Hi-Hat)
      if (drumChar === 'K') {
        const kf = 140 - drumFrac * 96;
        kickPhase += (Math.PI * 2 * Math.max(42, kf)) / SAMPLE_RATE;
        v += Math.sin(kickPhase) * Math.pow(1 - drumFrac, 2.2) * 0.36;
      } else if (drumChar === 'S') {
        const n = seededRand(noiseSeed);
        v += n * Math.pow(1 - drumFrac, 2.6) * 0.24;
      } else if (drumChar === 'h' || drumChar === 'k') {
        const n = seededRand(noiseSeed);
        const level = drumChar === 'h' ? 0.09 : 0.14;
        v += n * Math.pow(1 - drumFrac, 4.5) * level;
      }

      // Soft peak limiting + subtle fade-in/out to prevent loop clicks
      const fade = Math.min(1, beatPos * 16, ((bars * 4) - beatPos) * 16);
      data[i] = Math.tanh(v * 1.15) * 0.78 * Math.max(0, fade);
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
