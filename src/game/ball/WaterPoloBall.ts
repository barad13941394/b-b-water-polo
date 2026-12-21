import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { MaterialLibrary } from '../assets/MaterialLibrary';
import type { ResourceRegistry } from '../core/ResourceRegistry';

/**
 * Interactive official-scale 3D water polo ball (men's size 5, radius ~0.115m).
 * Reuses shared championship ball rubber texture and bump map from MaterialLibrary.
 */
export class WaterPoloBall {
  public readonly group = new THREE.Group();
  public readonly mesh: THREE.Mesh;
  public readonly radius: number = ARENA_CONFIG.ball.radius;

  constructor(materials: MaterialLibrary, registry: ResourceRegistry) {
    this.group.name = 'InteractiveWaterPoloBall';

    const sphereGeo = registry.trackGeometry(new THREE.SphereGeometry(this.radius, 32, 24));
    this.mesh = new THREE.Mesh(sphereGeo, materials.ballRubber);
    this.mesh.name = 'WaterPoloBallMesh';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);
  }
}
