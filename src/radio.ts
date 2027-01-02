import songUrl from "./assets/radio-one-clean-line.mp3";

const KEY = "backa-lastbil-3d:radio";
/** Kept under the engine, as something in the background. */
const LEVEL = 0.8;

/** The truck's radio. The song is fetched bit by bit while it plays, and not at all when it is off. */
export class Radio {
  static readonly title = "One Clean Line";
  on = true;
  private readonly song = new Audio();
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private tone: BiquadFilterNode | null = null;
  /** Should be heard right now. */
  private wanted = false;
  private quiet = 0;

  constructor() {
    try {
      this.on = localStorage.getItem(KEY) !== "0";
    } catch {
      // Private browsing: starts switched on.
    }
    this.song.preload = "none";
    this.song.loop = true;
    this.song.src = songUrl;
    // Browsers only let sound start from a tap or a key.
    for (const type of ["click", "keydown"]) document.addEventListener(type, () => this.wanted && this.play());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.song.pause();
      else if (this.wanted) this.play();
    });
    // The pause button on a headset or a phone's lock screen is the radio's own switch.
    if ("mediaSession" in navigator && "MediaMetadata" in window) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: Radio.title, artist: "Backa Lastbil 3D" });
      navigator.mediaSession.setActionHandler("pause", () => this.switch(false));
      navigator.mediaSession.setActionHandler("play", () => this.switch(true));
    }
  }

  get playing(): boolean {
    return this.wanted && !this.song.paused;
  }

  switch(on: boolean): void {
    this.on = on;
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {
      // Not remembered, but it still works.
    }
  }

  connect(ctx: AudioContext, output: AudioNode): void {
    const thin = ctx.createBiquadFilter();
    thin.type = "highpass";
    thin.frequency.value = 90;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    ctx.createMediaElementSource(this.song).connect(thin).connect(this.tone).connect(this.gain).connect(output);
    this.ctx = ctx;
  }

  /** Called from a tap: starts silently, so that the browser lets it be heard later. */
  prime(): void {
    if (this.on) this.play();
  }

  private play(): void {
    if (!this.ctx || !this.song.paused || document.hidden) return;
    this.quiet = 0;
    this.song.play().catch(() => undefined); // Tried again at the next tap.
  }

  /** `audible`: driving, and the sound is not muted. Outside the truck it is heard through the cab walls. */
  update(dt: number, audible: boolean, inCab: boolean): void {
    if (!this.ctx || !this.gain || !this.tone) return;
    const wanted = this.on && audible;
    if (wanted && !this.wanted) this.play();
    this.wanted = wanted;
    const now = this.ctx.currentTime;
    this.gain.gain.setTargetAtTime(wanted ? (inCab ? LEVEL : LEVEL * 0.5) : 0, now, 0.12);
    this.tone.frequency.setTargetAtTime(inCab ? 11000 : 1700, now, 0.12);
    // Stops where it is once it has faded out, and goes on from there.
    this.quiet = wanted ? 0 : this.quiet + dt;
    if (this.quiet > 0.7 && !this.song.paused) this.song.pause();
  }
}
