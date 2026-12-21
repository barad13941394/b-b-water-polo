import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { ResourceRegistry } from '../core/ResourceRegistry';
import type { BallPhysicsSnapshot } from './BallPhysics';

interface BallSplashSlot {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  active: boolean;
}

function createBallRippleTexture(registry: ResourceRegistry): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, half * 0.35, half, half, half * 0.96);
    grad.addColorStop(0.0, 'rgba(230, 250, 255, 0)');
    grad.addColorStop(0.52, 'rgba(240, 252, 255, 0.72)');
    grad.addColorStop(0.76, 'rgba(180, 236, 255, 0.32)');
    grad.addColorStop(1.0, 'rgba(180, 236, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.96, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return registry.trackTexture(tex);
}

function createBallShadowTexture(registry: ResourceRegistry): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half * 0.92);
    grad.addColorStop(0.0, 'rgba(3, 12, 22, 0.55)');
    grad.addColorStop(0.55, 'rgba(3, 12, 22, 0.2)');
    grad.addColorStop(1.0, 'rgba(3, 12, 22, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return registry.trackTexture(tex);
}

const SPLASH_POOL_SIZE = 6;

/**
 * Visual water interaction for the water polo ball:
 * - Soft floor contact shadow grounded beneath ball X/Z (fades when ball climbs high in air)
 * - Continuous waterline collar when floating free in the pool
 * - Pooled expanding splash rings on high-energy water impacts (shots, passes, drops)
 */
export class BallInteraction {
  public readonly group = new THREE.Group();
  private readonly floorShadow: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly floatCollar: THREE.Mesh;
  private readonly floatCollarMat: THREE.MeshBasicMaterial;
  private readonly splashes: BallSplashSlot[] = [];
  private nextSplash = 0;

  constructor(registry: ResourceRegistry) {
    this.group.name = 'BallWaterInteraction';

    const rippleTex = createBallRippleTexture(registry);
    const ringGeo = registry.trackGeometry(new THREE.PlaneGeometry(1, 1));

    // Continuous delicate meniscus ring hugging floating ball
    this.floatCollarMat = registry.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: rippleTex,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      }),
    );
    this.floatCollar = new THREE.Mesh(ringGeo, this.floatCollarMat);
    this.floatCollar.rotation.x = -Math.PI / 2;
    this.floatCollar.renderOrder = 3;
    this.group.add(this.floatCollar);

    // Pooled expanding splash rings for throws/bounces
    for (let i = 0; i < SPLASH_POOL_SIZE; i++) {
      const mat = registry.trackMaterial(
        new THREE.MeshBasicMaterial({
          map: rippleTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.splashes.push({
        mesh,
        material: mat,
        age: 0,
        maxAge: 1.15,
        startScale: 0.3,
        endScale: 1.8,
        active: false,
      });
    }

    // Floor shadow decal grounding the ball in the pool column
    const shadowTex = createBallShadowTexture(registry);
    this.shadowMat = registry.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.48,
      }),
    );
    const shadowGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.9, 0.9));
    this.floorShadow = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.floorShadow.rotation.x = -Math.PI / 2;
    this.floorShadow.position.y = -ARENA_CONFIG.pool.depth + 0.032;
    this.floorShadow.renderOrder = 1;
    this.group.add(this.floorShadow);
  }

  public triggerSplash(x: number, z: number, waveHeight: number, intensity: number): void {
    const slot = this.splashes[this.nextSplash];
    this.nextSplash = (this.nextSplash + 1) % SPLASH_POOL_SIZE;

    slot.active = true;
    slot.age = 0;
    slot.maxAge = 0.85 + intensity * 0.65;
    slot.startScale = 0.32;
    slot.endScale = 1.45 + intensity * 1.4;
    slot.mesh.position.set(x, waveHeight + 0.022, z);
    slot.mesh.scale.set(slot.startScale, slot.startScale, 1);
    slot.material.opacity = Math.min(0.85, 0.45 + intensity * 0.4);
    slot.mesh.visible = true;
  }

  public update(
    snapshot: BallPhysicsSnapshot,
    isHeld: boolean,
    waveHeight: number,
    elapsedSeconds: number,
    deltaSeconds: number,
  ): void {
    const dt = Math.min(deltaSeconds, 0.05);

    if (snapshot.splashIntensity > 0 && !isHeld) {
      this.triggerSplash(snapshot.x, snapshot.z, waveHeight, snapshot.splashIntensity);
    }

    // Shadow tracks ball X/Z and softens when ball flies high overhead
    const heightAboveWater = Math.max(0, snapshot.y - waveHeight);
    const shadowScale = 1 + heightAboveWater * 0.25;
    this.floorShadow.position.set(snapshot.x, -ARENA_CONFIG.pool.depth + 0.032, snapshot.z);
    this.floorShadow.scale.set(shadowScale, shadowScale, 1);
    this.shadowMat.opacity = Math.max(0.14, 0.48 - heightAboveWater * 0.12);

    // Floating meniscus collar shows only when ball rests in water
    const showCollar = !isHeld && snapshot.inWater;
    this.floatCollar.visible = showCollar;
    if (showCollar) {
      const pulse = 0.42 + Math.sin(elapsedSeconds * 4.2) * 0.05;
      this.floatCollar.position.set(snapshot.x, waveHeight + 0.018, snapshot.z);
      this.floatCollar.scale.set(pulse, pulse, 1);
      this.floatCollarMat.opacity = THREE.MathUtils.clamp(0.32 + snapshot.speed * 0.12, 0.28, 0.58);
    }

    // Update active splash rings
    for (let i = 0; i < this.splashes.length; i++) {
      const slot = this.splashes[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }
      const p = slot.age / slot.maxAge;
      const eased = 1 - Math.pow(1 - p, 2.2);
      const scale = slot.startScale + (slot.endScale - slot.startScale) * eased;
      slot.mesh.scale.set(scale, scale, 1);
      slot.mesh.position.y = waveHeight + 0.022;
      slot.material.opacity = (1 - p) * (1 - p) * 0.65;
    }
  }
}
