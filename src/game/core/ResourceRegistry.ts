import type * as THREE from 'three';

/**
 * Tracks all allocated GPU resources so disposal is deterministic and leak-free.
 */
export class ResourceRegistry {
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();
  private readonly renderTargets = new Set<THREE.WebGLRenderTarget>();

  public trackGeometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.add(geometry);
    return geometry;
  }

  public trackMaterial<T extends THREE.Material>(material: T): T {
    this.materials.add(material);
    return material;
  }

  public trackTexture<T extends THREE.Texture>(texture: T): T {
    this.textures.add(texture);
    return texture;
  }

  public trackRenderTarget<T extends THREE.WebGLRenderTarget>(target: T): T {
    this.renderTargets.add(target);
    return target;
  }

  public disposeAll(): void {
    this.geometries.forEach((geometry) => geometry.dispose());
    this.geometries.clear();

    this.materials.forEach((material) => material.dispose());
    this.materials.clear();

    this.textures.forEach((texture) => texture.dispose());
    this.textures.clear();

    this.renderTargets.forEach((target) => target.dispose());
    this.renderTargets.clear();
  }
}
