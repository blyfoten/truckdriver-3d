/**
 * Diesel V8 synthesised one combustion at a time (AudioWorklet, no samples).
 *
 * Every combustion sends a pressure pulse into the exhaust pipe of its cylinder bank. The
 * cross-plane firing order hits the two banks unevenly, which gives the V8 its off-beat rumble.
 * Injector clatter, block knock, turbo and intake noise are added on top.
 * Plain JS because it is loaded as a separate worklet module.
 */
const CYLINDERS = 8;
/** Bank (0 left, 1 right) of each combustion in firing order 1-5-4-2-6-3-7-8. */
const BANK = [0, 1, 0, 0, 1, 0, 1, 1];
/** Small fixed differences between cylinders keep the idle from sounding like a tone. */
const STRENGTH = [1, 0.9, 1.07, 0.94, 1.1, 0.88, 1.03, 0.96];
const TIMING = [0, 0.03, -0.02, 0.015, -0.03, 0.02, 0.01, -0.015];

class Pipe {
  /** Exhaust pipe: a delay line whose open end reflects the pulse back inverted and duller. */
  constructor(ms, reflect) {
    this.buffer = new Float32Array(Math.round((ms / 1000) * sampleRate));
    this.at = 0;
    this.low = 0;
    this.reflect = reflect;
  }
  tick(x) {
    this.low += (this.buffer[this.at] - this.low) * 0.22;
    const y = x - this.reflect * this.low;
    this.buffer[this.at] = y;
    this.at = (this.at + 1) % this.buffer.length;
    return y;
  }
}

class Band {
  /** State-variable filter; returns the band-pass output. */
  constructor(hz, q) {
    this.f = 2 * Math.sin((Math.PI * hz) / sampleRate);
    this.d = 1 / q;
    this.l = 0;
    this.b = 0;
  }
  tick(x) {
    this.l += this.f * this.b;
    this.b += this.f * (x - this.l - this.d * this.b);
    return this.b;
  }
}

const decay = (ms) => Math.exp(-1000 / (ms * sampleRate));

class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "rpm", defaultValue: 550, minValue: 300, maxValue: 3000, automationRate: "k-rate" },
      { name: "load", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    this.cycle = 0;
    this.nextFire = 0;
    this.rpm = 550;
    this.load = 0;
    this.spool = 0;
    this.turboPhase = 0;
    this.long = [0, 0];
    this.short = [0, 0];
    this.pipes = [new Pipe(4.1, 0.62), new Pipe(5.3, 0.62)];
    this.clatter = 0;
    this.knock = 0;
    this.clatterLow = new Band(1500, 1.6);
    this.clatterHigh = new Band(3300, 2.2);
    this.block = new Band(330, 4);
    this.body = new Band(88, 1.4);
    // Pipe and cab-panel resonances: the growl that is still audible on small speakers.
    this.growlLow = new Band(420, 1.3);
    this.growlHigh = new Band(880, 1.5);
    this.intake = new Band(750, 0.8);
    this.muffler1 = 0;
    this.muffler2 = 0;
    this.dcIn = 0;
    this.dcOut = 0;
    this.kLong = decay(9);
    this.kShort = decay(1.6);
    this.kClatter = decay(3.2);
    this.kKnock = decay(5);
  }

  process(_inputs, outputs, parameters) {
    const out = outputs[0][0];
    const rpmTarget = parameters.rpm[0];
    const loadTarget = parameters.load[0];
    const smooth = 1 - decay(35);
    const spoolRate = 1 - decay(700);

    for (let i = 0; i < out.length; i++) {
      this.rpm += (rpmTarget - this.rpm) * smooth;
      this.load += (loadTarget - this.load) * smooth;
      const load = this.load;
      const rev = Math.min(1, Math.max(0, (this.rpm - 500) / 1300));
      this.spool += (load * (0.35 + 0.65 * rev) - this.spool) * spoolRate;

      // One four-stroke cycle is two crank turns, with eight combustions.
      this.cycle += (this.rpm / 120 / sampleRate) * CYLINDERS;
      if (this.cycle >= CYLINDERS) {
        this.cycle -= CYLINDERS;
        this.nextFire = 0;
      }
      if (this.nextFire < CYLINDERS && this.cycle >= this.nextFire + 0.05 + TIMING[this.nextFire]) {
        const n = this.nextFire++;
        const hit = STRENGTH[n] * (0.93 + Math.random() * 0.14);
        const push = hit * (0.8 + 0.3 * load);
        this.long[BANK[n]] += push;
        this.short[BANK[n]] += push;
        this.clatter = hit;
        this.knock = hit * (0.6 + 0.5 * load);
      }

      const noise = Math.random() * 2 - 1;
      let exhaust = 0;
      for (let b = 0; b < 2; b++) {
        this.long[b] *= this.kLong;
        this.short[b] *= this.kShort;
        const pulse = this.long[b] - this.short[b];
        exhaust += this.pipes[b].tick(pulse * (1 + noise * (0.12 + 0.3 * load)));
      }
      // Muffler: opens up as the engine works harder.
      const open = Math.min(0.5, (2 * Math.PI * (420 + 900 * load + 350 * rev)) / sampleRate);
      this.muffler1 += (exhaust - this.muffler1) * open;
      this.muffler2 += (this.muffler1 - this.muffler2) * open;

      this.clatter *= this.kClatter;
      this.knock *= this.kKnock;
      const tick = noise * this.clatter;
      const clatter = this.clatterLow.tick(tick) * 0.5 + this.clatterHigh.tick(tick) * 0.32;
      const block = this.block.tick(this.knock * (0.7 + 0.3 * noise));
      const air = this.intake.tick(noise) * (0.012 + 0.09 * this.spool);
      this.turboPhase += (1900 + 5200 * this.spool) / sampleRate;
      if (this.turboPhase >= 1) this.turboPhase -= 1;
      const turbo = Math.sin(this.turboPhase * 2 * Math.PI) * this.spool * this.spool * 0.018;

      const growl =
        (this.growlLow.tick(exhaust) * 1.5 + this.growlHigh.tick(exhaust) * 1.6) * (0.6 + 0.6 * load);
      const raw = (this.muffler2 * 0.8 + this.body.tick(this.muffler2) * 0.25) * (1 - 0.35 * rev) + growl;
      // Remove the constant pressure so only the pulsation is heard.
      this.dcOut = raw - this.dcIn + 0.9985 * this.dcOut;
      this.dcIn = raw;
      // The offset makes the clipping asymmetric, which adds even harmonics like a real exhaust.
      const rumble = Math.tanh(this.dcOut * (1.5 + 0.7 * load) + 0.25) - 0.245;
      out[i] = 0.42 * rumble + clatter * (0.75 - 0.2 * load) + block * 0.4 + air + turbo;
    }
    return true;
  }
}

registerProcessor("truck-engine", EngineProcessor);
