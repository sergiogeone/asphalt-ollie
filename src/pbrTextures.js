import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildNormalFromHeight(heightField, size, strength = 2.2) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const sample = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightField[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hU = sample(x, y - 1);
      const hD = sample(x, y + 1);

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildGrayscaleCanvas(values, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    const idx = i * 4;
    d[idx] = v;
    d[idx + 1] = v;
    d[idx + 2] = v;
    d[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeTexture(canvas, { isColor = false, repeat = [1, 1], anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Injects world-space low-frequency random variation into MeshStandardMaterial
 * so tiled ground textures never show a repetitive grid pattern.
 */
export function applyAntiTilingVariation(material, { scale = 0.14, colorStrength = 0.13, roughStrength = 0.12 } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uVarScale = { value: scale };
    shader.uniforms.uColorVar = { value: colorStrength };
    shader.uniforms.uRoughVar = { value: roughStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCustomWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vCustomWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCustomWorldPos;
        uniform float uVarScale;
        uniform float uColorVar;
        uniform float uRoughVar;
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float macroN = valueNoise(vCustomWorldPos.xz * uVarScale) * 0.65
                     + valueNoise(vCustomWorldPos.xz * (uVarScale * 2.7) + 11.3) * 0.35;
        diffuseColor.rgb *= 1.0 + (macroN - 0.5) * uColorVar;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float roughN = valueNoise(vCustomWorldPos.xz * (uVarScale * 1.6) + 5.7);
        roughnessFactor = clamp(roughnessFactor + (roughN - 0.5) * uRoughVar, 0.08, 1.0);`
      );
  };
  material.customProgramCacheKey = () => `anti-tile-${scale}-${colorStrength}-${roughStrength}`;
  return material;
}

export function createAsphaltPBR(anisotropy = 8, repeat = [3, 42]) {
  const size = 256;
  const rng = mulberry32(101);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const grain = rng();
      const speck = rng() > 0.94 ? (rng() - 0.5) * 0.25 : 0;
      const wear = Math.sin((x / size) * Math.PI * 6) * 0.04;
      const h = 0.5 + (grain - 0.5) * 0.28 + speck;
      height[i] = h;
      rough[i] = Math.max(0.32, Math.min(0.92, 0.58 + (grain - 0.5) * 0.22 - wear * 3.5));

      const base = 52 + (grain - 0.5) * 22 + speck * 35 + wear * 28;
      const idx = i * 4;
      img.data[idx] = Math.max(20, Math.min(115, base - 2));
      img.data[idx + 1] = Math.max(24, Math.min(120, base + 2));
      img.data[idx + 2] = Math.max(30, Math.min(130, base + 10));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle tar cracks
  ctx.strokeStyle = 'rgba(20, 24, 32, 0.75)';
  ctx.lineWidth = 1.4;
  for (let c = 0; c < 5; c++) {
    let cx = rng() * size;
    let cy = rng() * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += (rng() - 0.5) * 22;
      cy += 8 + rng() * 16;
      ctx.lineTo(cx, cy);
      const ix = ((Math.round(cx) % size) + size) % size;
      const iy = ((Math.round(cy) % size) + size) % size;
      height[iy * size + ix] = 0.15;
      rough[iy * size + ix] = 0.55;
    }
    ctx.stroke();
  }

  return {
    map: makeTexture(colorCanvas, { isColor: true, repeat, anisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(height, size, 2.4), { repeat, anisotropy }),
    roughnessMap: makeTexture(buildGrayscaleCanvas(rough, size), { repeat, anisotropy })
  };
}

export function createSandPBR(anisotropy = 8, repeat = [2, 42]) {
  const size = 256;
  const rng = mulberry32(202);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const grain = rng();
      const ripple = Math.sin((y / size) * Math.PI * 10 + Math.sin((x / size) * Math.PI * 4) * 1.4) * 0.16;
      height[i] = 0.5 + ripple + (grain - 0.5) * 0.25;
      rough[i] = 0.88 + (grain - 0.5) * 0.1;

      const idx = i * 4;
      const lum = (grain - 0.5) * 26 + ripple * 24;
      img.data[idx] = Math.max(180, Math.min(255, 242 + lum));
      img.data[idx + 1] = Math.max(155, Math.min(245, 214 + lum));
      img.data[idx + 2] = Math.max(100, Math.min(200, 142 + lum * 0.8));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: makeTexture(colorCanvas, { isColor: true, repeat, anisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(height, size, 2.0), { repeat, anisotropy }),
    roughnessMap: makeTexture(buildGrayscaleCanvas(rough, size), { repeat, anisotropy })
  };
}

export function createGrassPBR(anisotropy = 8, repeat = [22, 42]) {
  const size = 256;
  const rng = mulberry32(303);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const n = rng();
      const patch = Math.sin((x / size) * Math.PI * 4) * Math.cos((y / size) * Math.PI * 4) * 0.15;
      height[i] = 0.45 + (n - 0.5) * 0.45 + patch;
      rough[i] = 0.84 + (n - 0.5) * 0.12;

      const idx = i * 4;
      img.data[idx] = Math.max(20, Math.min(110, 44 + (n - 0.5) * 28 + patch * 30));
      img.data[idx + 1] = Math.max(95, Math.min(210, 148 + (n - 0.5) * 45 + patch * 40));
      img.data[idx + 2] = Math.max(25, Math.min(100, 56 + (n - 0.5) * 20));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: makeTexture(colorCanvas, { isColor: true, repeat, anisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(height, size, 2.8), { repeat, anisotropy }),
    roughnessMap: makeTexture(buildGrayscaleCanvas(rough, size), { repeat, anisotropy })
  };
}

export function createPalmBarkPBR(anisotropy = 4) {
  const size = 128;
  const rng = mulberry32(404);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const ring = Math.sin((y / size) * Math.PI * 16);
    const ringCrease = ring > 0.7 ? -0.3 : 0;
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const fiber = rng();
      height[i] = 0.5 + ring * 0.25 + ringCrease + (fiber - 0.5) * 0.2;
      rough[i] = 0.88 + (fiber - 0.5) * 0.1;

      const idx = i * 4;
      const shade = ring * 18 + ringCrease * 35 + (fiber - 0.5) * 20;
      img.data[idx] = Math.max(45, Math.min(165, 114 + shade));
      img.data[idx + 1] = Math.max(25, Math.min(115, 72 + shade * 0.75));
      img.data[idx + 2] = Math.max(10, Math.min(75, 42 + shade * 0.5));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: makeTexture(colorCanvas, { isColor: true, repeat: [1, 1], anisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(height, size, 3.0), { repeat: [1, 1], anisotropy }),
    roughnessMap: makeTexture(buildGrayscaleCanvas(rough, size), { repeat: [1, 1], anisotropy })
  };
}

export function createPalmFrondPBR(anisotropy = 4) {
  const size = 256;
  const rng = mulberry32(505);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);

  // Central stem
  ctx.strokeStyle = '#65A30D';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(size / 2, size);
  ctx.lineTo(size / 2, 12);
  ctx.stroke();

  // Serrated palm leaflets on both sides with alpha transparency between them
  const leaflets = 18;
  for (let i = 0; i < leaflets; i++) {
    const t = i / (leaflets - 1);
    const y = size - 16 - t * (size - 34);
    const span = Math.sin(t * Math.PI * 0.92 + 0.15) * (size * 0.44);
    const droop = 18 + t * 14;

    for (const dir of [-1, 1]) {
      const shade = Math.round(135 + rng() * 45 - t * 20);
      ctx.fillStyle = `rgb(${Math.round(shade * 0.32)}, ${shade}, ${Math.round(shade * 0.28)})`;
      ctx.beginPath();
      ctx.moveTo(size / 2, y);
      ctx.quadraticCurveTo(size / 2 + dir * span * 0.55, y - droop * 0.65, size / 2 + dir * span, y + droop * 0.35);
      ctx.quadraticCurveTo(size / 2 + dir * span * 0.5, y - droop * 0.15, size / 2, y + 6);
      ctx.closePath();
      ctx.fill();
    }
  }

  const imgData = ctx.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const a = imgData[i * 4 + 3] / 255;
    height[i] = a > 0.2 ? 0.55 + (rng() - 0.5) * 0.2 : 0.0;
    rough[i] = 0.58 + (rng() - 0.5) * 0.14;
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(buildNormalFromHeight(height, size, 2.2));
  normalMap.anisotropy = anisotropy;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(buildGrayscaleCanvas(rough, size));
  roughnessMap.anisotropy = anisotropy;
  roughnessMap.needsUpdate = true;

  return { map, normalMap, roughnessMap };
}

export function createWornLineTexture(anisotropy = 4) {
  const w = 64;
  const h = 128;
  const rng = mulberry32(606);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const edgeDist = Math.min(x / w, (w - 1 - x) / w, y / h, (h - 1 - y) / h);
      const chip = rng();
      const scratch = Math.sin(y * 0.45 + x * 0.2) * 0.15 + (chip - 0.5) * 0.55;
      const alpha = edgeDist < 0.08 ? (edgeDist / 0.08) * (0.65 + chip * 0.35) : chip > 0.18 ? 0.92 : 0.28;
      const shade = Math.max(190, Math.min(248, 232 + scratch * 32));
      d[idx] = shade;
      d[idx + 1] = shade - 2;
      d[idx + 2] = shade - 8;
      d[idx + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createRampPBR(anisotropy = 4) {
  const size = 256;
  const rng = mulberry32(707);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const plankIdx = Math.floor(x / 64);
      const seam = x % 64 < 2 || y % 128 < 2;
      const grain = Math.sin(y * 0.35 + Math.sin(x * 0.18 + plankIdx * 3.1) * 2.5) * 0.5 + 0.5;
      const noise = rng();
      const centerDist = Math.abs(x / size - 0.5);
      const scuff = centerDist < 0.28 ? (0.28 - centerDist) * 0.5 : 0;

      height[i] = seam ? 0.18 : 0.55 + (grain - 0.5) * 0.18 + (noise - 0.5) * 0.1;
      rough[i] = seam ? 0.9 : 0.66 - scuff * 0.35 + (noise - 0.5) * 0.1;

      const idx = i * 4;
      const toneOffset = (plankIdx % 2 === 0 ? 8 : -6) + (grain - 0.5) * 22 + (noise - 0.5) * 14 - scuff * 35;
      const seamDark = seam ? 0.55 : 1.0;
      img.data[idx] = Math.max(40, Math.min(240, (194 + toneOffset) * seamDark));
      img.data[idx + 1] = Math.max(30, Math.min(210, (132 + toneOffset * 0.8) * seamDark));
      img.data[idx + 2] = Math.max(20, Math.min(160, (68 + toneOffset * 0.5) * seamDark));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Yellow & black diagonal warning stripes near the top launch lip (y: 0..38)
  const stripeH = 38;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, size, stripeH);
  ctx.clip();
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, 0, size, stripeH);
  ctx.fillStyle = '#18181B';
  for (let sx = -size; sx < size * 2; sx += 32) {
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx + 16, 0);
    ctx.lineTo(sx - 12, stripeH);
    ctx.lineTo(sx - 28, stripeH);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Dark border line under hazard strip
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, stripeH, size, 4);

  // Bright yellow forward-pointing chevron arrows so narrow ramps read clearly from afar
  for (const cy of [90, 148, 206]) {
    ctx.beginPath();
    ctx.moveTo(size * 0.5, cy - 26);
    ctx.lineTo(size * 0.82, cy + 6);
    ctx.lineTo(size * 0.68, cy + 18);
    ctx.lineTo(size * 0.5, cy);
    ctx.lineTo(size * 0.32, cy + 18);
    ctx.lineTo(size * 0.18, cy + 6);
    ctx.closePath();
    ctx.fillStyle = '#FACC15';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
  }

  // Subtle screw heads along plank seams
  ctx.fillStyle = '#475569';
  for (let px = 16; px < size; px += 64) {
    for (let py = 54; py < size; py += 64) {
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    map: makeTexture(colorCanvas, { isColor: true, repeat: [1, 1], anisotropy }),
    normalMap: makeTexture(buildNormalFromHeight(height, size, 2.2), { repeat: [1, 1], anisotropy }),
    roughnessMap: makeTexture(buildGrayscaleCanvas(rough, size), { repeat: [1, 1], anisotropy })
  };
}
