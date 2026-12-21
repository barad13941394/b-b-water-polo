import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';

export interface BallPhysicsSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  inWater: boolean;
  speed: number;
  /** Emitted impulse when the ball hits the water surface (0 if no impact this step). */
  splashIntensity: number;
  /** True when the ball struck a metal goal post or crossbar during this step. */
  hitGoalFrame: boolean;
}

const GRAVITY = -9.81;
const AIR_DRAG = 0.28;
const WATER_LINEAR_DRAG = 2.85;
const WATER_VERTICAL_DRAG = 5.4;
const SPIN_DRAG_AIR = 0.45;
const SPIN_DRAG_WATER = 3.8;
const BUOYANCY_SPRING = 36.0;
const WALL_RESTITUTION = 0.62;
const FLOOR_RESTITUTION = 0.45;
const NET_DAMPING = 0.28;

/**
 * Delta-timed 3D ball physics:
 * - Airborne gravity, air drag, and spin
 * - Water surface impact bounce/skip + splash energy readout
 * - Buoyant floating bob aligned to live animated wave height
 * - Solid collisions against pool floor, basin walls, and goal frame/net bounds
 */
export class BallPhysics {
  public readonly prevPosition = new THREE.Vector3(0.0, 0.05, 0.0);
  public readonly position = new THREE.Vector3(0.0, 0.05, 0.0);
  public readonly velocity = new THREE.Vector3(0.0, 0.0, 0.0);
  public readonly angularVelocity = new THREE.Vector3(0.0, 0.22, 0.0);

  private readonly radius = ARENA_CONFIG.ball.radius;
  private wasInWater = true;

  private readonly snapshot: BallPhysicsSnapshot = {
    x: 0,
    y: 0.05,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    inWater: true,
    speed: 0,
    splashIntensity: 0,
    hitGoalFrame: false,
  };

  public reset(x = 0, z = 0, waveHeight = 0): void {
    this.position.set(x, waveHeight + this.radius * 0.42, z);
    this.prevPosition.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0.22, 0);
    this.wasInWater = true;
    this.snapshot.hitGoalFrame = false;
  }

  public launch(
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    spinX = 0,
    spinY = 0,
    spinZ = 0,
    waveHeight = 0,
  ): void {
    this.position.copy(origin);
    this.prevPosition.copy(origin);
    this.velocity.copy(velocity);
    this.angularVelocity.set(spinX, spinY, spinZ);
    this.wasInWater = origin.y - this.radius * 0.42 <= waveHeight;
  }

  public syncHeldPosition(worldPos: THREE.Vector3): void {
    this.position.copy(worldPos);
    this.prevPosition.copy(worldPos);
    this.velocity.set(0, 0, 0);
    this.wasInWater = false;
  }

  public update(deltaSeconds: number, waveHeight: number, ballMesh: THREE.Object3D): BallPhysicsSnapshot {
    const dt = Math.min(deltaSeconds, 0.05);
    let splashIntensity = 0;

    // Record start-of-step position for swept goalkeeper save and goal-plane checks
    this.prevPosition.copy(this.position);

    // Rest height sits ~30% submerged so water polo ball floats buoyantly on the surface
    const restY = waveHeight + this.radius * 0.42;
    const isInWater = this.position.y <= waveHeight + this.radius * 0.85;

    if (isInWater) {
      // Detect fresh airborne entry splash
      if (!this.wasInWater && this.velocity.y < -1.1) {
        const impactSpeed = Math.abs(this.velocity.y);
        splashIntensity = THREE.MathUtils.clamp(impactSpeed / 7.5, 0.25, 1.0);

        // High-angle fast water polo shots skip once across the surface realistically
        const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
        if (impactSpeed > 2.8 && horizSpeed > 5.2 && this.position.y > waveHeight - 0.15) {
          this.velocity.y = Math.abs(this.velocity.y) * 0.34;
          this.velocity.x *= 0.84;
          this.velocity.z *= 0.84;
        }
      }

      // Buoyant spring force pulls ball toward wave rest surface
      const submergedDepth = restY - this.position.y;
      if (submergedDepth > 0) {
        this.velocity.y += (submergedDepth * BUOYANCY_SPRING + GRAVITY * 0.12) * dt;
      } else {
        this.velocity.y += GRAVITY * 0.82 * dt;
      }

      // Horizontal & vertical water resistance
      const horizDamp = Math.exp(-WATER_LINEAR_DRAG * dt);
      const vertDamp = Math.exp(-WATER_VERTICAL_DRAG * dt);
      this.velocity.x *= horizDamp;
      this.velocity.z *= horizDamp;
      this.velocity.y *= vertDamp;

      // Subtle continuous wave drift rocking when floating calm
      const speedNow = this.velocity.length();
      if (speedNow < 0.18) {
        this.angularVelocity.y = THREE.MathUtils.damp(this.angularVelocity.y, 0.18, 2.0, dt);
      }
      const spinDamp = Math.exp(-SPIN_DRAG_WATER * dt);
      this.angularVelocity.x *= spinDamp;
      this.angularVelocity.z *= spinDamp;
    } else {
      // Airborne gravity + light drag
      this.velocity.y += GRAVITY * dt;
      const airDamp = Math.exp(-AIR_DRAG * dt);
      this.velocity.multiplyScalar(airDamp);
      const spinDamp = Math.exp(-SPIN_DRAG_AIR * dt);
      this.angularVelocity.multiplyScalar(spinDamp);
    }

    // Integrate position
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    this.position.z += this.velocity.z * dt;

    // -------------------------------------------------------------------------
    // Solid Pool Geometry Collisions
    // -------------------------------------------------------------------------
    const { basinLength, width, depth } = ARENA_CONFIG.pool;
    const minY = -depth + this.radius;
    const halfBasinX = basinLength * 0.5 - this.radius - 0.04;
    const halfBasinZ = width * 0.5 - this.radius - 0.04;

    // Pool floor
    if (this.position.y < minY) {
      this.position.y = minY;
      if (this.velocity.y < 0) {
        this.velocity.y = -this.velocity.y * FLOOR_RESTITUTION;
      }
    }

    // Pool end walls (West / East)
    if (this.position.x > halfBasinX) {
      this.position.x = halfBasinX;
      this.velocity.x = -Math.abs(this.velocity.x) * WALL_RESTITUTION;
    } else if (this.position.x < -halfBasinX) {
      this.position.x = -halfBasinX;
      this.velocity.x = Math.abs(this.velocity.x) * WALL_RESTITUTION;
    }

    // Pool side walls (North / South)
    if (this.position.z > halfBasinZ) {
      this.position.z = halfBasinZ;
      this.velocity.z = -Math.abs(this.velocity.z) * WALL_RESTITUTION;
    } else if (this.position.z < -halfBasinZ) {
      this.position.z = -halfBasinZ;
      this.velocity.z = Math.abs(this.velocity.z) * WALL_RESTITUTION;
    }

    // Goal frame & net solid containment (physical geometry only — no scoring logic)
    const hitWest = this.resolveGoalCollision(-1);
    const hitEast = this.resolveGoalCollision(1);
    const hitGoalFrame = hitWest || hitEast;

    // Ceiling safeguard inside stadium
    if (this.position.y > 13.5) {
      this.position.y = 13.5;
      this.velocity.y = -Math.abs(this.velocity.y) * 0.5;
    }

    // Apply transform & spin to ball mesh
    ballMesh.position.copy(this.position);
    ballMesh.rotation.x += this.angularVelocity.x * dt;
    ballMesh.rotation.y += this.angularVelocity.y * dt;
    ballMesh.rotation.z += this.angularVelocity.z * dt;

    this.wasInWater = isInWater;

    this.snapshot.x = this.position.x;
    this.snapshot.y = this.position.y;
    this.snapshot.z = this.position.z;
    this.snapshot.vx = this.velocity.x;
    this.snapshot.vy = this.velocity.y;
    this.snapshot.vz = this.velocity.z;
    this.snapshot.inWater = isInWater;
    this.snapshot.speed = this.velocity.length();
    this.snapshot.splashIntensity = splashIntensity;
    this.snapshot.hitGoalFrame = hitGoalFrame;
    return this.snapshot;
  }

  private resolveGoalCollision(side: -1 | 1): boolean {
    const { lineX, innerWidth, innerHeight, depth, frameThickness } = ARENA_CONFIG.goal;
    const goalX = side * lineX;
    const halfW = innerWidth * 0.5;
    const netSideZ = halfW + frameThickness * 0.5;
    const r = this.radius;
    const postRadius = frameThickness * 0.5 + r;
    let hitFrame = false;

    // Check side posts (vertical tubes at goal line)
    for (const zSign of [-1, 1]) {
      const pz = zSign * netSideZ;
      const dx = this.position.x - goalX;
      const dz = this.position.z - pz;
      const horizDist = Math.hypot(dx, dz);
      if (this.position.y < innerHeight + r && horizDist < postRadius && horizDist > 0.0001) {
        const nx = dx / horizDist;
        const nz = dz / horizDist;
        this.position.x = goalX + nx * postRadius;
        this.position.z = pz + nz * postRadius;
        const vn = this.velocity.x * nx + this.velocity.z * nz;
        if (vn < 0) {
          this.velocity.x -= (1 + WALL_RESTITUTION) * vn * nx;
          this.velocity.z -= (1 + WALL_RESTITUTION) * vn * nz;
          if (Math.abs(vn) > 1.2) hitFrame = true;
        }
      }
    }

    // Check crossbar (horizontal tube across top of goal mouth)
    if (Math.abs(this.position.z) < halfW + frameThickness) {
      const dx = this.position.x - goalX;
      const dy = this.position.y - (innerHeight + frameThickness * 0.5);
      const dist = Math.hypot(dx, dy);
      if (dist < postRadius && dist > 0.0001) {
        const nx = dx / dist;
        const ny = dy / dist;
        this.position.x = goalX + nx * postRadius;
        this.position.y = innerHeight + frameThickness * 0.5 + ny * postRadius;
        const vn = this.velocity.x * nx + this.velocity.y * ny;
        if (vn < 0) {
          this.velocity.x -= (1 + WALL_RESTITUTION) * vn * nx;
          this.velocity.y -= (1 + WALL_RESTITUTION) * vn * ny;
          if (Math.abs(vn) > 1.2) hitFrame = true;
        }
      }
    }

    const behindGoal = side === 1 ? this.position.x > goalX : this.position.x < goalX;
    const withinNetDepth =
      behindGoal &&
      Math.abs(this.position.x - goalX) <= depth + r;

    // Solid outer side-net walls prevent balls entering sideways from outside the goal
    if (withinNetDepth && this.position.y <= innerHeight + r) {
      for (const zSign of [-1, 1]) {
        const wallZ = zSign * netSideZ;
        const prevOutside = zSign * this.prevPosition.z >= wallZ * zSign - 0.01 && Math.abs(this.prevPosition.z) > halfW;
        if (prevOutside) {
          // Ball is outside the side net — push outward and bounce gently
          if (zSign === 1 && this.position.z < wallZ + r && this.position.z > wallZ - 0.35) {
            this.position.z = wallZ + r;
            if (this.velocity.z < 0) this.velocity.z = -this.velocity.z * NET_DAMPING;
          } else if (zSign === -1 && this.position.z > wallZ - r && this.position.z < wallZ + 0.35) {
            this.position.z = wallZ - r;
            if (this.velocity.z > 0) this.velocity.z = -this.velocity.z * NET_DAMPING;
          }
        }
      }
    }

    // Solid outer top-net roof prevents balls falling through the roof from above
    if (withinNetDepth && Math.abs(this.position.z) <= netSideZ + r) {
      const wasAboveRoof = this.prevPosition.y >= innerHeight + r * 0.45;
      if (wasAboveRoof && this.position.y < innerHeight + r && this.position.y > innerHeight - r) {
        this.position.y = innerHeight + r;
        if (this.velocity.y < 0) {
          this.velocity.y = -this.velocity.y * NET_DAMPING;
          this.velocity.x *= 0.8;
          this.velocity.z *= 0.8;
        }
      }
    }

    // Soft woven net back, inner side & inner ceiling damping behind the goal line
    if (behindGoal && Math.abs(this.position.z) <= halfW + r && this.position.y <= innerHeight + 0.06) {
      const backX = goalX + side * (depth - r);
      if ((side === 1 && this.position.x > backX) || (side === -1 && this.position.x < backX)) {
        this.position.x = backX;
        this.velocity.x *= -NET_DAMPING;
        this.velocity.z *= 0.6;
        this.velocity.y *= 0.6;
      }
      if (this.position.z > halfW - r * 0.5) {
        this.position.z = halfW - r * 0.5;
        if (this.velocity.z > 0) this.velocity.z *= -NET_DAMPING;
      } else if (this.position.z < -halfW + r * 0.5) {
        this.position.z = -halfW + r * 0.5;
        if (this.velocity.z < 0) this.velocity.z *= -NET_DAMPING;
      }
      if (this.position.y > innerHeight - r) {
        this.position.y = innerHeight - r;
        if (this.velocity.y > 0) this.velocity.y *= -NET_DAMPING;
      }
    }

    return hitFrame;
  }

  public getSnapshot(): BallPhysicsSnapshot {
    return this.snapshot;
  }
}
