import type { Gear } from "./types";

export const IDLE_RPM = 550;
const UPSHIFT_RPM = 1450;
const DOWNSHIFT_RPM = 720;
const SHIFT_TIME = 0.4;
/** Engine rpm per m/s of road speed, for the crawler gears used in the yard. */
const FORWARD_RATIOS = [900, 520, 330];
const REVERSE_RATIO = 700;

/**
 * Engine speed and load for sound and tachometer. Purely cosmetic: the driving physics
 * does not depend on it.
 */
export class Drivetrain {
  rpm = IDLE_RPM;
  /** 0 = overrun / idle, 1 = pulling hard. */
  load = 0;
  private step = 0;
  private shiftLeft = 0;

  reset(): void {
    this.rpm = IDLE_RPM;
    this.load = 0;
    this.step = 0;
    this.shiftLeft = 0;
  }

  update(dt: number, speed: number, gear: Gear, throttle: number): void {
    const v = Math.abs(speed);
    if (gear === "R") {
      this.step = 0;
    } else if (this.shiftLeft <= 0) {
      const wheelRpm = v * FORWARD_RATIOS[this.step];
      if (wheelRpm > UPSHIFT_RPM && this.step < FORWARD_RATIOS.length - 1) {
        this.step += 1;
        this.shiftLeft = SHIFT_TIME;
      } else if (wheelRpm < DOWNSHIFT_RPM && this.step > 0) {
        this.step -= 1;
        this.shiftLeft = SHIFT_TIME;
      }
    }
    this.shiftLeft = Math.max(0, this.shiftLeft - dt);

    // The automated gearbox lifts off the throttle while it shifts.
    const pedal = this.shiftLeft > 0 ? 0 : throttle;
    const ratio = gear === "R" ? REVERSE_RATIO : FORWARD_RATIOS[this.step];
    // A slipping clutch lets the engine rev up before the truck has got going.
    const target = Math.max(IDLE_RPM + pedal * 330, v * ratio);
    this.rpm += (target - this.rpm) * (1 - Math.exp(-(target > this.rpm ? 4.5 : 6) * dt));
    this.load += (pedal - this.load) * (1 - Math.exp(-7 * dt));
  }
}
