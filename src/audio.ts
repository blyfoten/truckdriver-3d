export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private idleOsc: OscillatorNode | null = null;
  private idleGain: GainNode | null = null;
  private beepTimer = 0;
  muted = false;
  private started = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.22;
  }

  async resume(): Promise<void> {
    if (!this.ctx) this.build();
    if (this.ctx && this.ctx.state !== "running") await this.ctx.resume();
    this.started = true;
  }

  update(dt: number, speed: number, reversing: boolean, playing: boolean): void {
    if (!this.ctx || !this.idleGain || !this.idleOsc || !this.started) return;
    const rpm = 0.18 + Math.min(1, Math.abs(speed) / 7) * 0.55;
    this.idleOsc.frequency.setTargetAtTime(48 + rpm * 42, this.ctx.currentTime, 0.08);
    this.idleGain.gain.setTargetAtTime(playing ? 0.07 + rpm * 0.05 : 0.02, this.ctx.currentTime, 0.1);

    if (reversing && playing && !this.muted) {
      this.beepTimer -= dt;
      if (this.beepTimer <= 0) {
        this.beep();
        this.beepTimer = 0.55;
      }
    } else {
      this.beepTimer = 0;
    }
  }

  collision(): void {
    this.tone(90, 0.12, 0.18, "square");
  }

  success(): void {
    this.tone(523, 0.12, 0.12, "sine");
    window.setTimeout(() => this.tone(659, 0.12, 0.12, "sine"), 110);
    window.setTimeout(() => this.tone(784, 0.22, 0.14, "sine"), 220);
  }

  private beep(): void {
    this.tone(980, 0.09, 0.08, "square");
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType): void {
    if (!this.ctx || !this.master || this.muted) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = gain;
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  private build(): void {
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.22;
    master.connect(ctx.destination);

    const idleOsc = ctx.createOscillator();
    idleOsc.type = "sawtooth";
    idleOsc.frequency.value = 52;
    const idleFilter = ctx.createBiquadFilter();
    idleFilter.type = "lowpass";
    idleFilter.frequency.value = 280;
    const idleGain = ctx.createGain();
    idleGain.gain.value = 0.04;
    idleOsc.connect(idleFilter);
    idleFilter.connect(idleGain);
    idleGain.connect(master);
    idleOsc.start();

    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.4;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = 180;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.03;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);
    noise.start();

    this.ctx = ctx;
    this.master = master;
    this.idleOsc = idleOsc;
    this.idleGain = idleGain;
  }
}
