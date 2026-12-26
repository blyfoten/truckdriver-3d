/**
 * Plays a recorded V8 diesel one engine cycle at a time (AudioWorklet).
 *
 * The recording contains a rev-down and a long idle, and every cycle (two crank turns, eight
 * combustions) is marked. We play consecutive cycles recorded near the wanted engine speed.
 * When the recording drifts away from that speed we cross-fade, in phase, to another cycle that
 * fits.
 * Plain JS because it is loaded as a separate worklet module.
 */

/**
 * Recorded speed for a game rpm. The recorded 12.8 l engine idles at about 690 rpm; playing it
 * slower gives the deeper note of a larger engine idling at 550.
 */
const recordedRpm = (rpm) => 687 + (rpm - 550) * 0.875;
/**
 * The engine was only blipped above this speed, and those cycles hammer. Faster running uses the
 * steady cycles from here up to FAST_FROM + 200, played quicker.
 */
const FAST_FROM = 990;
/** Points in each cycle's loudness table. */
const LEVELS = 64;
/** Keep following the recording while its speed is within this fraction of the wanted one. */
const TOLERANCE = 0.09;
const CANDIDATES = 10;
/** Cross-fade length as a fraction of a cycle. */
const FADE = 0.35;

/** Gain through one cycle that makes its eight firings equally loud. */
function evener(samples, start, length) {
  const power = new Float32Array(LEVELS);
  for (let k = 0; k < LEVELS; k++) {
    // Averaged over about one firing, so the pulse itself keeps its shape.
    const from = Math.floor(start + ((k - 4) / LEVELS) * length);
    const to = Math.floor(start + ((k + 4) / LEVELS) * length);
    for (let i = from; i < to; i++) power[k] += (samples[i] ?? 0) ** 2 / (to - from);
  }
  const mean = power.reduce((a, b) => a + b) / LEVELS;
  return power.map((p) => Math.min(1.8, Math.max(0.4, Math.sqrt(mean / (p + 1e-9)))));
}

class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "rpm", defaultValue: 550, minValue: 300, maxValue: 3000, automationRate: "k-rate" },
      { name: "load", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    this.samples = null;
    this.rpm = 550;
    this.load = 0;
    this.phase = 0;
    /** 0 = as recorded (idle), 1 = all eight firings equally loud (high revs). */
    this.even = 0;
    this.voice = null;
    this.old = null;
    this.clock = 0;
    this.port.onmessage = (event) => this.setRecording(event.data);
  }

  /** `cycles` holds [start s, duration s, rms] per engine cycle, in recording order. */
  setRecording({ samples, cycles }) {
    this.cycles = cycles.map(([start, duration, rms], i) => {
      const next = cycles[i + 1];
      const rpm = 120 / duration;
      // Even out random level differences, but keep the engine louder at higher revs.
      const level = 0.068 + 0.057 * Math.min(1, Math.max(0, (rpm - 700) / 1200));
      return {
        start: start * sampleRate,
        length: duration * sampleRate,
        rpm,
        gain: Math.min(2, Math.max(0.5, level / rms)),
        joined: Boolean(next) && Math.abs(next[0] - start - duration) < 0.002,
        evener: evener(samples, start * sampleRate, duration * sampleRate),
        used: -1e9,
      };
    });
    this.samples = samples;
    this.voice = this.pick(recordedRpm(this.rpm));
  }

  /** A cycle close to the wanted speed that has not been heard for a while. */
  pick(want) {
    // All fast cycles are stretched about equally, so none stands out.
    const fast = want > FAST_FROM + 100;
    const ranked = this.cycles
      .map((cycle, index) => ({
        index,
        off: fast ? (cycle.rpm > FAST_FROM ? 0 : 9) : Math.abs(Math.log(cycle.rpm / want)),
      }))
      .sort((a, b) => a.off - b.off)
      .slice(0, CANDIDATES);
    let best = ranked[0].index;
    let bestScore = Infinity;
    for (const { index, off } of ranked) {
      const age = this.clock - this.cycles[index].used;
      const score = off + 0.5 / (1 + age) + Math.random() * 0.04;
      if (score < bestScore) [best, bestScore] = [index, score];
    }
    return this.enter(best);
  }

  enter(index) {
    this.cycles[index].used = this.clock;
    return { index, cycle: this.cycles[index] };
  }

  nextCycle() {
    this.clock += 1;
    const want = recordedRpm(this.rpm);
    const { index, cycle } = this.voice;
    const next = cycle.joined ? this.cycles[index + 1] : null;
    const fits = want > FAST_FROM + 100 ? next?.rpm > FAST_FROM : Math.abs(next?.rpm / want - 1) < TOLERANCE;
    if (next && fits) {
      this.voice = this.enter(index + 1);
      this.old = null;
    } else {
      this.old = this.voice;
      this.voice = this.pick(want);
    }
  }

  read(cycle, phase) {
    const at = cycle.start + phase * cycle.length;
    const i = Math.floor(at);
    const f = at - i;
    const s = this.samples;
    const a = s[i - 1] ?? 0;
    const b = s[i] ?? 0;
    const c = s[i + 1] ?? 0;
    const d = s[i + 2] ?? 0;
    // Cubic Hermite interpolation
    const value = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    if (this.even === 0) return value * cycle.gain;
    const l = (phase % 1) * LEVELS;
    const k = Math.floor(l);
    const level = cycle.evener[k] + (cycle.evener[(k + 1) % LEVELS] - cycle.evener[k]) * (l - k);
    return value * cycle.gain * (1 + (level - 1) * this.even);
  }

  process(_inputs, outputs, parameters) {
    if (!this.samples) return true;
    const out = outputs[0][0];
    const smooth = 1 - Math.exp(-1 / (0.03 * sampleRate));
    for (let i = 0; i < out.length; i++) {
      this.rpm += (parameters.rpm[0] - this.rpm) * smooth;
      this.load += (parameters.load[0] - this.load) * smooth;
      this.even = Math.min(1, Math.max(0, (this.rpm - 650) / 350));
      this.phase += this.rpm / 120 / sampleRate;
      if (this.phase >= 1) {
        this.phase -= 1;
        this.nextCycle();
      }
      let value = this.read(this.voice.cycle, this.phase);
      if (this.old && this.phase < FADE) {
        const mix = 0.5 - 0.5 * Math.cos((this.phase / FADE) * Math.PI);
        // The outgoing voice carries on past the end of its cycle.
        value = value * mix + this.read(this.old.cycle, 1 + this.phase) * (1 - mix);
      }
      // Pulling hard compresses the peaks a little and makes the engine fuller.
      const revs = Math.min(1, Math.max(0, (this.rpm - 900) / 750));
      const drive = (2.2 + 1.6 * this.load) * (1 + 0.35 * revs);
      out[i] = Math.tanh(value * drive) * (0.8 + 0.1 * this.load);
    }
    return true;
  }
}

registerProcessor("truck-engine", EngineProcessor);
