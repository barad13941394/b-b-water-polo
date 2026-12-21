import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { MaterialLibrary } from '../assets/MaterialLibrary';
import type { ResourceRegistry } from '../core/ResourceRegistry';

export class FloatingBall {
  public readonly group = new THREE.Group();
  private readonly ballMesh: THREE.Mesh;
  private readonly shadowDecal: THREE.Mesh;

  constructor(materials: MaterialLibrary, registry: ResourceRegistry) {
    this.group.name = 'CenterMatchBallGroup';

    const r = ARENA_CONFIG.ball.radius;
    const sphereGeo = registry.trackGeometry(new THREE.SphereGeometry(r, 32, 24));
    this.ballMesh = new THREE.Mesh(sphereGeo, materials.ballRubber);
    this.ballMesh.name = 'WaterPoloBall';
    this.ballMesh.castShadow = true;
    this.ballMesh.receiveShadow = true;
    this.group.add(this.ballMesh);

    // Subtle soft shadow projected onto pool floor directly beneath ball
    const shadowGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.95, 0.95));
    this.shadowDecal = new THREE.Mesh(shadowGeo, materials.contactShadow);
    this.shadowDecal.rotation.x = -Math.PI / 2;
    this.shadowDecal.position.y = -ARENA_CONFIG.pool.depth + 0.03;
    this.group.add(this.shadowDecal);
  }

  public update(elapsed: number, waveHeight: number): void {
    const r = ARENA_CONFIG.ball.radius;
    // Buoyant sit: about 30% submerged
    this.ballMesh.position.y = waveHeight + r * 0.42;
    this.ballMesh.rotation.y = elapsed * 0.22;
    this.ballMesh.rotation.x = Math.sin(elapsed * 1.25) * 0.14;
    this.ballMesh.rotation.z = Math.cos(elapsed * 0.95) * 0.1;

    // Gentle lateral drift around center spot
    const driftX = Math.sin(elapsed * 0.42) * 0.14;
    const driftZ = Math.cos(elapsed * 0.36) * 0.12;
    this.ballMesh.position.x = driftX;
    this.ballMesh.position.z = driftZ;
    this.shadowDecal.position.x = driftX;
    this.shadowDecal.position.z = driftZ;
  }
}
