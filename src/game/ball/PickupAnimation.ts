/**
 * Pickup animation controller for reaching down to grab a floating water polo ball,
 * triggering hand-socket attachment at the exact contact frame, and lifting the ball
 * smoothly into the elevated holding pose.
 */

export interface PickupAnimationResult {
  readonly active: boolean;
  readonly progress: number;
  readonly justAttached: boolean;
  readonly completed: boolean;
}

export class PickupAnimation {
  public static readonly DURATION = 0.68;
  public static readonly ATTACH_AT = 0.44;

  private active = false;
  private elapsed = 0;
  private attachFired = false;
  private activeDuration = PickupAnimation.DURATION;

  public start(durationSeconds = PickupAnimation.DURATION): void {
    this.active = true;
    this.elapsed = 0;
    this.attachFired = false;
    this.activeDuration = Math.max(0.25, durationSeconds);
  }

  public cancel(): void {
    this.active = false;
    this.elapsed = 0;
    this.attachFired = false;
    this.activeDuration = PickupAnimation.DURATION;
  }

  public isActive(): boolean {
    return this.active;
  }

  public hasAttached(): boolean {
    return this.attachFired;
  }

  public getProgress(): number {
    if (!this.active) return 0;
    return Math.min(1, this.elapsed / this.activeDuration);
  }

  public update(deltaSeconds: number): PickupAnimationResult {
    if (!this.active) {
      return {
        active: false,
        progress: 0,
        justAttached: false,
        completed: false,
      };
    }

    this.elapsed += Math.max(0, deltaSeconds);
    const progress = Math.min(1, this.elapsed / this.activeDuration);

    let justAttached = false;
    if (!this.attachFired && progress >= PickupAnimation.ATTACH_AT) {
      this.attachFired = true;
      justAttached = true;
    }

    const completed = progress >= 1;
    if (completed) {
      this.active = false;
    }

    return {
      active: this.active,
      progress,
      justAttached,
      completed,
    };
  }
}
