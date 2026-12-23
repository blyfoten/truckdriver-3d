/**
 * Dual-pedal drive mapping for analog triggers (RT / LT).
 * - RT accelerates forward; brakes when already reversing.
 * - LT brakes when moving forward; accelerates in reverse when stopped or reversing.
 * Matches common arcade / sim-light driving games and keyboard W/S behavior.
 */
export interface PedalDrive {
  throttle: number;
  brake: number;
  wantForward: boolean;
  wantReverse: boolean;
}

const MOVE_EPS = 0.12;

export function applyAnalogPedals(
  rt: number,
  lt: number,
  speed: number,
  base: PedalDrive,
): PedalDrive {
  let { throttle, brake, wantForward, wantReverse } = base;

  if (rt > 0.04) {
    if (speed < -MOVE_EPS) {
      brake = Math.max(brake, rt);
    } else {
      wantForward = true;
      throttle = Math.max(throttle, rt);
    }
  }

  if (lt > 0.04) {
    if (speed > MOVE_EPS) {
      brake = Math.max(brake, lt);
    } else {
      wantReverse = true;
      throttle = Math.max(throttle, lt);
    }
  }

  return { throttle, brake, wantForward, wantReverse };
}
