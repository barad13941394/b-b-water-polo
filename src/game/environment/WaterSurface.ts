import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { GraphicsQuality, LightingPreset } from '../config/SettingsConfig';
import type { ResourceRegistry } from '../core/ResourceRegistry';

interface WaveComponent {
  dx: number;
  dz: number;
  amplitude: number;
  frequency: number;
  speed: number;
}

const WAVE_COMPONENTS: readonly WaveComponent[] = [
  { dx: 0.94, dz: 0.34, amplitude: 0.022, frequency: 0.62, speed: 1.55 },
  { dx: -0.45, dz: 0.89, amplitude: 0.017, frequency: 0.95, speed: 1.92 },
  { dx: 0.32, dz: -0.95, amplitude: 0.012, frequency: 1.48, speed: 2.42 },
  { dx: -0.82, dz: -0.57, amplitude: 0.008, frequency: 2.15, speed: 2.85 },
  { dx: 0.71, dz: 0.71, amplitude: 0.005, frequency: 3.1, speed: 3.4 },
];

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWaveScale;
  uniform float uHalfLength;
  uniform float uHalfWidth;
  uniform vec2 uPlayerPos;
  uniform vec2 uPlayerVel;
  uniform float uPlayerDisturb;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vEdgeDist;

  float evalWave(vec2 p, vec2 dir, float amp, float freq, float speed) {
    return amp * sin(dot(p, dir) * freq + uTime * speed);
  }

  vec2 evalWaveDeriv(vec2 p, vec2 dir, float amp, float freq, float speed) {
    float c = cos(dot(p, dir) * freq + uTime * speed) * amp * freq;
    return dir * c;
  }

  void main() {
    vUv = uv;
    vec3 pos = position;
    vec2 wp = (modelMatrix * vec4(pos, 1.0)).xz;

    // Attenuate wave amplitude slightly near the overflow walls for natural edge damping
    float dxWall = max(0.0, uHalfLength - abs(wp.x));
    float dzWall = max(0.0, uHalfWidth - abs(wp.y));
    float edgeDist = min(dxWall, dzWall);
    vEdgeDist = edgeDist;
    float edgeDamp = mix(0.45, 1.0, smoothstep(0.0, 2.2, edgeDist));
    float ampScale = uWaveScale * edgeDamp;

    float h = 0.0;
    vec2 grad = vec2(0.0);

    vec2 d0 = normalize(vec2(0.94, 0.34));
    vec2 d1 = normalize(vec2(-0.45, 0.89));
    vec2 d2 = normalize(vec2(0.32, -0.95));
    vec2 d3 = normalize(vec2(-0.82, -0.57));
    vec2 d4 = normalize(vec2(0.71, 0.71));

    h += evalWave(wp, d0, 0.022 * ampScale, 0.62, 1.55);
    h += evalWave(wp, d1, 0.017 * ampScale, 0.95, 1.92);
    h += evalWave(wp, d2, 0.012 * ampScale, 1.48, 2.42);
    h += evalWave(wp, d3, 0.008 * ampScale, 2.15, 2.85);
    h += evalWave(wp, d4, 0.005 * ampScale, 3.10, 3.40);

    grad += evalWaveDeriv(wp, d0, 0.022 * ampScale, 0.62, 1.55);
    grad += evalWaveDeriv(wp, d1, 0.017 * ampScale, 0.95, 1.92);
    grad += evalWaveDeriv(wp, d2, 0.012 * ampScale, 1.48, 2.42);
    grad += evalWaveDeriv(wp, d3, 0.008 * ampScale, 2.15, 2.85);
    grad += evalWaveDeriv(wp, d4, 0.005 * ampScale, 3.10, 3.40);

    // Localized concentric ripple disturbance around the athlete
    vec2 toPlayer = wp - uPlayerPos;
    float pDist = length(toPlayer);
    float rippleMask = exp(-pDist * 0.48) * smoothstep(5.8, 0.25, pDist) * uPlayerDisturb;
    float pWave = sin(pDist * 5.2 - uTime * 7.2) * 0.028 * rippleMask;
    float pDeriv = cos(pDist * 5.2 - uTime * 7.2) * 5.2 * 0.028 * rippleMask;
    vec2 pDir = pDist > 0.001 ? toPlayer / pDist : vec2(0.0);
    h += pWave;
    grad += pDir * pDeriv;

    // PlaneGeometry is rotated -PI/2 around X so local Z becomes world +Y
    pos.z += h;

    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(vec3(-grad.x, 1.0, -grad.y));

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWaveScale;
  uniform float uQualityLevel;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uReflectSky;
  uniform vec3 uKeyLightDir;
  uniform vec3 uKeyLightColor;
  uniform float uLightBoost;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec2 uPlayerPos;
  uniform vec2 uPlayerVel;
  uniform float uPlayerDisturb;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vEdgeDist;

  // Lightweight multi-octave ripple perturbation for crisp high-frequency sparkle
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  vec3 perturbNormal(vec3 baseN, vec2 p, float t) {
    float e = 0.08;
    float s1 = vnoise(p * 1.45 + vec2(t * 0.42, -t * 0.28));
    float s1x = vnoise((p + vec2(e, 0.0)) * 1.45 + vec2(t * 0.42, -t * 0.28));
    float s1z = vnoise((p + vec2(0.0, e)) * 1.45 + vec2(t * 0.42, -t * 0.28));

    float s2 = 0.0;
    float s2x = 0.0;
    float s2z = 0.0;
    if (uQualityLevel > 0.5) {
      s2 = vnoise(p * 3.1 - vec2(t * 0.55, t * 0.36));
      s2x = vnoise((p + vec2(e, 0.0)) * 3.1 - vec2(t * 0.55, t * 0.36));
      s2z = vnoise((p + vec2(0.0, e)) * 3.1 - vec2(t * 0.55, t * 0.36));
    }

    float dx = ((s1x - s1) * 0.55 + (s2x - s2) * 0.32) * (0.28 + 0.35 * uWaveScale) / e;
    float dz = ((s1z - s1) * 0.55 + (s2z - s2) * 0.32) * (0.28 + 0.35 * uWaveScale) / e;
    return normalize(vec3(baseN.x - dx * 0.35, baseN.y, baseN.z - dz * 0.35));
  }

  // Procedural indoor stadium ceiling floodlight reflections (elongated parallel LED banks)
  vec3 sampleArenaReflection(vec3 R) {
    float up = clamp(R.y, 0.0, 1.0);
    vec3 env = mix(uDeepColor * 0.55, uReflectSky, pow(up, 0.65));

    if (R.y > 0.08) {
      float tCeiling = 14.5 / max(R.y, 0.08);
      vec2 hit = vWorldPos.xz + R.xz * tCeiling;

      // Four longitudinal suspended floodlight strips over the 25x20 pool
      float stripMask = 0.0;
      for (int i = 0; i < 4; i++) {
        float zLine = -10.5 + float(i) * 7.0;
        float distZ = abs(hit.y - zLine);
        float inX = smoothstep(18.0, 14.0, abs(hit.x));
        float bankPulse = 0.65 + 0.35 * step(0.18, fract((hit.x + 18.0) / 4.5));
        stripMask += smoothstep(0.92, 0.12, distZ) * inX * bankPulse;
      }

      // Subtle roof truss rib shadows across reflection
      float trussShadow = 0.78 + 0.22 * smoothstep(0.05, 0.25, abs(fract((hit.x + 30.0) / 7.2) - 0.5));
      env *= trussShadow;

      env += vec3(0.92, 0.97, 1.0) * clamp(stripMask, 0.0, 1.6) * 0.85 * uLightBoost;
    }

    return env;
  }

  void main() {
    vec3 N = perturbNormal(normalize(vWorldNormal), vWorldPos.xz, uTime);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float NoV = max(dot(N, V), 0.001);

    // Physical Schlick Fresnel (water IOR ~1.333 => F0 ~0.02)
    float fresnel = 0.025 + 0.975 * pow(1.0 - NoV, 4.2);
    fresnel = clamp(fresnel * 1.12, 0.04, 0.88);

    // Beer-Lambert-inspired color shift: crystal aqua looking down, deeper cobalt at grazing angle
    vec3 waterTint = mix(uShallowColor, uDeepColor, clamp(1.0 - NoV, 0.0, 1.0) * 0.82);

    // Arena ceiling & LED light bank reflections
    vec3 R = reflect(-V, N);
    vec3 reflection = sampleArenaReflection(R);

    // Key directional specular glint
    vec3 L = normalize(uKeyLightDir);
    vec3 H = normalize(L + V);
    float specBroad = pow(max(dot(N, H), 0.0), 48.0) * 0.35;
    float specSharp = pow(max(dot(N, H), 0.0), 280.0) * 1.35;
    vec3 specular = uKeyLightColor * (specBroad + specSharp) * uLightBoost;

    // Gentle secondary specular glint from opposite overhead rim bank
    vec3 L2 = normalize(vec3(-0.35, 0.86, -0.45));
    vec3 H2 = normalize(L2 + V);
    specular += vec3(0.75, 0.92, 1.0) * pow(max(dot(N, H2), 0.0), 160.0) * 0.55 * uLightBoost;

    // Subtle animated meniscus foam right against the overflow coping walls
    float foamNoise = vnoise(vWorldPos.xz * 2.6 + vec2(uTime * 0.35, -uTime * 0.25));
    float edgeFoam = smoothstep(0.45, 0.0, vEdgeDist) * smoothstep(0.32, 0.78, foamNoise) * 0.42;

    // Subtle wave crest brightening
    float crest = smoothstep(0.015, 0.055, vWorldPos.y) * 0.08 * uLightBoost;

    // Subtle bright surface ripple foam ring & trailing wake glint around the athlete
    vec2 relP = vWorldPos.xz - uPlayerPos;
    float dP = length(relP);
    float ringFade = exp(-dP * 0.55) * smoothstep(4.8, 0.25, dP) * uPlayerDisturb;
    float ringCrest = smoothstep(0.35, 0.92, sin(dP * 5.8 - uTime * 7.6)) * ringFade * 0.34;

    float vLen = length(uPlayerVel);
    float wakeFoam = 0.0;
    if (vLen > 0.25) {
      vec2 fwd = uPlayerVel / vLen;
      vec2 side = vec2(-fwd.y, fwd.x);
      float behind = -dot(relP, fwd);
      float across = abs(dot(relP, side));
      float vLine = smoothstep(0.42, 0.04, abs(across - behind * 0.36 - 0.18));
      wakeFoam = vLine * smoothstep(0.0, 0.4, behind) * smoothstep(4.5, 0.8, behind) * min(1.0, vLen / 2.2) * 0.26;
    }

    vec3 finalColor = mix(waterTint, reflection, fresnel) + specular + vec3(0.88, 0.96, 1.0) * (edgeFoam + crest + ringCrest + wakeFoam);

    // Keep transparency balanced so the underwater pool floor and lane markings read crisply!
    float alpha = mix(0.46, 0.86, fresnel);
    alpha = clamp(alpha + (edgeFoam + ringCrest + wakeFoam) * 0.45, 0.42, 0.92);

    // Exponential arena fog matching scene.fog
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    finalColor = mix(finalColor, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

const CAUSTICS_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CAUSTICS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  varying vec3 vWorldPos;

  float causticPattern(vec2 uv, float t) {
    vec2 p = uv * 0.82;
    float a = sin(p.x * 1.9 + t * 1.15) * cos(p.y * 1.7 - t * 0.92);
    float b = sin((p.x + p.y) * 1.45 - t * 1.38) * cos((p.x - p.y) * 1.55 + t * 0.88);
    float c = sin(p.x * 2.8 - p.y * 2.1 + t * 1.72);
    float net = abs(a + b * 0.72 + c * 0.35);
    return pow(clamp(1.0 - net * 0.78, 0.0, 1.0), 3.6);
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float c1 = causticPattern(p, uTime);
    float c2 = causticPattern(p * 1.32 + vec2(3.1, -2.4), uTime * 1.2 + 1.5);
    float intensity = (c1 * 0.65 + c2 * 0.55) * uStrength;

    vec3 color = vec3(0.42, 0.90, 1.0) * intensity;
    gl_FragColor = vec4(color, clamp(intensity, 0.0, 0.52));
  }
`;

const PRESET_WATER_STYLES: Record<
  LightingPreset,
  {
    shallow: number;
    deep: number;
    reflectSky: number;
    lightBoost: number;
    caustics: number;
    keyDir: [number, number, number];
    keyColor: number;
  }
> = {
  match: {
    shallow: 0x0aa5c8,
    deep: 0x033c63,
    reflectSky: 0x1e3a54,
    lightBoost: 1.0,
    caustics: 0.48,
    keyDir: [0.32, 0.88, 0.34],
    keyColor: 0xfff8eb,
  },
  daylight: {
    shallow: 0x1cc3e0,
    deep: 0x0b5d8c,
    reflectSky: 0x8cc2e6,
    lightBoost: 1.12,
    caustics: 0.62,
    keyDir: [0.36, 0.86, 0.38],
    keyColor: 0xffffff,
  },
  night: {
    shallow: 0x0688ae,
    deep: 0x022742,
    reflectSky: 0x0c2036,
    lightBoost: 1.18,
    caustics: 0.55,
    keyDir: [0.28, 0.9, 0.32],
    keyColor: 0xe6f4ff,
  },
};

export class WaterSurface {
  public readonly group = new THREE.Group();
  public readonly mesh: THREE.Mesh;
  public readonly causticsMesh: THREE.Mesh;
  private readonly waterMaterial: THREE.ShaderMaterial;
  private readonly causticsMaterial: THREE.ShaderMaterial;
  private elapsedTime = 0;
  private waveScale = 0.9;
  private currentQuality: GraphicsQuality = 'high';

  constructor(registry: ResourceRegistry, isSoftwareGl: boolean) {
    this.group.name = 'WaterSurfaceGroup';

    const { basinLength, width, depth, waterLevel } = ARENA_CONFIG.pool;
    const segX = isSoftwareGl ? 64 : 112;
    const segZ = isSoftwareGl ? 40 : 72;

    const waterGeo = new THREE.PlaneGeometry(basinLength, width, segX, segZ);

    const style = PRESET_WATER_STYLES.match;
    this.waterMaterial = registry.trackMaterial(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uWaveScale: { value: this.waveScale },
          uQualityLevel: { value: isSoftwareGl ? 1 : 2 },
          uHalfLength: { value: basinLength * 0.5 },
          uHalfWidth: { value: width * 0.5 },
          uShallowColor: { value: new THREE.Color(style.shallow) },
          uDeepColor: { value: new THREE.Color(style.deep) },
          uReflectSky: { value: new THREE.Color(style.reflectSky) },
          uKeyLightDir: { value: new THREE.Vector3(...style.keyDir).normalize() },
          uKeyLightColor: { value: new THREE.Color(style.keyColor) },
          uLightBoost: { value: style.lightBoost },
          uFogColor: { value: new THREE.Color(0x0b1623) },
          uFogDensity: { value: 0.0085 },
          uPlayerPos: { value: new THREE.Vector2(-2.4, 0.0) },
          uPlayerVel: { value: new THREE.Vector2(0.0, 0.0) },
          uPlayerDisturb: { value: 0.35 },
        },
        vertexShader: WATER_VERTEX_SHADER,
        fragmentShader: WATER_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    );

    this.mesh = new THREE.Mesh(waterGeo, this.waterMaterial);
    this.mesh.name = 'AnimatedWaterSurface';
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = waterLevel;
    this.mesh.renderOrder = 2;
    this.group.add(this.mesh);

    // Animated underwater caustics projection hovering just above the pool floor
    const causticsGeo = registry.trackGeometry(new THREE.PlaneGeometry(basinLength - 0.1, width - 0.1, 1, 1));
    this.causticsMaterial = registry.trackMaterial(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uStrength: { value: style.caustics },
        },
        vertexShader: CAUSTICS_VERTEX_SHADER,
        fragmentShader: CAUSTICS_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.causticsMesh = new THREE.Mesh(causticsGeo, this.causticsMaterial);
    this.causticsMesh.name = 'UnderwaterCaustics';
    this.causticsMesh.rotation.x = -Math.PI / 2;
    this.causticsMesh.position.y = -depth + 0.025;
    this.causticsMesh.renderOrder = 1;
    this.group.add(this.causticsMesh);
  }

  public setQuality(quality: GraphicsQuality, isSoftwareGl: boolean): void {
    const qLevel = quality === 'low' ? 0 : quality === 'medium' ? 1 : 2;
    this.waterMaterial.uniforms.uQualityLevel.value = qLevel;
    this.causticsMesh.visible = quality !== 'low';

    if (this.currentQuality === quality) return;
    this.currentQuality = quality;

    const { basinLength, width } = ARENA_CONFIG.pool;
    const segX = isSoftwareGl
      ? quality === 'low'
        ? 40
        : 64
      : quality === 'low'
        ? 48
        : quality === 'medium'
          ? 76
          : quality === 'high'
            ? 112
            : 144;
    const segZ = isSoftwareGl
      ? quality === 'low'
        ? 26
        : 40
      : quality === 'low'
        ? 30
        : quality === 'medium'
          ? 48
          : quality === 'high'
            ? 72
            : 90;

    const prevGeo = this.mesh.geometry;
    this.mesh.geometry = new THREE.PlaneGeometry(basinLength, width, segX, segZ);
    prevGeo.dispose();
  }

  public setWaveIntensity(value: number): void {
    this.waveScale = value;
    this.waterMaterial.uniforms.uWaveScale.value = value;
  }

  public applyLightingPreset(preset: LightingPreset, fogColorHex: number, fogDensity: number): void {
    const style = PRESET_WATER_STYLES[preset];
    this.waterMaterial.uniforms.uShallowColor.value.setHex(style.shallow);
    this.waterMaterial.uniforms.uDeepColor.value.setHex(style.deep);
    this.waterMaterial.uniforms.uReflectSky.value.setHex(style.reflectSky);
    this.waterMaterial.uniforms.uKeyLightDir.value.set(...style.keyDir).normalize();
    this.waterMaterial.uniforms.uKeyLightColor.value.setHex(style.keyColor);
    this.waterMaterial.uniforms.uLightBoost.value = style.lightBoost;
    this.waterMaterial.uniforms.uFogColor.value.setHex(fogColorHex);
    this.waterMaterial.uniforms.uFogDensity.value = fogDensity;
    this.causticsMaterial.uniforms.uStrength.value = style.caustics;
  }

  public update(elapsedSeconds: number): void {
    this.elapsedTime = elapsedSeconds;
    this.waterMaterial.uniforms.uTime.value = elapsedSeconds;
    this.causticsMaterial.uniforms.uTime.value = elapsedSeconds;
  }

  public setPlayerWake(x: number, z: number, vx: number, vz: number, disturbance: number): void {
    this.waterMaterial.uniforms.uPlayerPos.value.set(x, z);
    this.waterMaterial.uniforms.uPlayerVel.value.set(vx, vz);
    this.waterMaterial.uniforms.uPlayerDisturb.value = disturbance;
  }

  /**
   * CPU mirror of the vertex shader wave field so floating goals, ball, and lane ropes
   * bob in perfect sync with the visible animated water surface.
   */
  public getWaveHeightAt(worldX: number, worldZ: number): number {
    const halfLen = ARENA_CONFIG.pool.basinLength * 0.5;
    const halfWid = ARENA_CONFIG.pool.width * 0.5;
    const edgeDist = Math.min(Math.max(0, halfLen - Math.abs(worldX)), Math.max(0, halfWid - Math.abs(worldZ)));
    const t = Math.min(1, Math.max(0, edgeDist / 2.2));
    const smooth = t * t * (3 - 2 * t);
    const ampScale = this.waveScale * (0.45 + 0.55 * smooth);

    let h = 0;
    for (let i = 0; i < WAVE_COMPONENTS.length; i++) {
      const w = WAVE_COMPONENTS[i];
      const len = Math.hypot(w.dx, w.dz);
      const nx = w.dx / len;
      const nz = w.dz / len;
      h += w.amplitude * ampScale * Math.sin((worldX * nx + worldZ * nz) * w.frequency + this.elapsedTime * w.speed);
    }
    return ARENA_CONFIG.pool.waterLevel + h;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
  }
}
