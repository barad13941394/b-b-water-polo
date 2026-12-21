import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { ResourceRegistry } from '../core/ResourceRegistry';
import type { SharedPlayerAssets } from './SharedPlayerAssets';
import type { SwimPhysicsSnapshot } from './SwimmingPhysics';

interface RippleRingSlot {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  x: number;
  z: number;
  startScale: number;
  endScale: number;
  active: boolean;
}

const DEFAULT_POOL_SIZE = 10;

/**
 * Pooled water interaction effects following an athlete:
 *   1. Expanding concentric surface ripple & foam rings emitted based on swim energy
 *   2. Soft underwater floor shadow decal grounding the swimmer in the 2.2m basin
 *   3. Splash collar ring hugging the athlete's chest/shoulders at the exact waterline
 * Reuses shared textures and geometries via SharedPlayerAssets for zero-duplication multi-team rendering.
 */
export class WaterInteraction {
  public readonly group = new THREE.Group();
  private readonly rings: RippleRingSlot[] = [];
  private readonly collarMesh: THREE.Mesh;
  private readonly collarMaterial: THREE.MeshBasicMaterial;
  private readonly floorShadow: THREE.Mesh;
  private readonly poolSize: number;
  private spawnAccumulator = 0;
  private nextSlotIndex = 0;

  constructor(
    registry: ResourceRegistry,
    sharedAssets?: SharedPlayerAssets,
    poolSize = DEFAULT_POOL_SIZE,
  ) {
    this.group.name = 'PlayerWaterInteraction';
    this.poolSize = poolSize;

    const ringTex = sharedAssets
      ? sharedAssets.rippleTexture
      : this.createFallbackFoamTexture(registry);
    const ringGeo = sharedAssets
      ? sharedAssets.geometries.ripplePlane
      : registry.trackGeometry(new THREE.PlaneGeometry(1, 1));

    // Pre-allocate pooled ripple rings
    for (let i = 0; i < this.poolSize; i++) {
      const mat = registry.trackMaterial(
        new THREE.MeshBasicMaterial({
          map: ringTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.NormalBlending,
        }),
      );
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);

      this.rings.push({
        mesh,
        material: mat,
        age: 0,
        maxAge: 1.8,
        x: 0,
        z: 0,
        startScale: 0.7,
        endScale: 3.1,
        active: false,
      });
    }

    this.collarMaterial = registry.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: ringTex,
        color: 0xe6f8ff,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      }),
    );
    this.collarMesh = new THREE.Mesh(ringGeo, this.collarMaterial);
    this.collarMesh.name = 'PlayerWaterlineCollar';
    this.collarMesh.rotation.x = -Math.PI / 2;
    this.collarMesh.scale.set(1.25, 1.25, 1);
    this.collarMesh.renderOrder = 3;
    this.group.add(this.collarMesh);

    const shadowMat = sharedAssets
      ? sharedAssets.floorShadowMat
      : registry.trackMaterial(
          new THREE.MeshBasicMaterial({
            map: this.createFallbackShadowTexture(registry),
            transparent: true,
            depthWrite: false,
            opacity: 0.5,
          }),
        );
    const shadowGeo = sharedAssets
      ? sharedAssets.geometries.shadowPlane
      : registry.trackGeometry(new THREE.PlaneGeometry(1.4, 1.4));
    this.floorShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.floorShadow.name = 'PlayerPoolFloorShadow';
    this.floorShadow.rotation.x = -Math.PI / 2;
    this.floorShadow.position.y = -ARENA_CONFIG.pool.depth + 0.032;
    this.floorShadow.renderOrder = 1;
    this.group.add(this.floorShadow);
  }

  private createFallbackFoamTexture(registry: ResourceRegistry): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, half * 0.42, half, half, half * 0.98);
      grad.addColorStop(0.0, 'rgba(220, 248, 255, 0)');
      grad.addColorStop(0.58, 'rgba(240, 252, 255, 0.62)');
      grad.addColorStop(1.0, 'rgba(190, 238, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(half, half, half * 0.98, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return registry.trackTexture(tex);
  }

  private createFallbackShadowTexture(registry: ResourceRegistry): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 6, half, half, half * 0.92);
      grad.addColorStop(0.0, 'rgba(2, 12, 24, 0.48)');
      grad.addColorStop(1.0, 'rgba(2, 16, 30, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return registry.trackTexture(tex);
  }

  private emitRipple(x: number, z: number, intensity: number, waveHeight: number, isSwimWake: boolean): void {
    const slot = this.rings[this.nextSlotIndex];
    this.nextSlotIndex = (this.nextSlotIndex + 1) % this.poolSize;

    slot.active = true;
    slot.age = 0;
    slot.maxAge = isSwimWake ? 1.55 : 2.15;
    slot.x = x;
    slot.z = z;
    slot.startScale = isSwimWake ? 0.85 : 0.72;
    slot.endScale = isSwimWake ? 2.45 + intensity * 1.45 : 1.9 + intensity * 1.1;

    slot.mesh.position.set(x, waveHeight + 0.018, z);
    slot.mesh.scale.set(slot.startScale, slot.startScale, 1);
    slot.material.opacity = Math.min(0.68, 0.28 + intensity * 0.36);
    slot.mesh.visible = true;
  }

  /**
   * Immediately emits pooled surface ripple & splash rings (zero allocations) for
   * explosive water polo actions such as jump takeoff and water re-entry.
   */
  public emitBurst(x: number, z: number, waveHeight: number, intensity = 0.85): void {
    const clamped = THREE.MathUtils.clamp(intensity, 0.2, 1.2);
    this.emitRipple(x, z, clamped, waveHeight, true);
    this.emitRipple(x, z, clamped * 0.72, waveHeight, false);
  }

  public update(
    physics: SwimPhysicsSnapshot,
    waveHeight: number,
    elapsedSeconds: number,
    deltaSeconds: number,
  ): void {
    const dt = Math.min(deltaSeconds, 0.05);

    // Update chest/shoulder waterline foam collar (elongates slightly while swimming forward)
    const pulse = 1 + Math.sin(elapsedSeconds * 5.2) * 0.06 * physics.disturbance;
    const isSwimming = physics.state === 'swimming';
    const stretchAlongHeading = isSwimming ? 1.42 : 1.0;

    this.collarMesh.position.set(physics.x, waveHeight + 0.02, physics.z);
    this.collarMesh.rotation.z = -physics.yaw;
    this.collarMesh.scale.set(1.18 * pulse, 1.18 * stretchAlongHeading * pulse, 1);
    this.collarMaterial.opacity = 0.26 + physics.disturbance * 0.34;

    // Update underwater floor shadow (stretches when swimmer lies horizontal)
    this.floorShadow.position.set(physics.x, -ARENA_CONFIG.pool.depth + 0.032, physics.z);
    this.floorShadow.rotation.z = -physics.yaw;
    this.floorShadow.scale.set(isSwimming ? 0.82 : 0.92, isSwimming ? 1.55 : 0.92, 1);

    // Emit expanding ripple rings continuously based on activity state
    const spawnInterval =
      physics.state === 'swimming'
        ? 0.24
        : physics.state === 'turning'
          ? 0.38
          : physics.state === 'treading'
            ? 0.58
            : 0.95;

    this.spawnAccumulator += dt;
    if (this.spawnAccumulator >= spawnInterval) {
      this.spawnAccumulator = 0;
      // Trail wake rings slightly behind swimmer shoulders when moving forward
      const wakeOffset = isSwimming ? -0.35 : 0;
      const emitX = physics.x + Math.sin(physics.yaw) * wakeOffset;
      const emitZ = physics.z + Math.cos(physics.yaw) * wakeOffset;
      this.emitRipple(emitX, emitZ, physics.disturbance, waveHeight, isSwimming);
    }

    // Advance all active ripple rings
    for (let i = 0; i < this.rings.length; i++) {
      const slot = this.rings[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }
      const p = slot.age / slot.maxAge;
      const eased = 1 - Math.pow(1 - p, 2);
      const scale = slot.startScale + (slot.endScale - slot.startScale) * eased;
      slot.mesh.scale.set(scale, scale, 1);
      slot.mesh.position.y = waveHeight + 0.016;
      slot.material.opacity = (1 - p) * (1 - p) * 0.52;
    }
  }
}
