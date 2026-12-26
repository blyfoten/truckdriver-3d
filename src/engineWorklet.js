/**
 * Plays a recorded V8 diesel one engine cycle at a time (AudioWorklet).
 *
 * The recording contains a rev-down and a long idle, and every cycle (two crank turns, eight
 * combustions) is marked. We play consecutive cycles recorded near the wanted engine speed.
 * When the recording drifts away from that speed we cross-fade, in phase, to another cycle that
 * fits. Real cycles are only ever resampled slightly, so nothing sounds like a sped-up loop.
 * Plain JS because it is loaded as a separate worklet module.
 */

/**
 * Recorded rpm per game rpm. The recorded 12.8 l engine idles at about 690 rpm; playing it
 * slower gives the deeper note of a larger engine idling at 550.
 */
const RPM_SCALE = 1.25;
/** Keep following the recording while its speed is within this fraction of the wanted one. */
const TOLERANCE = 0.09;
const CANDIDATES = 10;
/** Cross-fade length as a fraction of a cycle. */
const FADE = 0.35;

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
        used: -1e9,
      };
    });
    this.samples = samples;
    this.voice = this.pick(this.rpm * RPM_SCALE);
  }

  /** A cycle close to the wanted speed that has not been heard for a while. */
  pick(want) {
    const ranked = this.cycles
      .map((cycle, index) => ({ index, off: Math.abs(Math.log(cycle.rpm / want)) }))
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
    const want = this.rpm * RPM_SCALE;
    const { index, cycle } = this.voice;
    const next = cycle.joined ? this.cycles[index + 1] : null;
    if (next && Math.abs(next.rpm / want - 1) < TOLERANCE) {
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
    return value * cycle.gain;
  }

  process(_inputs, outputs, parameters) {
    if (!this.samples) return true;
    const out = outputs[0][0];
    const smooth = 1 - Math.exp(-1 / (0.03 * sampleRate));
    for (let i = 0; i < out.length; i++) {
      this.rpm += (parameters.rpm[0] - this.rpm) * smooth;
      this.load += (parameters.load[0] - this.load) * smooth;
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
      const drive = 2.2 + 1.6 * this.load;
      out[i] = Math.tanh(value * drive) * (0.8 + 0.1 * this.load);
    }
    return true;
  }
}

registerProcessor("truck-engine", EngineProcessor);
