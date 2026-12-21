/**
 * Configurable charged-shot power curve and high-power water polo shooting animation controller.
 * Sequence (uncharged / AI):
 *   0.00 - 0.32  Coil / wind-up (torso rotates right, right arm cocks back high)
 *   0.32 - 0.50  Explosive forward whip (triggers release event at 0.50)
 *   0.50 - 1.00  Follow-through across body and recovery into swimming/treading
 * When launched via startFromCharge(power), jumps smoothly into the whip phase (0.32)
 * because the athlete has already wound up while charging.
 */

export const MAX_SHOT_CHARGE_SECONDS = 2.5;

export interface ShotLaunchParams {
  speed: number;
  lift: number;
  backspin: number;
}

export function computeShotLaunchParams(power: number): ShotLaunchParams {
  const p = Math.max(0, Math.min(1, power));
  // Smooth range from soft lobbed shot (0% charge) to full championship whip (100% charge)
  return {
    speed: 5.8 + p * 9.4, // 5.8 m/s (0%) -> 15.2 m/s (100%)
    lift: 1.35 + p * 1.7, // 1.35 m/s (0%) -> 3.05 m/s (100%)
    backspin: 8.0 + p * 14.0, // 8.0 (0%) -> 22.0 (100%)
  };
}

export interface ShootingAnimationResult {
  readonly active: boolean;
  readonly progress: number;
  readonly justReleased: boolean;
  readonly completed: boolean;
}

export class ShootingAnimation {
  public static readonly DURATION = 0.78;
  public static readonly WINDUP_END = 0.32;
  public static readonly RELEASE_AT = 0.5;
  public static readonly LAUNCH_SPEED = 12.6;
  public static readonly LAUNCH_LIFT = 2.45;
  public static readonly LAUNCH_BACKSPIN = 18.0;

  private active = false;
  private elapsed = 0;
  private releaseFired = false;
  private launchPower = 0.72;

  public start(power = 0.72): void {
    this.active = true;
    this.elapsed = 0;
    this.releaseFired = false;
    this.launchPower = Math.max(0, Math.min(1, power));
  }

  /**
   * Starts directly at the forward whip stage after the player finishes holding RMB to charge.
   */
  public startFromCharge(power: number): void {
    this.active = true;
    this.elapsed = ShootingAnimation.DURATION * ShootingAnimation.WINDUP_END;
    this.releaseFired = false;
    this.launchPower = Math.max(0, Math.min(1, power));
  }

  public getLaunchPower(): number {
    return this.launchPower;
  }

  public cancel(): void {
    this.active = false;
    this.elapsed = 0;
    this.releaseFired = false;
  }

  public isActive(): boolean {
    return this.active;
  }

  public hasReleased(): boolean {
    return this.releaseFired;
  }

  public getProgress(): number {
    if (!this.active) return 0;
    return Math.min(1, this.elapsed / ShootingAnimation.DURATION);
  }

  public update(deltaSeconds: number): ShootingAnimationResult {
    if (!this.active) {
      return {
        active: false,
        progress: 0,
        justReleased: false,
        completed: false,
      };
    }

    this.elapsed += Math.max(0, deltaSeconds);
    const progress = Math.min(1, this.elapsed / ShootingAnimation.DURATION);

    let justReleased = false;
    if (!this.releaseFired && progress >= ShootingAnimation.RELEASE_AT) {
      this.releaseFired = true;
      justReleased = true;
    }

    const completed = progress >= 1;
    if (completed) {
      this.active = false;
    }

    return {
      active: this.active,
      progress,
      justReleased,
      completed,
    };
  }
}

