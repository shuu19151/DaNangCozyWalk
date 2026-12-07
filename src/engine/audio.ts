// Procedural cozy Web Audio synthesizer:
// - Gentle Vietnamese-inspired pentatonic acoustic plucked loop
// - Ocean wave surf ambience with slow tidal swell
// - Soft sand / stone footsteps
// - Warm dialogue chime

const PENTATONIC_NOTES = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
];

const MELODY_PATTERN = [0, 2, 4, 5, 4, 2, 3, 1, 0, 2, 3, 5, 7, 5, 4, 3];

export class CozyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private surfGain: GainNode | null = null;
  private loopTimer: number | null = null;
  private noteIndex = 0;

  private volume = 0.65;
  private muted = false;
  private running = false;

  public unlockAndStart() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.setupSurfAmbience();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.running) {
      this.running = true;
      this.scheduleNextNote();
    }
  }

  private setupSurfAmbience() {
    if (!this.ctx || !this.masterGain) return;
    // Generate 3 seconds of warm pink-ish ocean noise buffer
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.45;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buffer;
    noiseSrc.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;

    this.surfGain = this.ctx.createGain();
    this.surfGain.gain.value = 0.085;

    // Gentle wave swell LFO (~7.5 second period)
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.045;
    lfo.connect(lfoGain);
    lfoGain.connect(this.surfGain.gain);
    lfo.start();

    noiseSrc.connect(filter);
    filter.connect(this.surfGain);
    this.surfGain.connect(this.masterGain);
    noiseSrc.start();
  }

  private scheduleNextNote() {
    if (!this.running) return;
    if (this.ctx && this.masterGain && this.ctx.state === 'running' && !this.muted) {
      const freq = PENTATONIC_NOTES[MELODY_PATTERN[this.noteIndex % MELODY_PATTERN.length]];
      this.playPluck(freq, 0.085, 1.35);
      // Add warm bass fifth every 4 notes
      if (this.noteIndex % 4 === 0) {
        this.playPluck(freq * 0.5, 0.06, 1.9);
      }
      this.noteIndex++;
    }
    this.loopTimer = window.setTimeout(() => this.scheduleNextNote(), 780);
  }

  private playPluck(freq: number, peakGain: number, duration: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const oscHarm = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    oscHarm.type = 'sine';
    oscHarm.frequency.setValueAtTime(freq * 2, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const harmGain = this.ctx.createGain();
    harmGain.gain.value = 0.28;

    osc.connect(filter);
    oscHarm.connect(harmGain);
    harmGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    oscHarm.start(now);
    osc.stop(now + duration + 0.05);
    oscHarm.stop(now + duration + 0.05);
  }

  public playFootstep(onSand: boolean) {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const pitchJitter = 0.92 + Math.random() * 0.16;

    osc.type = onSand ? 'sine' : 'triangle';
    const baseFreq = onSand ? 115 : 185;
    osc.frequency.setValueAtTime(baseFreq * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.07);

    gain.gain.setValueAtTime(onSand ? 0.045 : 0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private createNoiseBurst(durationSec: number): AudioBufferSourceNode | null {
    if (!this.ctx) return null;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * durationSec));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    return src;
  }

  public playWaterSplash(intensity: 'soft' | 'enter' | 'exit' = 'soft') {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const duration = intensity === 'enter' ? 0.34 : intensity === 'exit' ? 0.26 : 0.16;
    const src = this.createNoiseBurst(duration);
    if (!src) return;

    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = intensity === 'soft' ? 1.4 : 0.9;
    const startFreq = (intensity === 'enter' ? 1150 : 920) * (0.9 + Math.random() * 0.2);
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + duration);

    const gain = this.ctx.createGain();
    const peak = intensity === 'enter' ? 0.085 : intensity === 'exit' ? 0.065 : 0.038;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playSwimStroke() {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const duration = 0.28;
    const src = this.createNoiseBurst(duration);
    if (!src) return;

    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const baseFreq = 580 + Math.random() * 140;
    filter.frequency.setValueAtTime(baseFreq * 0.55, now);
    filter.frequency.linearRampToValueAtTime(baseFreq, now + 0.09);
    filter.frequency.exponentialRampToValueAtTime(210, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.048, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playUiChime(higher = false) {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    this.playPluck(higher ? 659.25 : 523.25, 0.09, 0.35);
  }

  public playZoneChime() {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    this.playPluck(659.25, 0.045, 0.48);
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setPaused(paused: boolean) {
    if (!this.masterGain || !this.ctx) return;
    const target = paused || this.muted ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  public dispose() {
    this.running = false;
    if (this.loopTimer !== null) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
