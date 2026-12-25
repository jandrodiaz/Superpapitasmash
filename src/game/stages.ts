import * as THREE from 'three';
import type { Platform, StageId } from './types';
import { createLabelSprite, createNoiseTexture } from './textures';

export interface AnimatedRef {
  obj: THREE.Object3D;
  baseX: number;
  baseY: number;
  baseZ: number;
  baseRotZ: number;
  phase: number;
  speed: number;
  amp: number;
}

export interface QuestionBlockRef {
  node: THREE.Group;
  boxMesh: THREE.Mesh;
  baseY: number;
  bump: number;
  used: boolean;
  cooldown: number;
  matActive: THREE.MeshStandardMaterial;
  matUsed: THREE.MeshStandardMaterial;
}

export interface StageObjects {
  root: THREE.Group;
  clouds: THREE.Group[];
  riverStrips: THREE.Mesh[];
  ghostNode: THREE.Group | null;
  sombreroNode: THREE.Group | null;
  dynamicPlatform: Platform | null;
  skyColor: number;
  fogColor: number;
  swayObjects: AnimatedRef[];
  crowdBouncers: AnimatedRef[];
  steamPuffs: AnimatedRef[];
  bubbles: AnimatedRef[];
  candleFlames: AnimatedRef[];
  floatingMotes: AnimatedRef[];
  banners: AnimatedRef[];
  sunbeams: THREE.Mesh[];
  questionBlocks: QuestionBlockRef[];
  plantNode: THREE.Group | null;
  plantJawUpper: THREE.Mesh | null;
  plantJawLower: THREE.Mesh | null;
  plantBaseY: number;
}

function makeSeeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function createSkyDome(topHex: number, midHex: number, bottomHex: number): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#' + topHex.toString(16).padStart(6, '0'));
  grad.addColorStop(0.5, '#' + midHex.toString(16).padStart(6, '0'));
  grad.addColorStop(1, '#' + bottomHex.toString(16).padStart(6, '0'));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(85, 24, 16);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false });
  return new THREE.Mesh(geo, mat);
}

function createPatrolQuestionTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  // Warm golden rounded block fill
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#ffe44d');
  g.addColorStop(1, '#f2a516');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // Crisp inner bevel frame
  ctx.strokeStyle = '#9c5608';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, size - 10, size - 10);
  ctx.strokeStyle = '#fff3a1';
  ctx.lineWidth = 4;
  ctx.strokeRect(13, 13, size - 26, size - 26);
  // Original Patrol corner rivets (diamond bolts)
  ctx.fillStyle = '#804100';
  for (const [rx, ry] of [
    [22, 22],
    [size - 22, 22],
    [22, size - 22],
    [size - 22, size - 22],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bold playful ? emblem
  ctx.font = '900 78px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#6e3400';
  ctx.fillText('?', size / 2 + 4, size / 2 + 7);
  ctx.fillStyle = '#fffdf0';
  ctx.fillText('?', size / 2, size / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPatrolBrickTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2dec2';
  ctx.fillRect(0, 0, w, h);
  const brickCols = ['#c85f32', '#d46c3c', '#b8542a', '#de7844'];
  const rows = 4;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : w / 4;
    for (let col = -1; col < 3; col++) {
      ctx.fillStyle = brickCols[(r * 3 + col + 4) % brickCols.length];
      const bx = col * (w / 2) + offset + 3;
      const by = r * rh + 3;
      ctx.fillRect(bx, by, w / 2 - 6, rh - 6);
      ctx.fillStyle = 'rgba(255,240,210,0.22)';
      ctx.fillRect(bx, by, w / 2 - 6, 5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}


/**
 * Collision layout per stage. Every entry is a real standable platform
 * (circle in XZ, `top` = walkable height); the visuals below are drawn
 * from these same numbers so what you see is what you can stand on.
 * Sizes/heights differ per stage on purpose: small pot, wide rooftops,
 * one big hill, broken floors at different heights, etc.
 */
export const STAGE_LAYOUTS: Record<StageId, Platform[]> = {
  // Jungle river: two wide banks, low wooden bridge, high side decks.
  banana: [
    { centerX: -7.2, centerZ: 0, radius: 6.2, top: 0.0 },
    { centerX: 7.2, centerZ: 0, radius: 6.2, top: 0.0 },
    { centerX: 0, centerZ: 0, radius: 3.4, top: -0.9 },
    { centerX: -7.2, centerZ: -3.4, radius: 2.4, top: 3.1 },
    { centerX: 7.2, centerZ: -3.4, radius: 2.4, top: 3.1 },
  ],
  // Fabada pot: SMALL stage. Table sides, broth in the middle,
  // spoon platforms and the pot lid up high.
  faba: [
    { centerX: -5.8, centerZ: 0, radius: 4.6, top: 0.0 },
    { centerX: 5.8, centerZ: 0, radius: 4.6, top: 0.0 },
    { centerX: 0, centerZ: 0, radius: 3.1, top: -0.85 },
    { centerX: -5.8, centerZ: 0, radius: 1.9, top: 2.7 },
    { centerX: 5.8, centerZ: 0, radius: 1.9, top: 2.7 },
    { centerX: 0, centerZ: 0, radius: 1.6, top: 4.4 },
  ],
  // Taqueria rooftops: WIDE stage, street far below, awnings,
  // plus the moving sombrero platform added as dynamicPlatform.
  mexican: [
    { centerX: -8.2, centerZ: 0, radius: 5.4, top: 0.4 },
    { centerX: 8.2, centerZ: 0, radius: 5.4, top: 0.4 },
    { centerX: 0, centerZ: 0, radius: 3.2, top: -1.3 },
    { centerX: -8.2, centerZ: 0, radius: 2.1, top: 3.5 },
    { centerX: 8.2, centerZ: 0, radius: 2.1, top: 3.5 },
  ],
  // Cider house: barrel tops at staggered heights, barrel stack centre.
  sidra: [
    { centerX: -6.6, centerZ: 0, radius: 4.9, top: 0.0 },
    { centerX: 6.6, centerZ: 0, radius: 4.9, top: 0.0 },
    { centerX: 0, centerZ: 0, radius: 2.7, top: 1.5 },
    { centerX: -6.6, centerZ: 0, radius: 1.8, top: 3.1 },
    { centerX: 6.6, centerZ: 0, radius: 1.8, top: 3.1 },
    { centerX: -11.6, centerZ: 0, radius: 1.5, top: 1.9 },
    { centerX: 11.6, centerZ: 0, radius: 1.5, top: 1.9 },
  ],
  // Mansion hall: marble floors, balconies and the chandelier ring.
  papita: [
    { centerX: -7.8, centerZ: 0, radius: 5.7, top: 0.0 },
    { centerX: 7.8, centerZ: 0, radius: 5.7, top: 0.0 },
    { centerX: 0, centerZ: 0, radius: 3.4, top: -0.4 },
    { centerX: -7.8, centerZ: 0, radius: 2.2, top: 3.7 },
    { centerX: 7.8, centerZ: 0, radius: 2.2, top: 3.7 },
    { centerX: 0, centerZ: 0, radius: 1.7, top: 5.9 },
  ],
  colinas: [
    { centerX: -7.5, centerZ: 0, radius: 6.2, top: 0.0 },
    { centerX: 7.5, centerZ: 0, radius: 6.2, top: 0.0 },
    { centerX: 0, centerZ: 0, radius: 3.6, top: -0.25 },
    { centerX: -8.6, centerZ: 0, radius: 1.55, top: 2.55 },
    { centerX: 0.0, centerZ: 0, radius: 1.45, top: 2.15 },
    { centerX: 8.6, centerZ: 0, radius: 1.55, top: 2.85 },
    { centerX: 12.2, centerZ: 0, radius: 1.65, top: 2.4 },
    { centerX: -11.4, centerZ: 0, radius: 2.15, top: 5.75 },
  ],
  // The hill: ONE big grassy mound, shoulders at different heights
  // and climbable tree canopies / bushes (plants you can stand on).
  colina: [
    { centerX: 0, centerZ: 0, radius: 8.6, top: 0.0 },
    { centerX: -9.2, centerZ: 0, radius: 2.7, top: 1.7 },
    { centerX: 9.2, centerZ: 0, radius: 2.7, top: 2.4 },
    { centerX: -4.2, centerZ: 0, radius: 2.0, top: 4.7 },
    { centerX: 4.6, centerZ: 0, radius: 1.8, top: 5.5 },
    { centerX: 0, centerZ: 0, radius: 1.6, top: 7.4 },
  ],
  // Beach: sand banks, sea in the middle, palm crowns, sunshade,
  // lifeguard tower and boat mast as climbable plants/props.
  playa: [
    { centerX: -8.4, centerZ: 0, radius: 5.9, top: 0.0 },
    { centerX: 8.4, centerZ: 0, radius: 5.9, top: 0.0 },
    { centerX: 0, centerZ: 0, radius: 3.1, top: -1.5 },
    { centerX: -8.4, centerZ: 0, radius: 1.9, top: 4.5 },
    { centerX: 8.4, centerZ: 0, radius: 1.9, top: 4.5 },
    { centerX: -3.6, centerZ: 0, radius: 1.8, top: 2.9 },
    { centerX: 3.9, centerZ: 0, radius: 1.5, top: 3.7 },
    { centerX: 12.4, centerZ: 0, radius: 1.6, top: 3.3 },
  ],
  // Ruined building: broken floors at UNEVEN heights, rubble below,
  // cracked slabs and ivy-covered ledges up to the top beam.
  ruinas: [
    { centerX: -8.0, centerZ: 0, radius: 4.7, top: 0.6 },
    { centerX: 8.0, centerZ: 0, radius: 4.7, top: 1.5 },
    { centerX: 0, centerZ: 0, radius: 3.1, top: -0.9 },
    { centerX: -4.6, centerZ: 0, radius: 1.9, top: 3.5 },
    { centerX: 4.6, centerZ: 0, radius: 1.9, top: 4.5 },
    { centerX: 0, centerZ: 0, radius: 2.1, top: 6.6 },
    { centerX: -12.3, centerZ: 0, radius: 1.6, top: 2.7 },
    { centerX: 12.3, centerZ: 0, radius: 1.6, top: 3.6 },
  ],
};

export function buildStage(stageId: StageId, basePlatforms: Platform[]): StageObjects {
  const root = new THREE.Group();
  const clouds: THREE.Group[] = [];
  const riverStrips: THREE.Mesh[] = [];
  const swayObjects: AnimatedRef[] = [];
  const crowdBouncers: AnimatedRef[] = [];
  const steamPuffs: AnimatedRef[] = [];
  const bubbles: AnimatedRef[] = [];
  const candleFlames: AnimatedRef[] = [];
  const floatingMotes: AnimatedRef[] = [];
  const banners: AnimatedRef[] = [];
  const sunbeams: THREE.Mesh[] = [];
  const questionBlocks: QuestionBlockRef[] = [];
  let ghostNode: THREE.Group | null = null;
  let sombreroNode: THREE.Group | null = null;
  let dynamicPlatform: Platform | null = null;
  let plantNode: THREE.Group | null = null;
  let plantJawUpper: THREE.Mesh | null = null;
  let plantJawLower: THREE.Mesh | null = null;
  let plantBaseY = 0;

  const skyGradients: Record<StageId, [number, number, number]> = {
    banana: [0x2f8be6, 0x73c4f7, 0xdff5ff],
    papita: [0x120a2c, 0x2f1d59, 0x5c367d],
    faba: [0xc48b58, 0xeccca0, 0xfaefd9],
    mexican: [0x4c4da3, 0xe87b4a, 0xffd07a],
    sidra: [0x3b7d70, 0x8bc2a4, 0xdff0d8],
    colinas: [0x2284f5, 0x61c2ff, 0xdff5ff],
    colina: [0x2b9be8, 0x7fd0ff, 0xe8fbff],
    playa: [0x1f9be0, 0x6fd3f2, 0xfff3cf],
    ruinas: [0x5a5f8c, 0xc98a5e, 0xf2c48d],
  };
  const skyColors: Record<StageId, number> = {
    banana: 0x73bff2,
    papita: 0x2b1e4d,
    faba: 0xf2dfc2,
    mexican: 0xeb8d54,
    sidra: 0x8ec2a8,
    colinas: 0x5ec0ff,
    colina: 0x63c8ff,
    playa: 0x63d2f2,
    ruinas: 0xb98a6b,
  };
  const fogColors: Record<StageId, number> = {
    banana: 0xaadfff,
    papita: 0x352261,
    faba: 0xf5e2c4,
    mexican: 0xf5b178,
    sidra: 0xbadec9,
    colinas: 0xaee3ff,
    colina: 0xbdeaff,
    playa: 0xc4f0f7,
    ruinas: 0xd9b28c,
  };

  const [topSky, midSky, botSky] = skyGradients[stageId];
  root.add(createSkyDome(topSky, midSky, botSky));

  const matCache = new Map<number, THREE.MeshStandardMaterial>();
  const mat = (color: number, roughness = 0.8): THREE.MeshStandardMaterial => {
    const key = color + Math.round(roughness * 100) * 0x1000000;
    let m = matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness });
      matCache.set(key, m);
    }
    return m;
  };

  const addBox = (
    parent: THREE.Object3D,
    size: [number, number, number],
    pos: [number, number, number],
    color: number,
    rot: [number, number, number] = [0, 0, 0],
    customMat?: THREE.Material,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), customMat ?? mat(color));
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const addSphere = (
    parent: THREE.Object3D,
    r: number,
    pos: [number, number, number],
    color: number,
    scl: [number, number, number] = [1, 1, 1],
    customMat?: THREE.Material,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), customMat ?? mat(color));
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.scale.set(scl[0], scl[1], scl[2]);
    parent.add(mesh);
    return mesh;
  };

  const addCyl = (
    parent: THREE.Object3D,
    rTop: number,
    rBottom: number,
    h: number,
    pos: [number, number, number],
    color: number,
    rot: [number, number, number] = [0, 0, 0],
    segs = 14,
    customMat?: THREE.Material,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segs), customMat ?? mat(color));
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const addMotes = (color: number, count: number, spreadX: number, minY: number, maxY: number, minZ: number, maxZ: number, seed: number) => {
    const rng = makeSeeded(seed);
    const moteMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72, depthWrite: false });
    const moteGeo = new THREE.SphereGeometry(0.11, 6, 4);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(moteGeo, moteMat);
      const bx = (rng() - 0.5) * spreadX;
      const by = minY + rng() * (maxY - minY);
      const bz = minZ + rng() * (maxZ - minZ);
      m.position.set(bx, by, bz);
      m.scale.setScalar(0.65 + rng() * 0.9);
      root.add(m);
      floatingMotes.push({
        obj: m,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        baseRotZ: 0,
        phase: rng() * Math.PI * 2,
        speed: 0.7 + rng() * 1.1,
        amp: 0.35 + rng() * 0.55,
      });
    }
  };

  const addSunbeam = (pos: [number, number, number], rotZ: number, color: number, opacity: number, w = 2.8, h = 22) => {
    const beamMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(w, h, 8, 1, true), beamMat);
    beam.position.set(pos[0], pos[1], pos[2]);
    beam.rotation.z = rotZ;
    root.add(beam);
    sunbeams.push(beam);
  };

  const buildBarrel = (parent: THREE.Object3D, base: [number, number, number]) => {
    addCyl(parent, 0.42, 0.42, 1.0, base, 0x946133, [0, 0, 0], 14);
    for (const dy of [-0.32, 0.32]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 6, 18), mat(0x4d4d57));
      band.position.set(base[0], base[1] + dy, base[2]);
      band.rotation.x = Math.PI / 2;
      parent.add(band);
    }
  };

  const buildOrangeTree = (parent: THREE.Object3D, base: [number, number, number], fruitColor = 0xff8c1a) => {
    const tree = new THREE.Group();
    tree.position.set(base[0], base[1], base[2]);
    parent.add(tree);
    addCyl(tree, 0.14, 0.22, 1.5, [0, 0.75, 0], 0x734d2b, [0, 0, 0], 10);
    const canopy = new THREE.Group();
    canopy.position.set(0, 2.05, 0);
    tree.add(canopy);
    addSphere(canopy, 1.05, [0, 0, 0], 0x389942, [1, 0.92, 1]);
    const rand = makeSeeded(Math.floor(Math.abs(base[0] * 100) + 17));
    for (let i = 0; i < 5; i++) {
      const a = rand() * Math.PI * 2;
      const y = -0.5 + rand() * 1.05;
      addSphere(canopy, 0.14, [Math.cos(a) * 0.95, y, Math.sin(a) * 0.7 + 0.35], fruitColor);
    }
    swayObjects.push({
      obj: canopy,
      baseX: 0,
      baseY: 2.05,
      baseZ: 0,
      baseRotZ: 0,
      phase: rand() * Math.PI * 2,
      speed: 1.4,
      amp: 0.045,
    });
  };

  const buildPalm = (parent: THREE.Object3D, base: [number, number, number], lean: number) => {
    const palm = new THREE.Group();
    palm.position.set(base[0], base[1], base[2]);
    parent.add(palm);
    let x = 0;
    let y = 0;
    for (let i = 0; i < 5; i++) {
      x += lean * 0.22;
      y += 0.95;
      addCyl(palm, 0.17 - i * 0.015, 0.2 - i * 0.015, 1.05, [x, y, 0], 0x85613d, [0, 0, lean * -0.22], 9);
    }
    const crown = new THREE.Group();
    crown.position.set(x + lean * 0.25, y + 0.55, 0);
    palm.add(crown);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leaf = addSphere(
        crown,
        1.15,
        [Math.cos(a) * 1.15, 0.28 - Math.abs(Math.sin(a)) * 0.2, Math.sin(a) * 1.15],
        0x299e3d,
        [1.5, 0.22, 0.55],
      );
      leaf.rotation.y = -a;
      leaf.rotation.z = Math.cos(a) * -0.45;
    }
    for (let i = 0; i < 3; i++) {
      addSphere(crown, 0.22, [Math.cos(i * 2.1) * 0.35, -0.28, Math.sin(i * 2.1) * 0.35], 0x6b4d29);
    }
    swayObjects.push({
      obj: crown,
      baseX: crown.position.x,
      baseY: crown.position.y,
      baseZ: 0,
      baseRotZ: 0,
      phase: base[0] * 0.4,
      speed: 1.5,
      amp: 0.065,
    });
  };

  if (stageId === 'banana') {
    const grassTex = createNoiseTexture(0x29942e, 0x14611a, 0x61d13d, 0.09, 11, 4);
    const dirtTex = createNoiseTexture(0x805733, 0x4d301a, 0xb88552, 0.07, 23, 4);
    const woodTex = createNoiseTexture(0x9e6b3d, 0x66401f, 0xd1995c, 0.05, 51, 2);
    const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.85 });
    const dirtMat = new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.9 });
    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85 });
    const grass = 0x29942e;
    const rock = 0x736b7a;

    addSunbeam([10, 9.5, -10], 0.46, 0xfff3c4, 0.09, 3.6, 26);
    addSunbeam([2, 10.5, -13], 0.42, 0xfff3c4, 0.065, 2.8, 28);
    addMotes(0xffe87a, 24, 34, 0.8, 9.5, -8, 3, 211);

    for (const side of [-1, 1]) {
      const bankX = side * 7.2;
      const bank = addCyl(root, 6.2, 4.6, 3.4, [bankX, -1.75, 0], 0x805733, [0, 0, 0], 20, dirtMat);
      bank.scale.set(1, 1, 0.82);
      const top = addCyl(root, 6.25, 6.05, 0.42, [bankX, -0.18, 0], grass, [0, 0, 0], 20, grassMat);
      top.scale.set(1, 1, 0.82);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(6.1, 0.16, 6, 32), mat(0xf7f2cc));
      rim.position.set(bankX, 0.03, 0);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1, 0.82, 1);
      root.add(rim);

      const blocks: Array<[number, number, number]> = [
        [bankX - side * 4.4, 0.45, -3.6],
        [bankX + side * 3.9, 0.45, -4.1],
        [bankX + side * 4.6, 0.45, 3.2],
      ];
      for (const bp of blocks) {
        addBox(root, [1.15, 0.95, 1.15], bp, 0x2e9e38, [0, 0, 0], grassMat);
        addBox(root, [1.25, 0.16, 1.25], [bp[0], bp[1] + 0.55, bp[2]], 0x59d94d);
      }
      buildBarrel(root, [bankX - side * 3.4, 0.5, 3.9]);
      buildBarrel(root, [bankX + side * 2.6, 0.5, -4.5]);
      buildPalm(root, [bankX + side * 4.9, 0, -2.6], side);
      buildPalm(root, [bankX - side * 5.0, 0, 2.2], -side);
      buildOrangeTree(root, [bankX + side * 1.8, 0, -4.6]);
    }

    // River with animated foam + waterfall mist
    const riverMat = new THREE.MeshStandardMaterial({
      color: 0x146be0,
      transparent: true,
      opacity: 0.94,
      emissive: 0x1a66e6,
      emissiveIntensity: 0.4,
      roughness: 0.25,
    });
    addBox(root, [4.6, 0.18, 30], [0, -1.55, 0], 0x1f80f2, [0, 0, 0], riverMat);
    const rand = makeSeeded(99);
    for (let i = 0; i < 10; i++) {
      const strip = addBox(
        root,
        [0.7 + rand() * 0.9, 0.06, 0.34],
        [(rand() - 0.5) * 3.4, -1.42, -13 + i * 2.6],
        0xd9f5ff,
      );
      riverStrips.push(strip);
    }
    const mistMat = new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.42, depthWrite: false });
    for (let i = 0; i < 5; i++) {
      const puff = addSphere(root, 0.75 + rand() * 0.4, [(rand() - 0.5) * 3.0, -1.0 + rand() * 0.6, -8.5 - rand() * 2], 0xeaf8ff, [1.3, 0.7, 0.9], mistMat);
      steamPuffs.push({
        obj: puff,
        baseX: puff.position.x,
        baseY: -1.1,
        baseZ: puff.position.z,
        baseRotZ: 0,
        phase: rand() * Math.PI * 2,
        speed: 0.8 + rand() * 0.5,
        amp: 0.9,
      });
    }

    // Center wooden platform
    for (let i = 0; i < 7; i++) {
      addBox(root, [0.92, 0.22, 5.6], [-2.85 + i * 0.95, -1.02, 0], 0x9e6b3d, [0, 0, 0], woodMat);
    }
    for (const px of [-2.9, 2.9]) {
      for (const pz of [-2.4, 2.4]) {
        addCyl(root, 0.16, 0.2, 1.7, [px, -0.95, pz], 0x9e6b3d, [0, 0, 0], 10, woodMat);
      }
    }
    buildBarrel(root, [-2.7, -0.4, -2.2]);
    buildBarrel(root, [2.7, -0.4, 2.2]);

    // Elevated platforms
    for (const p of basePlatforms.slice(3)) {
      for (let i = 0; i < 5; i++) {
        addBox(root, [0.92, 0.2, 3.4], [p.centerX - 1.9 + i * 0.95, p.top - 0.12, p.centerZ], 0x9e6b3d, [0, 0, 0], woodMat);
      }
      for (const px2 of [-2.0, 2.0]) {
        addCyl(root, 0.14, 0.18, 3.0, [p.centerX + px2, p.top - 1.65, p.centerZ - 1.3], 0x9e6b3d, [0, 0, 0], 10, woodMat);
      }
    }

    // Grass & flowers
    const rng = makeSeeded(12345);
    for (let i = 0; i < 44; i++) {
      const side2 = i % 2 === 0 ? -1 : 1;
      const a = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * 5.5;
      const col = new THREE.Color(0x339e33).lerp(new THREE.Color(0x8ce64d), rng()).getHex();
      addCyl(root, 0.008, 0.05, 0.22 + rng() * 0.22, [side2 * 7.2 + Math.cos(a) * rr, 0.15, Math.sin(a) * rr * 0.8], col, [(rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.6], 5);
    }
    const flowerCols = [0xff738c, 0xffd94d, 0xf2f2ff, 0xbf80ff];
    for (let i = 0; i < 16; i++) {
      const side3 = i % 2 === 0 ? -1 : 1;
      const a = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * 5.2;
      addSphere(root, 0.1, [side3 * 7.2 + Math.cos(a) * rr, 0.1, Math.sin(a) * rr * 0.8], flowerCols[i % 4]);
    }

    // Ring mountains & hills
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      if (Math.sin(a) > 0.55) continue;
      addCyl(root, 0.1, 5 + rng() * 3, 7 + rng() * 4, [Math.cos(a) * 34, 0, Math.sin(a) * 34], 0x1f6b42, [0, 0, 0], 7);
    }
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      const px = Math.cos(a) * 27;
      const pz = Math.sin(a) * 27;
      addCyl(root, 0.15, 6.5, 7.5, [px, -0.5, pz], 0x298557, [0, 0, 0], 9);
      addSphere(root, 1.6, [px, 2.9, pz], 0x298c3d, [1.3, 0.7, 1]);
    }

    // Clouds & glowing sun
    for (let i = 0; i < 6; i++) {
      const cloud = new THREE.Group();
      cloud.position.set((rng() - 0.5) * 52, 8.5 + rng() * 6, -22 + rng() * 10);
      root.add(cloud);
      clouds.push(cloud);
      for (let j = 0; j < 3; j++) {
        addSphere(cloud, 0.9 + rng() * 0.8, [j * 1.25 - 1.8, (rng() - 0.5) * 0.55, 0], 0xffffff, [1.25, 0.62, 0.8]);
      }
    }
    addSphere(root, 2.3, [19, 12.8, -26], 0xffe478, [1, 1, 1], new THREE.MeshBasicMaterial({ color: 0xffe478 }));
    addSphere(root, 3.6, [19, 12.8, -26.5], 0xffd959, [1, 1, 1], new THREE.MeshBasicMaterial({ color: 0xffd959, transparent: true, opacity: 0.25, depthWrite: false }));

    // Floating mini islands
    for (const pos of [
      [-17, 5.5, -12],
      [16.5, 7.5, -14],
      [-12, 10, -17],
    ] as Array<[number, number, number]>) {
      addCyl(root, 2.0, 1.7, 0.4, pos, grass, [0, 0, 0], 18);
      addCyl(root, 1.3, 0.1, 1.8, [pos[0], pos[1] - 1.05, pos[2]], rock, [0, 0, 0], 8);
      buildOrangeTree(root, [pos[0] + 0.4, pos[1] + 0.2, pos[2] - 0.3]);
    }

    // Fluttering flags & bouncing crowd stands
    const flagColors = [0xe63333, 0xffcc33, 0x338cf2, 0x4dcc59, 0xbf66f2];
    for (const side of [-1, 1]) {
      const poleX = side * 11.6;
      addBox(root, [0.16, 5.6, 0.16], [poleX, 2.2, -7.5], 0x734d2b);
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const fx = poleX + (side * 2.0 - poleX) * t;
        const fy = 4.9 - Math.sin(t * Math.PI) * 0.85;
        const flag = addBox(root, [0.62, 0.78, 0.05], [fx, fy, -7.5], flagColors[i % flagColors.length], [0, 0, side * 0.18]);
        banners.push({
          obj: flag,
          baseX: fx,
          baseY: fy,
          baseZ: -7.5,
          baseRotZ: side * 0.18,
          phase: i * 0.65 + (side > 0 ? 1.2 : 0),
          speed: 3.1,
          amp: 0.14,
        });
      }
    }
    const crowdRng = makeSeeded(777);
    for (const stand of [
      [-15.5, 1.2, -9.0],
      [15.5, 1.2, -9.0],
      [0, 2.0, -17.5],
    ] as Array<[number, number, number]>) {
      addBox(root, [7.5, 0.5, 2.6], stand, 0x596bb8);
      addBox(root, [7.5, 0.5, 2.2], [stand[0], stand[1] + 0.85, stand[2] - 0.5], 0x475ca8);
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 8; i++) {
          const cx = stand[0] - 3.2 + i * 0.88;
          const cy = stand[1] + 0.62 + row * 0.85;
          const cz = stand[2] + 0.45 - row * 0.5;
          const spec = new THREE.Group();
          spec.position.set(cx, cy, cz);
          root.add(spec);
          addSphere(spec, 0.27, [0, 0, 0], flagColors[Math.floor(crowdRng() * flagColors.length)], [1, 1.15, 0.9]);
          addSphere(spec, 0.17, [0, 0.42, 0], 0xf5cc9e);
          crowdBouncers.push({
            obj: spec,
            baseX: cx,
            baseY: cy,
            baseZ: cz,
            baseRotZ: 0,
            phase: crowdRng() * Math.PI * 2,
            speed: 4.0 + crowdRng() * 2.5,
            amp: 0.12 + crowdRng() * 0.1,
          });
        }
      }
    }

    // Side cannon barrels
    for (const side of [-1, 1]) {
      const node = new THREE.Group();
      node.position.set(side * 15.6, -3.4, 0);
      node.rotation.z = side * 0.7;
      root.add(node);
      addCyl(node, 0.95, 0.95, 1.9, [0, 0, 0], 0x9e6b3d, [0, 0, 0], 14);
      addCyl(node, 0.78, 0.78, 0.25, [0, 0.95, 0], 0x33241a, [0, 0, 0], 14);
      for (const dy of [-0.55, 0.55]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.06, 6, 18), mat(0xd93329));
        band.position.set(0, dy, 0);
        band.rotation.x = Math.PI / 2;
        node.add(band);
      }
      const lbl = createLabelSprite('CAÑÓN', '#ffe666', 'rgba(20,12,0,0.9)', 2.4, 0.6, 70);
      lbl.position.set(side * 15.6, -1.7, 0);
      root.add(lbl);
    }
  } else if (stageId !== 'colinas') {
    // Themed stages: geometry is drawn FROM the collision layout, and each
    // stage has its own size, heights and climbable props (plants included),
    // instead of the same banks recoloured.
    const indoor = stageId === 'papita' || stageId === 'faba' || stageId === 'mexican' || stageId === 'sidra';
    const wallCols: Partial<Record<StageId, number>> = {
      papita: 0x3d2961,
      faba: 0xebd9b8,
      mexican: 0xeb925b,
      sidra: 0x8a877d,
    };
    if (indoor) {
      addBox(root, [40, 18, 0.6], [0, 4.5, -9.5], wallCols[stageId] ?? 0x888888);
      addBox(root, [46, 0.4, 26], [0, -3.8, -2], 0x6b5638);
    }

    const disc = (p: Platform, topCol: number, sideCol: number, bodyH: number, rimCol?: number) => {
      const body = addCyl(root, p.radius, p.radius * 0.78, bodyH, [p.centerX, p.top - bodyH / 2 - 0.1, p.centerZ], sideCol, [0, 0, 0], 20);
      body.scale.set(1, 1, 0.82);
      const cap = addCyl(root, p.radius + 0.06, p.radius, 0.34, [p.centerX, p.top - 0.17, p.centerZ], topCol, [0, 0, 0], 20);
      cap.scale.set(1, 1, 0.82);
      if (rimCol !== undefined) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(p.radius - 0.05, 0.13, 6, 30), mat(rimCol));
        rim.position.set(p.centerX, p.top + 0.02, p.centerZ);
        rim.rotation.x = Math.PI / 2;
        rim.scale.set(1, 0.82, 1);
        root.add(rim);
      }
    };
    const slab = (p: Platform, col: number, edgeCol: number, thick = 0.42, tilt = 0) => {
      addBox(root, [p.radius * 1.85, thick, 4.4], [p.centerX, p.top - thick / 2, p.centerZ], col, [0, 0, tilt]);
      addBox(root, [p.radius * 1.9, 0.14, 4.5], [p.centerX, p.top - 0.07, p.centerZ], edgeCol, [0, 0, tilt]);
    };
    const leafTop = (p: Platform, col = 0x2fae4e) => {
      // A climbable plant canopy: flattened leafy blob whose top is the platform.
      const blob = addSphere(root, p.radius, [p.centerX, p.top - p.radius * 0.42, p.centerZ], col, [1, 0.42, 0.82]);
      blob.receiveShadow = true;
      addSphere(root, p.radius * 0.62, [p.centerX - p.radius * 0.45, p.top - p.radius * 0.3, p.centerZ + 0.5], 0x3ec95e, [1, 0.45, 0.8]);
      addSphere(root, p.radius * 0.55, [p.centerX + p.radius * 0.5, p.top - p.radius * 0.28, p.centerZ - 0.4], 0x27a047, [1, 0.45, 0.8]);
    };
    const trunkTo = (x: number, fromY: number, toY: number, lean = 0) => {
      const h = Math.max(0.6, toY - fromY);
      addCyl(root, 0.2, 0.34, h, [x + lean * h * 0.22, fromY + h / 2, -0.4], 0x734d2b, [0, 0, lean * -0.2], 10);
    };

    basePlatforms.forEach((p, idx) => {
      const main = idx < 3;
      switch (stageId) {
        case 'faba':
          if (idx === 2) break; // the pot itself is drawn below
          if (main) disc(p, 0xd99e66, 0x9e6642, 3.2, 0xf7e3bc);
          else if (idx === 5) {
            // Pot lid floating up high
            addCyl(root, p.radius, p.radius * 0.92, 0.3, [p.centerX, p.top - 0.15, p.centerZ], 0x4d4d5c, [0, 0, 0], 20);
            addSphere(root, 0.34, [p.centerX, p.top + 0.22, p.centerZ], 0xd13d24);
          } else {
            // Big serving spoon you can stand on
            const spoon = addSphere(root, p.radius, [p.centerX, p.top - 0.32, p.centerZ], 0xc9d4e0, [1, 0.22, 0.72]);
            spoon.receiveShadow = true;
            addBox(root, [2.6, 0.16, 0.5], [p.centerX + Math.sign(p.centerX) * (p.radius + 1.0), p.top - 0.42, p.centerZ], 0xaebccb, [0, 0, Math.sign(p.centerX) * 0.16]);
          }
          break;
        case 'mexican':
          if (main && idx < 2) {
            // Rooftop: building body + terracotta roof slab
            addBox(root, [p.radius * 1.8, 4.6, 7.5], [p.centerX, p.top - 2.7, p.centerZ - 0.6], idx === 0 ? 0xf2b879 : 0xe89a5e);
            slab(p, 0xc65f33, 0xe07b45, 0.5);
            for (let w = -1; w <= 1; w++) {
              addBox(root, [1.1, 1.5, 0.16], [p.centerX + w * 3.0, p.top - 2.2, p.centerZ + 3.2], 0x5c3a21);
            }
          } else if (idx === 2) {
            slab(p, 0x9e6b3d, 0xb88552, 0.4); // street between rooftops
          } else {
            // Striped awning platform
            for (let i = 0; i < 5; i++) {
              addBox(root, [p.radius * 0.42, 0.18, 4.2], [p.centerX - p.radius * 0.84 + i * p.radius * 0.42, p.top - 0.09, p.centerZ], i % 2 ? 0xf7f2e6 : 0xe0332e, [0, 0, Math.sign(p.centerX) * 0.05]);
            }
            addCyl(root, 0.09, 0.09, 3.0, [p.centerX - p.radius * 0.8, p.top - 1.6, 1.8], 0x734d2b, [0, 0, 0], 8);
            addCyl(root, 0.09, 0.09, 3.0, [p.centerX + p.radius * 0.8, p.top - 1.6, 1.8], 0x734d2b, [0, 0, 0], 8);
          }
          break;
        case 'sidra':
          if (main && idx < 2) disc(p, 0xa87c4f, 0x6b4d30, 3.4, 0xd9b98a);
          else {
            // Barrel top (centre stack and side barrels)
            addCyl(root, p.radius, p.radius * 0.94, Math.max(1.2, p.top + 1.6), [p.centerX, p.top - Math.max(1.2, p.top + 1.6) / 2, p.centerZ], 0x8c6138, [0, 0, 0], 18);
            addCyl(root, p.radius + 0.05, p.radius, 0.3, [p.centerX, p.top - 0.15, p.centerZ], 0xc79a63, [0, 0, 0], 18);
            const band = new THREE.Mesh(new THREE.TorusGeometry(p.radius * 0.99, 0.07, 6, 24), mat(0x4d4d57));
            band.position.set(p.centerX, p.top - 0.55, p.centerZ);
            band.rotation.x = Math.PI / 2;
            root.add(band);
          }
          break;
        case 'papita':
          if (main && idx < 2) disc(p, 0x6b4d8c, 0x4d336b, 3.4, 0xd9a640);
          else if (idx === 2) slab(p, 0xb81f2e, 0xd92e3f, 0.36); // red carpet
          else if (idx === 5) {
            // Chandelier ring you can stand on
            const ring = new THREE.Mesh(new THREE.TorusGeometry(p.radius - 0.25, 0.3, 8, 26), mat(0xd9a640));
            ring.position.set(p.centerX, p.top - 0.3, p.centerZ);
            ring.rotation.x = Math.PI / 2;
            root.add(ring);
            addCyl(root, p.radius - 0.2, p.radius - 0.2, 0.12, [p.centerX, p.top - 0.06, p.centerZ], 0x8c6a2a, [0, 0, 0], 22);
            addCyl(root, 0.06, 0.06, 3.4, [p.centerX, p.top + 1.7, p.centerZ], 0x33333d, [0, 0, 0], 8);
          } else {
            // Balcony with railing
            slab(p, 0x805733, 0xa87c4f, 0.4);
            for (let i = 0; i < 6; i++) {
              addCyl(root, 0.06, 0.06, 0.85, [p.centerX - p.radius + 0.3 + i * ((p.radius * 2 - 0.6) / 5), p.top + 0.42, 2.05], 0xd9a640, [0, 0, 0], 6);
            }
            addBox(root, [p.radius * 2, 0.12, 0.12], [p.centerX, p.top + 0.88, 2.05], 0xd9a640);
          }
          break;
        case 'colina':
          if (idx === 0) {
            // One big grassy hill
            const hill = addSphere(root, p.radius, [p.centerX, p.top - p.radius * 0.52, p.centerZ], 0x3fae4e, [1, 0.52, 0.8]);
            hill.receiveShadow = true;
            addSphere(root, p.radius * 0.7, [p.centerX, p.top - p.radius * 0.34, p.centerZ + 1.2], 0x4cc25e, [1, 0.4, 0.75]);
            addCyl(root, p.radius * 0.82, p.radius * 0.45, 3.4, [p.centerX, p.top - 3.6, p.centerZ], 0x8a613c, [0, 0, 0], 18);
          } else if (idx < 3) {
            disc(p, 0x46b856, 0x8a613c, 2.6, 0xbff0a8); // grassy shoulders
          } else {
            leafTop(p); // tree canopies / bush tops: plants to climb
            trunkTo(p.centerX, 0, p.top - 0.4, Math.sign(p.centerX) * 0.4);
          }
          break;
        case 'playa':
          if (main && idx < 2) disc(p, 0xf7dd9a, 0xe0b96e, 3.0, 0xfff3cf);
          else if (idx === 2) {
            const sea = addCyl(root, p.radius + 0.4, p.radius + 0.4, 0.3, [p.centerX, p.top - 0.15, p.centerZ], 0x1f9be0, [0, 0, 0], 22);
            sea.scale.set(1, 1, 0.9);
          } else if (idx === 5) {
            // Sunshade canopy
            addCyl(root, 0.08, 0.08, 3.2, [p.centerX, p.top - 1.7, p.centerZ], 0xf2f2f2, [0, 0, 0.12], 8);
            addCyl(root, 0.15, p.radius + 0.25, 0.75, [p.centerX, p.top - 0.32, p.centerZ], 0xff5c5c, [0, 0, 0], 16);
            addCyl(root, 0.15, p.radius * 0.55, 0.5, [p.centerX, p.top - 0.18, p.centerZ], 0xffffff, [0, 0, 0], 16);
          } else if (idx === 6) {
            // Boat mast platform (little crow's nest)
            addCyl(root, 0.12, 0.16, 5.4, [p.centerX, p.top - 2.9, p.centerZ], 0x8c6138, [0, 0, 0], 10);
            addCyl(root, p.radius, p.radius * 0.8, 0.55, [p.centerX, p.top - 0.28, p.centerZ], 0xb88552, [0, 0, 0], 16);
            addBox(root, [1.7, 1.05, 0.08], [p.centerX + 0.85, p.top - 1.25, p.centerZ], 0xffffff, [0, 0, -0.08]);
          } else if (idx === 7) {
            // Lifeguard tower
            for (const dx of [-1.0, 1.0]) {
              addBox(root, [0.22, 3.6, 0.22], [p.centerX + dx, p.top - 1.9, 1.2], 0xf2f2f2, [0, 0, dx * 0.14]);
              addBox(root, [0.22, 3.6, 0.22], [p.centerX + dx, p.top - 1.9, -1.2], 0xf2f2f2, [0, 0, dx * 0.14]);
            }
            slab(p, 0xff8c42, 0xffb066, 0.4);
            addBox(root, [2.2, 1.3, 0.14], [p.centerX, p.top + 0.75, -1.9], 0xe0332e);
          } else {
            // Palm crown you can stand on
            trunkTo(p.centerX, 0, p.top - 0.3, Math.sign(p.centerX) * 0.55);
            leafTop(p, 0x27b35c);
            for (let i = 0; i < 3; i++) {
              addSphere(root, 0.24, [p.centerX + (i - 1) * 0.55, p.top - 0.75, 0.7], 0x6b4d29);
            }
          }
          break;
        case 'ruinas':
          if (main && idx < 2) {
            // Broken floor slabs at uneven heights, cracked edges
            slab(p, 0x9a8b78, 0xb8a88f, 0.7, idx === 0 ? 0.02 : -0.03);
            addBox(root, [p.radius * 1.55, 3.6, 6.4], [p.centerX, p.top - 2.5, p.centerZ - 0.5], 0x7d6f5c);
            for (let i = 0; i < 4; i++) {
              addBox(root, [0.9, 0.5 + (i % 2) * 0.5, 0.9], [p.centerX - p.radius + 0.6 + i * 2.2, p.top + 0.25, -2.6], 0x8c7a63, [0, i * 0.4, 0.08]);
            }
          } else if (idx === 2) {
            disc(p, 0xa89880, 0x7d6f5c, 1.8, 0xcbbfa8); // rubble mound
          } else if (idx === 5) {
            slab(p, 0x8c7a63, 0xb8a88f, 0.55, 0.04); // top beam
            addCyl(root, 0.32, 0.4, 6.4, [p.centerX - 1.7, p.top - 3.4, -1.4], 0xa89880, [0, 0, 0.05], 12);
            addCyl(root, 0.32, 0.4, 5.2, [p.centerX + 1.8, p.top - 4.0, -1.4], 0xa89880, [0, 0, -0.09], 12);
            leafTop({ ...p, top: p.top + 0.55, radius: 1.15 }, 0x3f9e4d); // ivy on the beam
          } else {
            slab(p, 0x94836c, 0xb3a189, 0.5, Math.sign(p.centerX) * 0.07); // cracked slab
            leafTop({ ...p, top: p.top + 0.42, radius: p.radius * 0.62 }, 0x35964a); // ivy plant on it
          }
          break;
        default:
          disc(p, 0xcccccc, 0x888888, 3);
      }
    });

    // Extra ambience for the outdoor stages
    if (stageId === 'colina') {
      addMotes(0xffe87a, 20, 32, 1, 9, -8, 3, 733);
      buildOrangeTree(root, [-12.6, 1.2, -3.4]);
      buildOrangeTree(root, [12.8, 1.6, -3.8]);
      const rng = makeSeeded(5150);
      const cols = [0xff738c, 0xffd94d, 0xffffff, 0xbf80ff];
      for (let i = 0; i < 26; i++) {
        const fx = (rng() - 0.5) * 15;
        addSphere(root, 0.13, [fx, 0.12, 2.4 + rng() * 1.6], cols[i % 4]);
        addCyl(root, 0.02, 0.06, 0.3, [fx + 0.16, 0.15, 2.6 + rng()], 0x2f9e44, [0, 0, (rng() - 0.5) * 0.5], 5);
      }
      for (let i = 0; i < 7; i++) {
        addBox(root, [0.16, 0.95, 0.16], [-7.5 + i * 2.5, 0.45, -3.9], 0xa87c4f);
      }
      addBox(root, [15.6, 0.14, 0.14], [0, 0.82, -3.9], 0xb88552);
    } else if (stageId === 'playa') {
      addMotes(0xfff0b8, 18, 34, 1, 9, -8, 3, 811);
      const seaMat = new THREE.MeshStandardMaterial({ color: 0x1593d6, transparent: true, opacity: 0.92, emissive: 0x0d6ea8, emissiveIntensity: 0.35, roughness: 0.25 });
      addBox(root, [52, 0.25, 17], [0, -2.5, -8], 0x1593d6, [0, 0, 0], seaMat);
      const rng = makeSeeded(991);
      for (let i = 0; i < 8; i++) {
        const strip = addBox(root, [1.1 + rng(), 0.07, 0.36], [(rng() - 0.5) * 6, -1.32, -11 + i * 2.8], 0xe8fbff);
        riverStrips.push(strip);
      }
      // Little boat hull under the mast
      addBox(root, [4.6, 0.9, 2.0], [3.9, -1.9, 0], 0xd94f3d, [0, 0, 0.05]);
      addBox(root, [4.9, 0.3, 2.2], [3.9, -1.4, 0], 0xf2e3c2);
      for (const sx of [-11.5, -5.2, 6.2, 11.8]) {
        addSphere(root, 0.3, [sx, 0.14, 3.6], 0xffb3c7, [1, 0.55, 0.8]);
        addSphere(root, 0.22, [sx + 0.7, 0.1, 4.1], 0xffffff, [1, 0.5, 0.8]);
      }
      buildPalm(root, [-13.2, 0, -3.2], -1);
      buildPalm(root, [14.6, 0, -3.6], 1);
    } else if (stageId === 'ruinas') {
      addMotes(0xffd9a8, 20, 32, 1, 10, -8, 3, 617);
      addBox(root, [48, 0.4, 26], [0, -3.9, -2], 0x6e5f4c);
      // Broken building silhouette behind
      const sil = 0x6b5b4a;
      addBox(root, [9, 13, 1.2], [-13, 2.6, -10.5], sil);
      addBox(root, [7, 9, 1.2], [13.5, 0.6, -10.5], sil);
      addBox(root, [11, 6, 1.2], [0, -1.2, -11.5], 0x7d6c58);
      addBox(root, [4.5, 3.2, 1.2], [-8.5, 8.4, -10.5], sil, [0, 0, 0.1]);
      for (let i = 0; i < 12; i++) {
        const wx = -16 + (i % 6) * 6.2;
        const wy = 1.5 + Math.floor(i / 6) * 4.2;
        addBox(root, [1.7, 2.4, 0.3], [wx, wy, -9.8], 0x2e2a3a);
      }
      const rng = makeSeeded(31337);
      for (let i = 0; i < 16; i++) {
        const rx = (rng() - 0.5) * 26;
        addBox(root, [0.5 + rng() * 0.9, 0.4 + rng() * 0.6, 0.6], [rx, -3.4 + rng() * 0.5, 2.8 + rng() * 2], 0x8c7a63, [rng() * 0.4, rng() * 0.8, rng() * 0.4]);
        if (i % 3 === 0) addSphere(root, 0.42, [rx, -3.1, 3.4], 0x3f9e4d, [1.2, 0.6, 0.9]);
      }
      // Ivy climbing the side walls
      for (const sx of [-12.3, 12.3]) {
        for (let i = 0; i < 5; i++) {
          addSphere(root, 0.55, [sx + (i % 2 ? 0.7 : -0.6), 0.4 + i * 0.75, 1.9], i % 2 ? 0x35964a : 0x2c8540, [1.15, 0.7, 0.6]);
        }
      }
    }

    if (stageId === 'faba') {
          // Giant steaming fabada pot
          addCyl(root, 3.5, 3.1, 1.5, [0, -1.65, 0], 0x383847, [0, 0, 0], 20);
          const brothMat = new THREE.MeshStandardMaterial({
            color: 0xe07428,
            emissive: 0xbf4d14,
            emissiveIntensity: 0.25,
            roughness: 0.35,
          });
          addCyl(root, 3.35, 3.35, 0.22, [0, -0.98, 0], 0xe08033, [0, 0, 0], 20, brothMat);
          for (const sx of [-1, 1]) {
            const handle = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 6, 16), mat(0x4d4d5c));
            handle.position.set(sx * 3.6, -1.3, 0);
            handle.rotation.y = Math.PI / 2;
            root.add(handle);
          }
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            addSphere(root, 0.3, [Math.cos(a) * 2.4, -0.82, Math.sin(a) * 1.9], i % 3 !== 0 ? 0xf0dea8 : 0xd13d24, [1, 0.55, 0.85]);
          }
          // Simmering broth bubbles
          const bRng = makeSeeded(305);
          const bubbleMat = new THREE.MeshBasicMaterial({ color: 0xffd199, transparent: true, opacity: 0.7 });
          for (let i = 0; i < 9; i++) {
            const b = addSphere(root, 0.14 + bRng() * 0.1, [(bRng() - 0.5) * 4.4, -0.84, (bRng() - 0.5) * 2.6], 0xffd199, [1, 0.6, 1], bubbleMat);
            bubbles.push({
              obj: b,
              baseX: b.position.x,
              baseY: -0.86,
              baseZ: b.position.z,
              baseRotZ: 0,
              phase: bRng() * Math.PI * 2,
              speed: 2.2 + bRng() * 1.8,
              amp: 0.18,
            });
          }
          // Warm steam plumes
          const steamMat = new THREE.MeshBasicMaterial({ color: 0xfff8eb, transparent: true, opacity: 0.42, depthWrite: false });
          for (let i = 0; i < 10; i++) {
            const sx = (bRng() - 0.5) * 3.8;
            const sz = (bRng() - 0.5) * 2.2 - 0.5;
            const puff = addSphere(root, 0.48 + bRng() * 0.3, [sx, 0.4 + i * 0.45, sz], 0xfff8eb, [1.2, 0.75, 0.9], steamMat);
            steamPuffs.push({
              obj: puff,
              baseX: sx,
              baseY: -0.2,
              baseZ: sz,
              baseRotZ: 0,
              phase: bRng() * Math.PI * 2,
              speed: 0.9 + bRng() * 0.6,
              amp: 3.4,
            });
          }
          addMotes(0xffe1a8, 22, 28, 1.0, 9.5, -7, 3, 412);
        }
    

    if (stageId !== 'papita') {
      for (let i = 0; i < 5; i++) {
        const cloud = new THREE.Group();
        cloud.position.set(-20 + i * 10, 10.5 + (i % 2) * 2, -13);
        root.add(cloud);
        clouds.push(cloud);
        for (let j = 0; j < 3; j++) {
          addSphere(cloud, 1.2, [j * 1.3 - 1.3, 0, 0], stageId === 'mexican' ? 0xffdfc2 : 0xffffff, [1.25, 0.6, 0.8]);
        }
      }
    }

    if (stageId === 'papita') {
      const gold = 0xd9a640;
      const portraitCols = [0x5980cc, 0xcc6659, 0x66bf73, 0xbf99e6, 0xe6bf59];
      addSunbeam([-6, 8.5, -7.2], -0.25, 0xbfd4ff, 0.08, 3.0, 20);
      addSunbeam([6, 8.5, -7.2], 0.25, 0xbfd4ff, 0.08, 3.0, 20);
      addMotes(0xaad9ff, 26, 30, 0.8, 10.5, -7.5, 2.5, 619);

      for (let i = 0; i < 5; i++) {
        const x = -12 + i * 6;
        const pGroup = new THREE.Group();
        pGroup.position.set(x, 6.4, -9.05);
        root.add(pGroup);
        addBox(pGroup, [2.4, 3.2, 0.18], [0, 0, -0.05], gold);
        addBox(pGroup, [2.0, 2.8, 0.2], [0, 0, 0], portraitCols[i]);
        addSphere(pGroup, 0.42, [0, 0.5, 0.15], 0xf2d9b3);
        // Glowing ghost eyes inside portrait
        for (const ex of [-0.15, 0.15]) {
          addSphere(pGroup, 0.06, [ex, 0.56, 0.52], 0xffe46b, [1, 1, 1], new THREE.MeshBasicMaterial({ color: 0xffe46b }));
        }
        swayObjects.push({
          obj: pGroup,
          baseX: x,
          baseY: 6.4,
          baseZ: -9.05,
          baseRotZ: 0,
          phase: i * 1.1,
          speed: 0.9,
          amp: 0.035,
        });
      }
      for (const sx of [-13.5, -4.5, 4.5, 13.5]) {
        addCyl(root, 0.42, 0.5, 11, [sx, 2.2, -7.6], 0xe0d6c7, [0, 0, 0], 12);
        addBox(root, [1.3, 0.5, 1.3], [sx, 7.9, -7.6], gold);
      }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          addBox(root, [2.6, 0.32, 1.1], [side * (11.5 - i * 0.55), 0.2 + i * 0.55, -6.2], 0x805733);
        }
      }
      // Flickering Chandelier
      const chandelier = new THREE.Group();
      chandelier.position.set(0, 9.4, -4.5);
      root.add(chandelier);
      addCyl(chandelier, 0.06, 0.06, 3, [0, 1.6, 0], 0x33333d, [0, 0, 0], 8);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.14, 6, 24), mat(gold));
      ring.rotation.x = Math.PI / 2;
      chandelier.add(ring);
      const candleMat = new THREE.MeshBasicMaterial({ color: 0xffd973 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const fx = Math.cos(a) * 1.62;
        const fz = Math.sin(a) * 1.62;
        addCyl(chandelier, 0.07, 0.07, 0.35, [fx, 0.2, fz], 0xf5ecd8, [0, 0, 0], 8);
        const flame = addSphere(chandelier, 0.16, [fx, 0.45, fz], 0xffd973, [0.85, 1.35, 0.85], candleMat);
        candleFlames.push({
          obj: flame,
          baseX: fx,
          baseY: 0.45,
          baseZ: fz,
          baseRotZ: 0,
          phase: i * 0.9,
          speed: 9.0 + (i % 3) * 2.5,
          amp: 0.18,
        });
      }
      swayObjects.push({
        obj: chandelier,
        baseX: 0,
        baseY: 9.4,
        baseZ: -4.5,
        baseRotZ: 0,
        phase: 0.3,
        speed: 0.85,
        amp: 0.04,
      });

      // Mansion ghost hazard with glowing aura
      ghostNode = new THREE.Group();
      ghostNode.position.set(-14, 2.3, -0.6);
      root.add(ghostNode);
      const gm = new THREE.MeshStandardMaterial({
        color: 0xebf5ff,
        transparent: true,
        opacity: 0.82,
        emissive: 0x8bb8ff,
        emissiveIntensity: 0.65,
      });
      addSphere(ghostNode, 0.85, [0, 0, 0], 0xebf5ff, [1, 1.12, 0.9], gm);
      addCyl(ghostNode, 0.8, 0.18, 1.2, [0, -1.15, 0], 0xebf5ff, [0, 0, 0], 12, gm);
      for (const ex of [-0.3, 0.3]) {
        addSphere(ghostNode, 0.13, [ex, 0.18, 0.72], 0x141a40);
        addSphere(ghostNode, 0.05, [ex, 0.21, 0.83], 0xa6e8ff, [1, 1, 1], new THREE.MeshBasicMaterial({ color: 0xa6e8ff }));
      }
      addSphere(ghostNode, 0.16, [0, -0.28, 0.74], 0x141a40, [0.8, 1.2, 0.5]);
    } else if (stageId === 'faba') {
      for (let ix = 0; ix < 9; ix++) {
        for (let iy = 0; iy < 3; iy++) {
          if ((ix + iy) % 2 === 0) {
            addBox(root, [3.6, 1.7, 0.12], [-16 + ix * 4, 3.2 + iy * 1.8, -9.15], 0x8cc7d9);
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        const x = -10.5 + i * 7;
        const hanger = new THREE.Group();
        hanger.position.set(x, 10.3, -8.6);
        root.add(hanger);
        addCyl(hanger, 0.05, 0.05, 1.4, [0, -0.7, 0], 0x4d4d57, [0, 0, 0], 8);
        addCyl(hanger, 0.85, 0.85, 0.14, [0, -1.6, 0], 0x40404d, [Math.PI / 2, 0, 0], 16);
        swayObjects.push({
          obj: hanger,
          baseX: x,
          baseY: 10.3,
          baseZ: -8.6,
          baseRotZ: 0,
          phase: i * 1.4,
          speed: 1.2,
          amp: 0.05,
        });
      }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          addSphere(root, 0.34, [side * 12.8, 6.8 - i * 0.72, -6.5], i % 2 === 0 ? 0xd13d24 : 0x4d2924, [0.85, 1.25, 0.85]);
        }
        buildBarrel(root, [side * 11.8, 0.5, 3.6]);
      }
    } else if (stageId === 'mexican') {
      // Sunset glowing sun
      addSphere(root, 2.3, [15, 10.2, -14], 0xffdf6b, [1, 1, 1], new THREE.MeshBasicMaterial({ color: 0xffdf6b }));
      addSphere(root, 3.8, [15, 10.2, -14.5], 0xff8c42, [1, 1, 1], new THREE.MeshBasicMaterial({ color: 0xff8c42, transparent: true, opacity: 0.28, depthWrite: false }));
      addMotes(0xffd28a, 24, 34, 0.6, 8.5, -7, 3, 525);

      for (const pos of [
        [-12.5, 0, -4.5],
        [12.5, 0, -4.0],
        [-10.5, 0, 3.8],
        [11.0, 0, 4.2],
      ] as Array<[number, number, number]>) {
        addCyl(root, 0.42, 0.5, 3.4, [pos[0], pos[1] + 1.7, pos[2]], 0x389e4d, [0, 0, 0], 10);
        addSphere(root, 0.42, [pos[0], pos[1] + 3.4, pos[2]], 0x389e4d);
        addCyl(root, 0.26, 0.3, 1.5, [pos[0] + 0.75, pos[1] + 2.2, pos[2]], 0x47b357, [0, 0, 0], 10);
        addSphere(root, 0.2, [pos[0], pos[1] + 3.85, pos[2]], 0xf2668c);
      }
      // Giant background sombrero
      addCyl(root, 3.4, 3.7, 0.35, [0, 5.6, -7.8], 0xf0c76b, [0, 0, 0], 20);
      addCyl(root, 1.1, 1.7, 1.7, [0, 6.6, -7.8], 0xe6b35c, [0, 0, 0], 16);
      addCyl(root, 1.78, 1.85, 0.4, [0, 5.95, -7.8], 0xd92e29, [0, 0, 0], 16);
      for (let i = 0; i < 8; i++) {
        addBox(root, [1.7, 0.14, 3.2], [-6 + i * 1.72, 7.6, -6.4], i % 2 === 0 ? 0xe0332e : 0xf7f2e6, [0.28, 0, 0]);
      }
      // Swaying papel picado banners
      const flagColors = [0xeb4d8c, 0xffcc33, 0x33bfe6, 0x59d966, 0xf28026];
      for (let i = 0; i < 11; i++) {
        const t = i / 10;
        const bx = -13 + t * 26;
        const by = 9.3 - Math.sin(t * Math.PI) * 1.1;
        const flag = addBox(root, [0.88, 1.08, 0.05], [bx, by, -7.2], flagColors[i % flagColors.length]);
        banners.push({
          obj: flag,
          baseX: bx,
          baseY: by,
          baseZ: -7.2,
          baseRotZ: 0,
          phase: i * 0.55,
          speed: 2.8,
          amp: 0.16,
        });
      }
      // Festive glowing lanterns
      const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
      for (const lx of [-10, -5, 5, 10]) {
        const lantern = addSphere(root, 0.34, [lx, 8.2, -6.7], 0xffd166, [0.95, 1.2, 0.95], lanternMat);
        candleFlames.push({
          obj: lantern,
          baseX: lx,
          baseY: 8.2,
          baseZ: -6.7,
          baseRotZ: 0,
          phase: lx * 0.3,
          speed: 4.5,
          amp: 0.09,
        });
      }

      // Moving sombrero platform
      sombreroNode = new THREE.Group();
      sombreroNode.position.set(0, 5.0, 0);
      root.add(sombreroNode);
      addCyl(sombreroNode, 2.5, 2.7, 0.3, [0, 0, 0], 0xf0c76b, [0, 0, 0], 18);
      addCyl(sombreroNode, 0.85, 1.3, 1.15, [0, 0.65, 0], 0xe6b35c, [0, 0, 0], 16);
      addCyl(sombreroNode, 1.36, 1.42, 0.32, [0, 0.28, 0], 0xd92e29, [0, 0, 0], 16);
      dynamicPlatform = { centerX: 0, centerZ: 0, radius: 2.55, top: 5.15 };
    } else if (stageId === 'sidra') {
      addSunbeam([-7, 9.2, -7.8], -0.3, 0xfff0b8, 0.075, 2.8, 22);
      addMotes(0xffe985, 24, 30, 0.6, 8.8, -7, 3, 731);

      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const bx = side * (10.5 + i * 1.9);
          addCyl(root, 1.05, 1.05, 2.6, [bx, 1.3, -6.2], 0x8c6138, [0, 0, 0], 14);
          for (const dy of [-0.8, 0.8]) {
            const band = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.06, 6, 18), mat(0x4d4d57));
            band.position.set(bx, 1.3 + dy, -6.2);
            band.rotation.x = Math.PI / 2;
            root.add(band);
          }
        }
        buildOrangeTree(root, [side * 12.2, 0, 3.4], 0xd92e26);
        buildBarrel(root, [side * 11.4, 0.5, 4.4]);
      }
      const bottleMat = new THREE.MeshStandardMaterial({
        color: 0x22783c,
        roughness: 0.2,
        metalness: 0.15,
        emissive: 0x0c381a,
        emissiveIntensity: 0.35,
      });
      for (let i = 0; i < 9; i++) {
        const x = -8 + i * 2;
        addCyl(root, 0.34, 0.38, 1.7, [x, 4.6, -8.4], 0x216b38, [0, 0, 0], 12, bottleMat);
        addCyl(root, 0.13, 0.3, 0.8, [x, 5.85, -8.4], 0x216b38, [0, 0, 0], 12, bottleMat);
        addBox(root, [0.5, 0.6, 0.06], [x, 4.55, -8.0], 0xf5e8c2);
      }
      addBox(root, [19, 0.35, 1.0], [0, 3.65, -8.4], 0x7a5733);
      // Warm hanging ciderhouse bulbs
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffdf80 });
      for (let i = 0; i < 5; i++) {
        const lx = -10 + i * 5;
        const bulb = addSphere(root, 0.26, [lx, 8.6, -7.2], 0xffdf80, [1, 1.15, 1], bulbMat);
        candleFlames.push({
          obj: bulb,
          baseX: lx,
          baseY: 8.6,
          baseZ: -7.2,
          baseRotZ: 0,
          phase: i * 1.2,
          speed: 3.8,
          amp: 0.08,
        });
      }
      for (let i = 0; i < 8; i++) {
        const side2 = i % 2 === 0 ? -1 : 1;
        addSphere(root, 0.24, [side2 * (5 + (i % 4) * 1.7), 0.22, 3.4 - (i % 3)], 0xd92e26);
      }
    }
  } else {
    if (stageId === 'colinas') {
      // Clear default base platform visuals built for non-banana stages — we'll add our own vibrant ground right here!
      const brickTex = createPatrolBrickTexture();
      const brickBridgeTex = brickTex.clone();
      brickBridgeTex.needsUpdate = true;
      brickBridgeTex.repeat.set(3, 1);
      const qTex = createPatrolQuestionTexture();
      const grassTex = createNoiseTexture(0x36c73c, 0x219929, 0x75f056, 0.08, 33, 4);
      const dirtTex = createNoiseTexture(0xc2773a, 0x8c4f20, 0xe09b58, 0.06, 44, 4);
      const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.72 });
      const dirtMat = new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.85 });
      const brickMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.78 });
      const brickBridgeMat = new THREE.MeshStandardMaterial({ map: brickBridgeTex, roughness: 0.78 });
      const pipeMat = new THREE.MeshStandardMaterial({ color: 0x22b83e, roughness: 0.28, metalness: 0.12 });
      const pipeRimMat = new THREE.MeshStandardMaterial({ color: 0x35d64e, roughness: 0.24, metalness: 0.15 });
      const pipeDarkMat = new THREE.MeshBasicMaterial({ color: 0x0d3615 });

      addSunbeam([11, 11, -11], 0.42, 0xfff6c7, 0.085, 3.4, 28);
      addSunbeam([-6, 12, -13], 0.36, 0xffffff, 0.055, 2.6, 26);
      addMotes(0xffe966, 26, 36, 1.0, 10.5, -9, 3, 909);

      // Main lush grass banks & brick under-layers covering left (-7.5), center bridge (0), and right (+7.5)
      for (const side of [-1, 1]) {
        const bx = side * 7.5;
        // Dirt + brick foundation
        const earth = addCyl(root, 6.2, 4.9, 3.4, [bx, -1.9, 0], 0xc2773a, [0, 0, 0], 20, dirtMat);
        earth.scale.set(1, 1, 0.78);
        const course = addCyl(root, 6.28, 6.15, 0.55, [bx, -0.58, 0], 0xc85f32, [0, 0, 0], 20, brickMat);
        course.scale.set(1, 1, 0.78);
        // Vibrant rounded grass top
        const cap = addCyl(root, 6.32, 6.12, 0.42, [bx, -0.21, 0], 0x36c73c, [0, 0, 0], 20, grassMat);
        cap.scale.set(1, 1, 0.78);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.14, 6, 32), mat(0x9cff66, 0.6));
        rim.position.set(bx, -0.02, 0);
        rim.rotation.x = Math.PI / 2;
        rim.scale.set(1, 0.78, 1);
        root.add(rim);
      }

      // Solid central brick bridge (easy recovery, hard to fall!)
      addBox(root, [7.4, 0.85, 5.2], [0, -0.67, 0], 0xd46c3c, [0, 0, 0], brickBridgeMat);
      addBox(root, [7.5, 0.2, 5.4], [0, -0.22, 0], 0x52db48, [0, 0, 0], grassMat);
      // Decorative bridge side pillars
      for (const px of [-3.3, 3.3]) {
        addBox(root, [0.55, 1.35, 5.5], [px, -0.82, 0], 0xf0d8b2);
      }

      // Tiny bright grass tufts & rounded cheerful flowers along the edges
      const fRng = makeSeeded(4242);
      const fCols = [0xff5c8a, 0xffe44d, 0xffffff, 0x62d6ff];
      for (let i = 0; i < 20; i++) {
        const side2 = i % 2 === 0 ? -1 : 1;
        const fx = side2 * (3.8 + fRng() * 8.2);
        const fz = (i % 3 === 0 ? 1 : -1) * (2.6 + fRng() * 1.4);
        addSphere(root, 0.16, [fx, 0.08, fz], fCols[i % fCols.length]);
        addCyl(root, 0.02, 0.06, 0.26, [fx + 0.2, 0.13, fz - 0.15], 0x29b02e, [0, 0, (fRng() - 0.5) * 0.4], 5);
      }

      // Rounded Green Hills with happy eyes in layered background
      const hillData: Array<{ x: number; y: number; z: number; rx: number; ry: number; col: number }> = [
        { x: -13.5, y: -2.0, z: -15.5, rx: 5.8, ry: 6.2, col: 0x35b842 },
        { x: -4.8, y: -2.2, z: -18.5, rx: 6.8, ry: 7.4, col: 0x2aa33b },
        { x: 6.2, y: -2.0, z: -17.0, rx: 5.5, ry: 6.6, col: 0x38c247 },
        { x: 15.2, y: -2.1, z: -15.0, rx: 6.4, ry: 5.9, col: 0x2db03c },
        { x: -9.8, y: -2.0, z: -11.5, rx: 3.1, ry: 3.4, col: 0x52d64b },
        { x: 10.6, y: -2.0, z: -11.8, rx: 3.3, ry: 3.6, col: 0x4cd147 },
      ];
      const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const pupilMat = new THREE.MeshBasicMaterial({ color: 0x16241a });
      for (const h of hillData) {
        const hg = new THREE.Group();
        hg.position.set(h.x, h.y, h.z);
        root.add(hg);
        addSphere(hg, 1, [0, h.ry * 0.28, 0], h.col, [h.rx, h.ry, h.rx * 0.65]);
        // Subtle lighter hill spots
        addSphere(hg, 0.26, [-h.rx * 0.45, h.ry * 0.45, h.rx * 0.56], 0x7ef266, [1.2, 1.0, 0.3]);
        addSphere(hg, 0.2, [h.rx * 0.52, h.ry * 0.22, h.rx * 0.56], 0x7ef266, [1.1, 1.2, 0.3]);
        // Friendly oval eyes
        const eyeY = h.ry * 0.52;
        const eyeZ = h.rx * 0.6;
        for (const ex of [-h.rx * 0.16, h.rx * 0.16]) {
          addSphere(hg, 0.36, [ex, eyeY, eyeZ], 0xffffff, [0.72, 1.28, 0.35], scleraMat);
          addSphere(hg, 0.2, [ex, eyeY - 0.04, eyeZ + 0.12], 0x16241a, [0.68, 1.2, 0.3], pupilMat);
          addSphere(hg, 0.07, [ex + 0.06, eyeY + 0.14, eyeZ + 0.18], 0xffffff, [1, 1, 0.4], scleraMat);
        }
      }

      // Layered smiling fluffy clouds
      const cRng = makeSeeded(6161);
      for (let i = 0; i < 7; i++) {
        const cloud = new THREE.Group();
        cloud.position.set(-22 + i * 7.6 + (cRng() - 0.5) * 2.5, 9.2 + (i % 3) * 1.9, -15 - (i % 2) * 5);
        root.add(cloud);
        clouds.push(cloud);
        addSphere(cloud, 1.25, [0, 0.2, 0], 0xffffff, [1.3, 0.85, 0.72], scleraMat);
        addSphere(cloud, 0.95, [-1.2, -0.08, 0], 0xffffff, [1.15, 0.75, 0.7], scleraMat);
        addSphere(cloud, 0.95, [1.2, -0.08, 0], 0xffffff, [1.15, 0.75, 0.7], scleraMat);
        // Cute eyes & rosy cheeks
        for (const ex of [-0.36, 0.36]) {
          addSphere(cloud, 0.13, [ex, 0.22, 0.82], 0x1f2e4d, [0.8, 1.25, 0.3], pupilMat);
          addSphere(cloud, 0.14, [ex * 1.65, -0.02, 0.78], 0xff9ec2, [1.1, 0.65, 0.2], new THREE.MeshBasicMaterial({ color: 0xff9ec2 }));
        }
        // Happy smile arc
        const smile = new THREE.Mesh(
          new THREE.TorusGeometry(0.26, 0.045, 6, 12, Math.PI),
          pupilMat,
        );
        smile.position.set(0, 0.04, 0.82);
        smile.rotation.z = Math.PI;
        cloud.add(smile);
      }

      // Small friendly Patrol Castle in background (x = 0, z = -12.5)
      const castle = new THREE.Group();
      castle.position.set(0, -0.2, -12.2);
      root.add(castle);
      const stoneCol = 0xe8d9be;
      const roofCol = 0xd93b3b;
      addBox(castle, [5.6, 3.8, 3.6], [0, 1.9, 0], stoneCol);
      // Battlements
      for (let i = -2; i <= 2; i++) {
        addBox(castle, [0.68, 0.65, 0.68], [i * 1.12, 4.05, 1.5], stoneCol);
      }
      // Side rounded turrets
      for (const sx of [-2.8, 2.8]) {
        addCyl(castle, 0.95, 1.05, 4.8, [sx, 2.4, 0.6], 0xf0e3ca, [0, 0, 0], 14);
        addCyl(castle, 0.08, 1.25, 1.8, [sx, 5.65, 0.6], roofCol, [0, 0, 0], 14);
        addSphere(castle, 0.2, [sx, 6.6, 0.6], 0xffdb40);
      }
      // Central tall keep & Patrol flag
      addCyl(castle, 1.15, 1.22, 2.6, [0, 5.0, -0.2], 0xf5ebd5, [0, 0, 0], 16);
      addCyl(castle, 0.1, 1.5, 2.2, [0, 7.35, -0.2], 0x2a7de1, [0, 0, 0], 16);
      addCyl(castle, 0.07, 0.07, 1.6, [0, 9.0, -0.2], 0xffe066, [0, 0, 0], 8);
      const castleFlag = addBox(castle, [1.4, 0.78, 0.06], [0.75, 9.35, -0.2], 0xff4747);
      banners.push({
        obj: castleFlag,
        baseX: 0.75,
        baseY: 9.35,
        baseZ: -0.2,
        baseRotZ: 0,
        phase: 0.4,
        speed: 3.4,
        amp: 0.12,
      });
      // Arched doorway & tiny windows
      addBox(castle, [1.3, 1.65, 0.25], [0, 0.85, 1.78], 0x5c361d);
      addSphere(castle, 0.65, [0, 1.65, 1.78], 0x5c361d, [1, 1, 0.38]);
      for (const wx of [-1.5, 1.5]) {
        addBox(castle, [0.55, 0.82, 0.2], [wx, 2.6, 1.78], 0x2c426e);
      }

      // Three Large Green Standable Pipes matching colinasPlatforms
      const addPipe = (x: number, topY: number, r = 1.18) => {
        const bodyH = topY + 0.55;
        addCyl(root, r, r, bodyH, [x, topY - 0.52 - bodyH * 0.5 + 0.52, 0], 0x22b83e, [0, 0, 0], 18, pipeMat);
        // Wide glossy rim cap
        addCyl(root, r + 0.28, r + 0.28, 0.56, [x, topY - 0.28, 0], 0x35d64e, [0, 0, 0], 18, pipeRimMat);
        // Dark hollow opening
        addCyl(root, r - 0.08, r - 0.08, 0.14, [x, topY - 0.04, 0], 0x0d3615, [0, 0, 0], 16, pipeDarkMat);
        // Specular highlight stripe
        addBox(root, [0.22, bodyH + 0.2, 0.08], [x - r * 0.5, topY - bodyH * 0.5, r * 0.88], 0x8cff7a, [0, -0.35, 0]);
      };
      addPipe(-8.6, 2.55, 1.18);
      addPipe(0.0, 2.15, 1.12);
      addPipe(8.6, 2.85, 1.18);

      // Original Patrol Carnivorous Plant emerging from the center pipe (x = 0, top = 2.15)
      plantNode = new THREE.Group();
      plantBaseY = 0.25;
      plantNode.position.set(0, plantBaseY, 0);
      root.add(plantNode);
      addCyl(plantNode, 0.24, 0.28, 1.9, [0, 0.85, 0], 0x1ea336, [0, 0, 0], 10);
      // Cute side leaves
      for (const sideL of [-1, 1]) {
        const lf = addSphere(plantNode, 0.48, [sideL * 0.58, 0.72, 0.08], 0x2fd64c, [1.35, 0.34, 0.75]);
        lf.rotation.z = sideL * 0.42;
      }
      // Original coral-magenta spotted snapping head (two hinged jaws!)
      const headMat = new THREE.MeshStandardMaterial({ color: 0xe83b6d, roughness: 0.4 });
      const spotMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
      const toothMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      plantJawUpper = new THREE.Mesh(
        new THREE.SphereGeometry(0.76, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
        headMat,
      );
      plantJawUpper.position.set(0, 1.85, 0);
      plantJawUpper.rotation.z = 0.35;
      plantNode.add(plantJawUpper);
      for (const [sx, sy, sz] of [
        [-0.36, 0.42, 0.56],
        [0.32, 0.48, 0.52],
        [0, 0.68, 0.25],
      ] as Array<[number, number, number]>) {
        addSphere(plantJawUpper, 0.14, [sx, sy, sz], 0xfff3b0, [1, 1, 0.5], spotMat);
      }
      for (const tx of [-0.36, 0, 0.36]) {
        addCyl(plantJawUpper, 0.02, 0.1, 0.22, [tx, -0.02, 0.62], 0xffffff, [Math.PI, 0, 0], 6, toothMat);
      }
      plantJawLower = new THREE.Mesh(
        new THREE.SphereGeometry(0.72, 14, 10, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.54),
        headMat,
      );
      plantJawLower.position.set(0, 1.78, 0);
      plantJawLower.rotation.z = -0.35;
      plantNode.add(plantJawLower);
      for (const tx of [-0.32, 0.32]) {
        addCyl(plantJawLower, 0.02, 0.09, 0.2, [tx, 0.08, 0.6], 0xffffff, [0, 0, 0], 6, toothMat);
      }
      // Cute determined eyes on the upper head so it feels lively & original
      for (const ex of [-0.26, 0.26]) {
        addSphere(plantJawUpper, 0.11, [ex, 0.32, 0.68], 0xffffff, [0.85, 1.15, 0.4], scleraMat);
        addSphere(plantJawUpper, 0.06, [ex, 0.3, 0.72], 0x1a0d1c, [0.85, 1.1, 0.3], pupilMat);
      }

      // Three Floating Yellow Patrol ? Blocks (hit from below for healing coin or item!)
      const blockPositions: Array<[number, number]> = [
        [-5.0, 4.65],
        [0.0, 5.45],
        [5.0, 4.65],
      ];
      const qGeo = new THREE.BoxGeometry(1.18, 1.18, 1.18);
      for (const [bx, by] of blockPositions) {
        const bNode = new THREE.Group();
        bNode.position.set(bx, by, 0);
        root.add(bNode);
        const matActive = new THREE.MeshStandardMaterial({
          map: qTex,
          roughness: 0.35,
          metalness: 0.12,
          emissive: 0x6e4300,
          emissiveIntensity: 0.18,
        });
        const matUsed = new THREE.MeshStandardMaterial({ color: 0x8d6342, roughness: 0.85 });
        const boxMesh = new THREE.Mesh(qGeo, matActive);
        boxMesh.castShadow = true;
        bNode.add(boxMesh);
        questionBlocks.push({
          node: bNode,
          boxMesh,
          baseY: by,
          bump: 0,
          used: false,
          cooldown: 0,
          matActive,
          matUsed,
        });
      }

      // Block Staircase on the right side (leading up to top = 2.4)
      const stairCols = [0xd47d3b, 0xbf682c];
      for (let step = 0; step < 3; step++) {
        const sx = 10.6 + step * 0.82;
        const h = (step + 1) * 0.8;
        for (let r = 0; r <= step; r++) {
          addBox(root, [0.84, 0.8, 1.8], [sx, r * 0.8 + 0.4, 0], stairCols[(step + r) % 2], [0, 0, 0], brickMat);
        }
        // Subtle light top rim on top step
        if (step === 2) {
          addBox(root, [1.55, 0.14, 1.9], [sx - 0.1, h - 0.04, 0], 0xffd280);
        }
      }

      // Tall Flagpole with wide fluttering Patrol Banner acting as a high pass-through platform (-11.4, top = 5.75)
      addBox(root, [1.1, 0.9, 1.1], [-12.75, 0.45, 0], 0xd47d3b, [0, 0, 0], brickMat);
      addCyl(root, 0.11, 0.13, 6.8, [-12.75, 4.15, 0], 0xdbe6f2, [0, 0, 0], 12);
      addSphere(root, 0.36, [-12.75, 7.65, 0], 0xffd933, [1, 1, 1], new THREE.MeshStandardMaterial({ color: 0xffd933, metalness: 0.55, roughness: 0.25 }));
      // Sturdy horizontal banner beam (matches platform at centerX: -11.4, radius: 2.15, top: 5.75)
      const bannerBeam = addBox(root, [3.85, 0.28, 1.35], [-11.4, 5.62, 0], 0xffe066);
      const bannerCloth = addBox(root, [3.55, 1.05, 0.12], [-11.0, 5.05, -0.58], 0x2a7de1);
      banners.push({
        obj: bannerCloth,
        baseX: -11.0,
        baseY: 5.05,
        baseZ: -0.58,
        baseRotZ: 0,
        phase: 0.9,
        speed: 3.2,
        amp: 0.06,
      });
      // Small bright star stripe on banner beam for clear standability
      addBox(root, [3.9, 0.1, 1.42], [-11.4, 5.74, 0], 0xff5252);
      bannerBeam.receiveShadow = true;
    }
  }

  // N64 layered silhouette hills
  const palettes: Record<StageId, number[]> = {
    banana: [0x8ccc9e, 0x4da66b, 0x247a47],
    papita: [0x6b5c9e, 0x4d3d80, 0x2e215c],
    faba: [0xfad99e, 0xebb373, 0xcc854d],
    mexican: [0xfab873, 0xe87b45, 0xa8432a],
    sidra: [0x9ed1a8, 0x6bad7a, 0x3d8557],
    colinas: [0x6ed473, 0x46ba52, 0x2b943a],
    colina: [0x8fe08a, 0x4cb85c, 0x2b8a44],
    playa: [0xa8e6d5, 0x5ec8b8, 0x2b9e94],
    ruinas: [0xb8a88f, 0x8c7a63, 0x5f5040],
  };
  if (stageId !== 'colinas') {
    const pal = palettes[stageId];
    for (let layer = 0; layer < 3; layer++) {
      const z = -24 + layer * 5;
      const baseY = -2.5 + layer * 0.7;
      for (let i = 0; i < 7; i++) {
        const x = -30 + i * 10 + layer * 3;
        const h = 6 + ((i * 37 + layer * 13) % 5) * 1.5;
        addCyl(root, 0.2, 6.5 - layer * 0.8, h, [x, baseY + h * 0.32, z], pal[layer], [0, 0, 0], 7);
      }
    }
  }
  const orbMat = new THREE.MeshBasicMaterial({ color: stageId === 'papita' ? 0xf2ebbf : 0xffdb66 });
  addSphere(root, 2.6, [stageId === 'colinas' ? 18.5 : -17, 12.5, -27], 0xffdb66, [1, 1, 1], orbMat);

  return {
    root,
    clouds,
    riverStrips,
    ghostNode,
    sombreroNode,
    dynamicPlatform,
    skyColor: skyColors[stageId],
    fogColor: fogColors[stageId],
    swayObjects,
    crowdBouncers,
    steamPuffs,
    bubbles,
    candleFlames,
    floatingMotes,
    banners,
    sunbeams,
    questionBlocks,
    plantNode,
    plantJawUpper,
    plantJawLower,
    plantBaseY,
  };
}
