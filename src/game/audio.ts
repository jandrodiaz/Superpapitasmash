const SAMPLE_RATE = 22050;

type WaveType = 'square' | 'tri' | 'sine';

function seededRand(seed: { v: number }): number {
  seed.v = (seed.v * 1664525 + 1013904223) >>> 0;
  return (seed.v / 0xffffffff) * 2 - 1;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private musicBuffer: AudioBuffer | null = null;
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
        this.startMusic();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.45;
    this.sfxGain.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.14;
    this.musicGain.connect(this.ctx.destination);
    this.buildAll();
    this.unlocked = true;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.muted) {
      this.startMusic();
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopMusic();
    } else {
      this.unlock();
      if (!this.musicSource) {
        this.startMusic();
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
    src.playbackRate.value = 0.94 + Math.random() * 0.13;
    src.connect(this.sfxGain);
    src.start();
  }

  private startMusic(): void {
    if (!this.ctx || !this.musicBuffer || !this.musicGain || this.musicSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.musicBuffer;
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
      let v = 0;
      if (wave === 'square') {
        v = Math.sin(phase) >= 0 ? 0.65 : -0.65;
      } else if (wave === 'tri') {
        v = Math.asin(Math.sin(phase)) * 0.9;
      } else {
        v = Math.sin(phase);
      }
      if (noiseMix > 0) {
        v = v * (1 - noiseMix) + seededRand(seed) * noiseMix;
      }
      const env = Math.pow(1 - i / n, 1.4);
      data[i] = Math.max(-1, Math.min(1, v * env * vol * 0.85));
    }
    return buf;
  }

  private makeMelody(): AudioBuffer {
    const bpm = 132;
    const beat = 60 / bpm;
    const bars = 4;
    const total = Math.floor(beat * 4 * bars * SAMPLE_RATE);
    const buf = this.ctx!.createBuffer(1, total, SAMPLE_RATE);
    const data = buf.getChannelData(0);
    const lead = [
      523, 0, 587, 659, 784, 0, 659, 587,
      523, 0, 440, 523, 587, 0, 0, 0,
      659, 0, 784, 880, 784, 659, 587, 523,
      587, 659, 523, 0, 392, 0, 0, 0,
    ];
    const bass = [
      131, 196, 165, 196, 147, 220, 175, 220,
      131, 196, 165, 196, 98, 147, 131, 0,
    ];
    for (let i = 0; i < total; i++) {
      const t = i / SAMPLE_RATE;
      const eighth = Math.floor(t / (beat * 0.5)) % lead.length;
      const quarter = Math.floor(t / beat) % bass.length;
      let v = 0;
      if (lead[eighth] > 0) {
        const lt = (t % (beat * 0.5)) / (beat * 0.5);
        v += (Math.sin(Math.PI * 2 * lead[eighth] * t) >= 0 ? 0.5 : -0.5) * Math.pow(1 - lt, 0.7) * 0.34;
      }
      if (bass[quarter] > 0) {
        v += Math.sin(Math.PI * 2 * bass[quarter] * t) * 0.4;
      }
      const bt = (t % beat) / beat;
      if (bt < 0.06) {
        v += Math.sin(Math.PI * 2 * 6200 * t) * (0.06 - bt) * 1.4;
      }
      data[i] = Math.max(-1, Math.min(1, v * 0.72));
    }
    return buf;
  }

  private buildAll(): void {
    const defs: Record<string, [number, number, number, number, WaveType, number]> = {
      punch: [220, 70, 0.13, 0.65, 'sine', 0.45],
      swing: [900, 300, 0.11, 0.22, 'sine', 0.55],
      jump: [320, 760, 0.16, 0.32, 'square', 0],
      shield: [1150, 900, 0.12, 0.3, 'tri', 0],
      shield_break: [1400, 180, 0.45, 0.55, 'square', 0.35],
      ko: [160, 38, 0.75, 0.85, 'sine', 0.75],
      explosion: [120, 32, 0.65, 0.9, 'sine', 0.85],
      count: [660, 660, 0.14, 0.4, 'square', 0],
      go: [990, 1320, 0.32, 0.45, 'square', 0],
      item_spawn: [880, 1560, 0.2, 0.3, 'tri', 0],
      item_pickup: [740, 1180, 0.16, 0.36, 'tri', 0],
      throw: [500, 980, 0.14, 0.28, 'sine', 0.3],
      crate: [180, 60, 0.22, 0.6, 'sine', 0.7],
      final: [392, 1568, 0.55, 0.5, 'square', 0],
      cannon: [90, 420, 0.4, 0.7, 'sine', 0.6],
      ghost: [880, 440, 0.4, 0.28, 'sine', 0],
      wind: [300, 520, 0.8, 0.2, 'sine', 0.8],
      barrel: [140, 80, 0.2, 0.55, 'sine', 0.5],
      grab: [420, 260, 0.12, 0.35, 'tri', 0.25],
    };
    for (const [k, [fa, fb, d, v, w, nm]] of Object.entries(defs)) {
      this.buffers.set(k, this.makeTone(fa, fb, d, v, w, nm));
    }
    this.musicBuffer = this.makeMelody();
  }

  public dispose(): void {
    this.stopMusic();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
