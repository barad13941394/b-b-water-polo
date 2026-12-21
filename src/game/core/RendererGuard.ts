import * as THREE from 'three';
import type { GraphicsQuality } from '../config/SettingsConfig';

/**
 * Detects software WebGL rasterizers (SwiftShader, llvmpipe, WARP) using
 * the WebGL renderer string rather than user agent sniffing.
 */
export function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function createConfiguredRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean,
  quality: GraphicsQuality,
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    stencil: false,
  });

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !isSoftwareGl && quality !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(getTargetPixelRatio(isSoftwareGl, quality));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.setAttribute('aria-label', 'B&B WATERPOLO 3D Indoor Championship Pool');

  container.appendChild(canvas);
  return renderer;
}

export function isMobileViewportOrTouch(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse || Math.min(window.innerWidth, window.innerHeight) <= 768;
}

export function getTargetPixelRatio(isSoftwareGl: boolean, quality: GraphicsQuality): number {
  if (isSoftwareGl) return 1;
  const dpr = window.devicePixelRatio || 1;
  const mobile = isMobileViewportOrTouch();
  if (quality === 'low') return 1;
  if (quality === 'medium') return Math.min(dpr, mobile ? 1.2 : 1.35);
  if (quality === 'high') return Math.min(dpr, mobile ? 1.5 : 1.75);
  return Math.min(dpr, mobile ? 1.75 : 2);
}
