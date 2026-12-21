import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import type { GraphicsQuality, LightingPreset } from '../config/SettingsConfig';
import type { ResourceRegistry } from '../core/ResourceRegistry';

export interface LightingPresetValues {
  backgroundHex: number;
  fogHex: number;
  fogDensity: number;
  keyColor: number;
  keyIntensity: number;
  rimColor: number;
  rimIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  fixtureEmissive: number;
  areaLightIntensity: number;
}

export const LIGHTING_PRESETS: Record<LightingPreset, LightingPresetValues> = {
  match: {
    backgroundHex: 0x09131e,
    fogHex: 0x09131e,
    fogDensity: 0.0078,
    keyColor: 0xfff6e8,
    keyIntensity: 2.3,
    rimColor: 0x8bc9ff,
    rimIntensity: 0.92,
    hemiSky: 0xaad4f5,
    hemiGround: 0x0d4f73,
    hemiIntensity: 1.12,
    exposure: 1.06,
    fixtureEmissive: 1.85,
    areaLightIntensity: 6.0,
  },
  daylight: {
    backgroundHex: 0x162b40,
    fogHex: 0x162b40,
    fogDensity: 0.0066,
    keyColor: 0xffffff,
    keyIntensity: 2.55,
    rimColor: 0xbfe3ff,
    rimIntensity: 1.05,
    hemiSky: 0xdff2ff,
    hemiGround: 0x166d93,
    hemiIntensity: 1.48,
    exposure: 1.1,
    fixtureEmissive: 1.45,
    areaLightIntensity: 5.2,
  },
  night: {
    backgroundHex: 0x050b13,
    fogHex: 0x050b13,
    fogDensity: 0.0094,
    keyColor: 0xeef6ff,
    keyIntensity: 2.1,
    rimColor: 0x38bdf8,
    rimIntensity: 1.1,
    hemiSky: 0x4b7ba6,
    hemiGround: 0x063757,
    hemiIntensity: 0.82,
    exposure: 1.02,
    fixtureEmissive: 2.25,
    areaLightIntensity: 7.0,
  },
};

export class LightingRig {
  public readonly group = new THREE.Group();
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly poolGlowLightA: THREE.PointLight;
  private readonly poolGlowLightB: THREE.PointLight;
  private readonly areaLights: THREE.RectAreaLight[] = [];
  private readonly fixtureMaterial: THREE.MeshStandardMaterial;

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    fixtureMaterial: THREE.MeshStandardMaterial,
    registry: ResourceRegistry,
    isSoftwareGl: boolean,
  ) {
    this.group.name = 'StadiumLightingRig';
    this.fixtureMaterial = fixtureMaterial;

    // Procedural RoomEnvironment reflections for stainless steel, water, and glass
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = registry.trackRenderTarget(pmremGenerator.fromScene(roomEnv, 0.04));
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Cool sky / aqua pool-bounce hemisphere fill
    this.hemiLight = new THREE.HemisphereLight(0xaad4f5, 0x0d4f73, 1.15);
    this.hemiLight.position.set(0, 22, 0);
    this.group.add(this.hemiLight);

    // Primary warm overhead broadcast key light (ONLY shadow caster for tight budget)
    this.keyLight = new THREE.DirectionalLight(0xfff6e8, 2.35);
    this.keyLight.position.set(12, 24, 14);
    this.keyLight.target.position.set(0, 0, 0);
    this.keyLight.castShadow = !isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 6;
    this.keyLight.shadow.camera.far = 58;
    this.keyLight.shadow.camera.left = -26;
    this.keyLight.shadow.camera.right = 26;
    this.keyLight.shadow.camera.top = 18;
    this.keyLight.shadow.camera.bottom = -18;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.group.add(this.keyLight);
    this.group.add(this.keyLight.target);

    // Cool rim backlight for dramatic truss & goal silhouette separation
    this.rimLight = new THREE.DirectionalLight(0x8bc9ff, 0.95);
    this.rimLight.position.set(-16, 18, -16);
    this.rimLight.target.position.set(0, 0, 0);
    this.rimLight.castShadow = false;
    this.group.add(this.rimLight);
    this.group.add(this.rimLight.target);

    // Subtle underwater cyan bounce illuminating pool walls and lane stripes
    this.poolGlowLightA = new THREE.PointLight(0x22c8e8, 12, 28, 1.5);
    this.poolGlowLightA.position.set(-8, -0.5, 0);
    this.poolGlowLightB = new THREE.PointLight(0x22c8e8, 12, 28, 1.5);
    this.poolGlowLightB.position.set(8, -0.5, 0);
    this.group.add(this.poolGlowLightA);
    this.group.add(this.poolGlowLightB);

    // Overhead sports softboxes (RectAreaLight skipped on software WebGL)
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      for (const zPos of [-8, 8]) {
        const panel = new THREE.RectAreaLight(0xf0f8ff, 6.5, 28, 3.2);
        panel.position.set(0, 14.2, zPos);
        panel.lookAt(0, 0, zPos * 0.25);
        this.group.add(panel);
        this.areaLights.push(panel);
      }
    }
  }

  public applyPreset(preset: LightingPreset, scene: THREE.Scene, renderer: THREE.WebGLRenderer): LightingPresetValues {
    const p = LIGHTING_PRESETS[preset];
    scene.background = new THREE.Color(p.backgroundHex);
    scene.fog = new THREE.FogExp2(p.fogHex, p.fogDensity);

    this.keyLight.color.setHex(p.keyColor);
    this.keyLight.intensity = p.keyIntensity;
    this.rimLight.color.setHex(p.rimColor);
    this.rimLight.intensity = p.rimIntensity;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;

    renderer.toneMappingExposure = p.exposure;
    this.fixtureMaterial.emissiveIntensity = p.fixtureEmissive;

    for (let i = 0; i < this.areaLights.length; i++) {
      this.areaLights[i].intensity = p.areaLightIntensity;
    }
    return p;
  }

  public setQuality(quality: GraphicsQuality, isSoftwareGl: boolean): void {
    const shadows = !isSoftwareGl && quality !== 'low';
    this.keyLight.castShadow = shadows;

    const targetMapSize = quality === 'medium' ? 1024 : 2048;
    if (this.keyLight.shadow.mapSize.x !== targetMapSize) {
      this.keyLight.shadow.mapSize.set(targetMapSize, targetMapSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    const showArea = !isSoftwareGl && (quality === 'high' || quality === 'ultra');
    for (let i = 0; i < this.areaLights.length; i++) {
      this.areaLights[i].visible = showArea;
    }

    const showPoolBounce = quality !== 'low';
    this.poolGlowLightA.visible = showPoolBounce;
    this.poolGlowLightB.visible = showPoolBounce;
  }

  public setShadowsEnabled(enabled: boolean, isSoftwareGl: boolean): void {
    this.keyLight.castShadow = enabled && !isSoftwareGl;
  }
}
