import * as THREE from 'three';

export interface ArenaPerfProfile {
  webglSupported: boolean;
  isSoftwareGl: boolean;
  isMobileViewport: boolean;
  isLowMemMobile: boolean;
  maxDpr: number;
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowMapType: THREE.ShadowMapType;
  maxAnisotropy: number;
  crowdCount: number;
  sparkCount: number;
  flameUpdateIntervalSec: number;
}

/**
 * Probes WebGL support & GPU tier safely, immediately releasing the temporary probe context
 * so mobile browsers with strict context limits (e.g. Samsung SM-A042F, 3 GB RAM) do not leak slots.
 */
export function getArenaPerfProfile(desktopMaxDpr = 1.75): ArenaPerfProfile {
  let webglSupported = false;
  let isSoftwareGl = true;

  try {
    const probeCanvas = document.createElement('canvas');
    const probeGl =
      probeCanvas.getContext('webgl2') ||
      probeCanvas.getContext('webgl') ||
      probeCanvas.getContext('experimental-webgl');

    if (probeGl) {
      webglSupported = true;
      const gl = probeGl as WebGLRenderingContext | WebGL2RenderingContext;
      try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
        const lower = rendererStr.toLowerCase();
        isSoftwareGl =
          lower.includes('swiftshader') ||
          lower.includes('llvmpipe') ||
          lower.includes('software') ||
          lower.includes('mesa offscreen');
      } catch {
        isSoftwareGl = false;
      } finally {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    }
  } catch {
    webglSupported = false;
    isSoftwareGl = true;
  }

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768;
  const isMobileViewport = isCoarsePointer || isNarrow;

  const deviceMem =
    typeof navigator !== 'undefined' && 'deviceMemory' in navigator
      ? Number((navigator as {deviceMemory?: number}).deviceMemory)
      : undefined;
  const isLowMemMobile =
    isMobileViewport &&
    (deviceMem === undefined || Number.isNaN(deviceMem) || deviceMem <= 4);

  // Target DPR 1.0 on mobile & software GL; preserve higher DPR on desktop GPUs.
  const maxDpr = isSoftwareGl || isMobileViewport ? 1.0 : desktopMaxDpr;

  // PowerVR GE8320 / 3GB mobile GPUs benefit substantially from skipping multi-sample resolve &
  // lowering shadow map size from 1024x1024 (PCFSoftShadowMap) to 512x512 (PCFShadowMap).
  const antialias = !isSoftwareGl && !isLowMemMobile;
  const shadowsEnabled = !isSoftwareGl;
  const shadowMapSize = isMobileViewport ? 512 : 1024;
  const shadowMapType = isMobileViewport ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  const maxAnisotropy = isMobileViewport ? 2 : 8;
  const crowdCount = isSoftwareGl ? 48 : isMobileViewport ? 56 : 96;
  const sparkCount = isSoftwareGl ? 24 : isMobileViewport ? 28 : 56;
  const flameUpdateIntervalSec = isMobileViewport ? 1 / 20 : 0;

  return {
    webglSupported,
    isSoftwareGl,
    isMobileViewport,
    isLowMemMobile,
    maxDpr,
    antialias,
    shadowsEnabled,
    shadowMapSize,
    shadowMapType,
    maxAnisotropy,
    crowdCount,
    sparkCount,
    flameUpdateIntervalSec,
  };
}

/**
 * Software WebGL fence-based post-draw pacing so CPU-rasterized headless/VDI sessions
 * finish GPU command submission before scheduling the next animation frame.
 */
export function scheduleAfterSoftwareDraw(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  delayMs = 60,
): () => void {
  let cancelled = false;
  let timerId = 0;

  try {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (cancelled) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(() => {
            if (!cancelled) cb();
          }, delayMs);
        }
      };
      timerId = window.setTimeout(poll, 6);
      return () => {
        cancelled = true;
        window.clearTimeout(timerId);
        if (sync) {
          try {
            gl.deleteSync(sync);
          } catch {
            // Ignore
          }
        }
      };
    }
  } catch {
    // Fallback to simple bounded timeout if WebGL2 sync fences are unavailable
  }

  timerId = window.setTimeout(() => {
    if (!cancelled) cb();
  }, delayMs);
  return () => {
    cancelled = true;
    window.clearTimeout(timerId);
  };
}
