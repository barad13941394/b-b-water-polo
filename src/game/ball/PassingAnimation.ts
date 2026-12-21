/**
 * Controlled overhead / chest-arc water polo passing animation controller.
 * Intentionally distinct from ShootingAnimation in timing, wind-up angle,
 * and release trajectory (softer forward velocity with a higher, catchable arc).
 */

export interface PassingAnimationResult {
  readonly active: boolean;
  readonly progress: number;
  readonly justReleased: boolean;
  readonly completed: boolean;
}

export class PassingAnimation {
  public static readonly DURATION = 0.6;
  public static readonly RELEASE_AT = 0.52;
  public static readonly LAUNCH_SPEED = 7.4;
  public static readonly LAUNCH_LIFT = 4.6;
  public static readonly LAUNCH_BACKSPIN = 8.5;

  private active = false;
  private elapsed = 0;
  private releaseFired = false;

  public start(): void {
    this.active = true;
    this.elapsed = 0;
    this.releaseFired = false;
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
    return Math.min(1, this.elapsed / PassingAnimation.DURATION);
  }

  public update(deltaSeconds: number): PassingAnimationResult {
    if (!this.active) {
      return {
        active: false,
        progress: 0,
        justReleased: false,
        completed: false,
      };
    }

    this.elapsed += Math.max(0, deltaSeconds);
    const progress = Math.min(1, this.elapsed / PassingAnimation.DURATION);

    let justReleased = false;
    if (!this.releaseFired && progress >= PassingAnimation.RELEASE_AT) {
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
