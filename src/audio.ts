import engineCycles from "./assets/engine-v8-cycles.json";
import engineRecordingUrl from "./assets/engine-v8.mp3";
import engineWorkletUrl from "./engineWorklet.js?url&no-inline";
import { Radio } from "./radio";

const MASTER_GAIN = 0.55;

export interface EngineSoundState {
  rpm: number;
  load: number;
  speed: number;
  reversing: boolean;
  braking: boolean;
  /** Inside the cab the engine is muffled; outside it is brighter and louder. */
  inCab: boolean;
  playing: boolean;
  radio: boolean;
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engine: AudioWorkletNode | null = null;
  private engineGain: GainNode | null = null;
  private cabFilter: BiquadFilterNode | null = null;
  private bass: BiquadFilterNode | null = null;
  private bite: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private beepTimer = 0;
  private airCool = 0;
  private wasBraking = false;
  private wasMoving = false;
  muted = false;
  readonly radio = new Radio();

  constructor() {
    // The game loop stops in a hidden tab, so the engine would otherwise drone on.
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, this.ctx.currentTime, 0.03);
    }
  }

  async resume(): Promise<void> {
    if (!this.ctx) this.build();
    if (!this.muted) this.radio.prime();
    if (this.ctx && this.ctx.state !== "running") await this.ctx.resume();
  }

  update(dt: number, state: EngineSoundState): void {
    if (!this.ctx || !this.engineGain || !this.cabFilter || !this.roadGain || !this.bass || !this.bite) return;
    const now = this.ctx.currentTime;
    if (this.engine) {
      this.engine.parameters.get("rpm")?.setTargetAtTime(state.rpm, now, 0.03);
      this.engine.parameters.get("load")?.setTargetAtTime(state.load, now, 0.03);
    }
    const level = (state.inCab ? 0.9 : 1) * (0.8 + 0.2 * state.load);
    this.engineGain.gain.setTargetAtTime(state.playing ? level : 0, now, 0.15);
    this.cabFilter.frequency.setTargetAtTime(state.inCab ? 1800 : 14000, now, 0.12);
    // Off the throttle the exhaust goes soft and dull; pulling makes it deeper and sharper.
    this.bass.gain.setTargetAtTime((state.inCab ? 5 : 3) + 3 * state.load, now, 0.1);
    this.bite.gain.setTargetAtTime(-5 + 7 * state.load, now, 0.1);
    const roll = Math.min(1, Math.abs(state.speed) / 5);
    this.roadGain.gain.setTargetAtTime(state.playing ? roll * 0.09 : 0, now, 0.1);

    this.updateAirBrakes(dt, state);
    this.radio.update(dt, state.radio && !this.muted, state.inCab);

    if (state.reversing && state.playing && !this.muted) {
      this.beepTimer -= dt;
      if (this.beepTimer <= 0) {
        this.beep(state.inCab);
        this.beepTimer = 1;
      }
    } else {
      this.beepTimer = 0;
    }
  }

  /** The compressed-air "pssch" when the truck stops on the brakes, and when they are released. */
  private updateAirBrakes(dt: number, state: EngineSoundState): void {
    this.airCool = Math.max(0, this.airCool - dt);
    const moving = Math.abs(state.speed) > 0.15;
    const stopped = this.wasMoving && !moving && state.braking;
    const released = this.wasBraking && !state.braking && !moving;
    if (state.playing && this.airCool === 0 && (stopped || released)) {
      this.air(stopped ? 0.55 : 0.28, stopped ? 0.2 : 0.13);
      this.airCool = 0.9;
    }
    this.wasMoving = moving;
    this.wasBraking = state.braking;
  }

  private air(duration: number, gain: number): void {
    if (!this.ctx || !this.master || !this.noise || this.muted) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 0.6;
    filter.frequency.setValueAtTime(5200, now);
    filter.frequency.exponentialRampToValueAtTime(2300, now + duration);
    const envelope = this.ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(gain, now + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0005, now + duration);
    source.connect(filter).connect(envelope).connect(this.master);
    source.start(now, Math.random());
    source.stop(now + duration);
  }

  collision(): void {
    this.tone(62, 0.28, 0.3, "square");
    this.air(0.18, 0.25);
  }

  success(): void {
    this.tone(523, 0.12, 0.12, "sine");
    window.setTimeout(() => this.tone(659, 0.12, 0.12, "sine"), 110);
    window.setTimeout(() => this.tone(784, 0.22, 0.14, "sine"), 220);
  }

  private beep(inCab: boolean): void {
    this.tone(1100, 0.42, inCab ? 0.012 : 0.03, "square", 0.36);
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType, hold = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.setValueAtTime(gain, this.ctx.currentTime + hold);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  private build(): void {
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : MASTER_GAIN;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 6;
    master.connect(limiter).connect(ctx.destination);

    const cabFilter = ctx.createBiquadFilter();
    cabFilter.type = "lowpass";
    cabFilter.frequency.value = 1500;
    cabFilter.Q.value = 0.4;
    cabFilter.connect(master);
    const bass = ctx.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 130;
    const bite = ctx.createBiquadFilter();
    bite.type = "highshelf";
    bite.frequency.value = 900;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineGain.connect(bass).connect(bite).connect(cabFilter);

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const road = ctx.createBufferSource();
    road.buffer = noise;
    road.loop = true;
    const roadFilter = ctx.createBiquadFilter();
    roadFilter.type = "lowpass";
    roadFilter.frequency.value = 420;
    const roadGain = ctx.createGain();
    roadGain.gain.value = 0;
    road.connect(roadFilter).connect(roadGain).connect(master);
    road.start();

    this.radio.connect(ctx, master);
    this.ctx = ctx;
    this.master = master;
    this.engineGain = engineGain;
    this.cabFilter = cabFilter;
    this.bass = bass;
    this.bite = bite;
    this.roadGain = roadGain;
    this.noise = noise;
    void this.loadEngine(ctx, engineGain);
  }

  private async loadEngine(ctx: AudioContext, output: AudioNode): Promise<void> {
    try {
      const [recording] = await Promise.all([
        fetch(engineRecordingUrl)
          .then((response) => response.arrayBuffer())
          .then((data) => ctx.decodeAudioData(data)),
        ctx.audioWorklet.addModule(engineWorkletUrl),
      ]);
      this.engine = new AudioWorkletNode(ctx, "truck-engine", {
        numberOfInputs: 0,
        outputChannelCount: [1],
      });
      // Mix the exhaust and front microphones to mono.
      const samples = new Float32Array(recording.length);
      for (let c = 0; c < recording.numberOfChannels; c++) {
        const channel = recording.getChannelData(c);
        for (let i = 0; i < samples.length; i++) samples[i] += channel[i] / recording.numberOfChannels;
      }
      this.engine.port.postMessage({ samples, cycles: engineCycles }, [samples.buffer]);
      this.engine.connect(output);
    } catch (error) {
      // AudioWorklet needs https (or localhost). The game stays playable without engine sound.
      console.warn("Motorljudet kunde inte startas", error);
    }
  }
}
