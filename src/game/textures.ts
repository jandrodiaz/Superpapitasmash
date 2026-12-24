import * as THREE from 'three';

function hash2d(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2d(xi, yi, seed);
  const b = hash2d(xi + 1, yi, seed);
  const c = hash2d(xi, yi + 1, seed);
  const d = hash2d(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function createNoiseTexture(
  baseHex: number,
  darkHex: number,
  lightHex: number,
  freq = 0.08,
  seed = 7,
  uvScale = 3,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const base = new THREE.Color(baseHex);
  const dark = new THREE.Color(darkHex);
  const light = new THREE.Color(lightHex);
  const tmp = new THREE.Color();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n =
        smoothNoise(x * freq, y * freq, seed) * 0.65 +
        smoothNoise(x * freq * 2.1, y * freq * 2.1, seed + 17) * 0.35;
      const grain = ((x * 37 + y * 91) % 23) / 23 * 0.08;
      tmp.copy(dark).lerp(light, n).lerp(base, 0.45);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(Math.min(1, tmp.r + grain) * 255);
      img.data[idx + 1] = Math.round(Math.min(1, tmp.g + grain) * 255);
      img.data[idx + 2] = Math.round(Math.min(1, tmp.b + grain) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(uvScale, uvScale);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLabelSprite(
  text: string,
  color = '#ffffff',
  outlineColor = 'rgba(20, 20, 50, 0.92)',
  scaleX = 2.6,
  scaleY = 0.65,
  fontSize = 68,
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 16;
  ctx.strokeStyle = outlineColor;
  ctx.strokeText(text, 256, 64);
  ctx.fillStyle = color;
  ctx.fillText(text, 256, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleX, scaleY, 1);
  sprite.renderOrder = 20;
  return sprite;
}

export function createTextPlane(
  text: string,
  color: string,
  width: number,
  height: number,
  fontSize = 110,
): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(width, height);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  return new THREE.Mesh(geo, mat);
}

export function extrudeProfile(points: Array<[number, number]>, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

export function roundedTaperProfile(
  halfW: number,
  halfH: number,
  topScale: number,
  bottomScale: number,
): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  const segments = 32;
  for (let i = 0; i < segments; i++) {
    const a = (Math.PI * 2 * i) / segments;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = Math.sign(c) * Math.pow(Math.abs(c), 0.42) * halfW;
    const y = Math.sign(s) * Math.pow(Math.abs(s), 0.42) * halfH;
    const taper = bottomScale + (topScale - bottomScale) * ((y / halfH + 1) * 0.5);
    points.push([x * taper, y]);
  }
  return points;
}
