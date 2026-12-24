import * as THREE from 'three';
import type { CharId, Platform } from './types';
import { createLabelSprite, createNoiseTexture } from './textures';

export interface StageObjects {
  root: THREE.Group;
  clouds: THREE.Group[];
  riverStrips: THREE.Mesh[];
  ghostNode: THREE.Group | null;
  sombreroNode: THREE.Group | null;
  dynamicPlatform: Platform | null;
  skyColor: number;
}

function makeSeeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export function buildStage(stageId: CharId, basePlatforms: Platform[]): StageObjects {
  const root = new THREE.Group();
  const clouds: THREE.Group[] = [];
  const riverStrips: THREE.Mesh[] = [];
  let ghostNode: THREE.Group | null = null;
  let sombreroNode: THREE.Group | null = null;
  let dynamicPlatform: Platform | null = null;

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

  const buildBarrel = (parent: THREE.Object3D, base: [number, number, number]) => {
    addCyl(parent, 0.42, 0.42, 1.0, base, 0x946133, [0, 0, 0], 14);
    for (const dy of [-0.32, 0.32]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 6, 18), mat(0x4d4d57));
      band.position.set(base[0], base[1] + dy, base[2]);
      band.rotation.x = Math.PI / 2;
      parent.add(band);
    }
  };

  const buildOrangeTree = (parent: THREE.Object3D, base: [number, number, number]) => {
    addCyl(parent, 0.14, 0.22, 1.5, [base[0], base[1] + 0.75, base[2]], 0x734d2b, [0, 0, 0], 10);
    addSphere(parent, 1.05, [base[0], base[1] + 2.05, base[2]], 0x389942, [1, 0.92, 1]);
    const rand = makeSeeded(Math.floor(Math.abs(base[0] * 100) + 17));
    for (let i = 0; i < 5; i++) {
      const a = rand() * Math.PI * 2;
      const y = 1.55 + rand() * 1.05;
      addSphere(parent, 0.14, [base[0] + Math.cos(a) * 0.95, base[1] + y, base[2] + Math.sin(a) * 0.7 + 0.35], 0xff8c1a);
    }
  };

  const buildPalm = (parent: THREE.Object3D, base: [number, number, number], lean: number) => {
    let x = base[0];
    let y = base[1];
    const z = base[2];
    for (let i = 0; i < 5; i++) {
      x += lean * 0.22;
      y += 0.95;
      addCyl(
        parent,
        0.17 - i * 0.015,
        0.2 - i * 0.015,
        1.05,
        [x, y, z],
        0x85613d,
        [0, 0, lean * -0.22],
        9,
      );
    }
    const tx = x + lean * 0.25;
    const ty = y + 0.55;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leaf = addSphere(
        parent,
        1.15,
        [tx + Math.cos(a) * 1.15, ty + 0.28 - Math.abs(Math.sin(a)) * 0.2, z + Math.sin(a) * 1.15],
        0x299e3d,
        [1.5, 0.22, 0.55],
      );
      leaf.rotation.y = -a;
      leaf.rotation.z = Math.cos(a) * -0.45;
    }
    for (let i = 0; i < 3; i++) {
      addSphere(parent, 0.22, [tx + Math.cos(i * 2.1) * 0.35, ty - 0.28, z + Math.sin(i * 2.1) * 0.35], 0x6b4d29);
    }
  };

  const skyColors: Record<CharId, number> = {
    banana: 0x73bff2,
    papita: 0x2b1e4d,
    faba: 0xf2dfc2,
    mexican: 0x8cccf2,
    sidra: 0x8ec2a8,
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

    // River with animated foam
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
    for (let i = 0; i < 8; i++) {
      const strip = addBox(
        root,
        [0.7 + rand() * 0.9, 0.06, 0.32],
        [(rand() - 0.5) * 3.4, -1.42, -13 + i * 3.2],
        0xd9f5ff,
      );
      riverStrips.push(strip);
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
      addCyl(
        root,
        0.008,
        0.05,
        0.22 + rng() * 0.22,
        [side2 * 7.2 + Math.cos(a) * rr, 0.15, Math.sin(a) * rr * 0.8],
        col,
        [(rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.6],
        5,
      );
    }
    const flowerCols = [0xff738c, 0xffd94d, 0xf2f2ff, 0xbf80ff];
    for (let i = 0; i < 14; i++) {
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

    // Clouds & sun
    for (let i = 0; i < 6; i++) {
      const cloud = new THREE.Group();
      cloud.position.set((rng() - 0.5) * 52, 8 + rng() * 6, -22 + rng() * 10);
      root.add(cloud);
      clouds.push(cloud);
      for (let j = 0; j < 3; j++) {
        addSphere(cloud, 0.9 + rng() * 0.8, [j * 1.25 - 1.8, (rng() - 0.5) * 0.55, 0], 0xffffff, [1.25, 0.62, 0.8]);
      }
    }
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xffd959 });
    addSphere(root, 2.1, [19, 12.5, -26], 0xffd959, [1, 1, 1], sunMat);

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

    // Flags & floating crowd stands
    const flagColors = [0xe63333, 0xffcc33, 0x338cf2, 0x4dcc59, 0xbf66f2];
    for (const side of [-1, 1]) {
      const poleX = side * 11.6;
      addBox(root, [0.16, 5.6, 0.16], [poleX, 2.2, -7.5], 0x734d2b);
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const fx = poleX + (side * 2.0 - poleX) * t;
        const fy = 4.9 - Math.sin(t * Math.PI) * 0.85;
        addBox(root, [0.62, 0.78, 0.05], [fx, fy, -7.5], flagColors[i % flagColors.length], [0, 0, side * 0.18]);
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
          addSphere(root, 0.27, [cx, cy, cz], flagColors[Math.floor(crowdRng() * flagColors.length)], [1, 1.15, 0.9]);
          addSphere(root, 0.17, [cx, cy + 0.42, cz], 0xf5cc9e);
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
  } else {
    const themes: Record<Exclude<CharId, 'banana'>, { top: number; side: number; center: number; plat: number; wall: number }> = {
      papita: { top: 0x6b4d8c, side: 0x4d336b, center: 0xb81f2e, plat: 0x805733, wall: 0x3d2961 },
      faba: { top: 0xd99e66, side: 0x9e6642, center: 0x40404d, plat: 0x8c613d, wall: 0xebd9b8 },
      mexican: { top: 0xf0c273, side: 0xcc9452, center: 0x9e6b3d, plat: 0xb37a47, wall: 0x8cccf2 },
      sidra: { top: 0x8c6642, side: 0x6b4d30, center: 0x7a5733, plat: 0x997047, wall: 0x9e9994 },
    };
    const th = themes[stageId];
    addBox(root, [38, 17, 0.6], [0, 4.5, -9.5], th.wall);
    addBox(root, [44, 0.4, 26], [0, -3.6, -2], th.side);

    for (const side of [-1, 1]) {
      const bankX = side * 7.2;
      const bank = addCyl(root, 6.2, 4.8, 3.4, [bankX, -1.75, 0], th.side, [0, 0, 0], 20);
      bank.scale.set(1, 1, 0.82);
      const top = addCyl(root, 6.25, 6.05, 0.42, [bankX, -0.18, 0], th.top, [0, 0, 0], 20);
      top.scale.set(1, 1, 0.82);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(6.1, 0.16, 6, 28), mat(0xf7f2cc));
      rim.position.set(bankX, 0.03, 0);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1, 0.82, 1);
      root.add(rim);
    }

    if (stageId === 'faba') {
      // Giant fabada pot
      addCyl(root, 3.5, 3.1, 1.5, [0, -1.65, 0], 0x383847, [0, 0, 0], 20);
      addCyl(root, 3.35, 3.35, 0.22, [0, -0.98, 0], 0xe08033, [0, 0, 0], 20);
      for (const sx of [-1, 1]) {
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 6, 16), mat(0x4d4d5c));
        handle.position.set(sx * 3.6, -1.3, 0);
        handle.rotation.y = Math.PI / 2;
        root.add(handle);
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        addSphere(
          root,
          0.3,
          [Math.cos(a) * 2.4, -0.82, Math.sin(a) * 1.9],
          i % 3 !== 0 ? 0xf0dea8 : 0xd13d24,
          [1, 0.55, 0.85],
        );
      }
    } else {
      for (let i = 0; i < 7; i++) {
        addBox(root, [0.92, 0.22, 5.6], [-2.85 + i * 0.95, -1.02, 0], th.center);
      }
      for (const px of [-2.9, 2.9]) {
        for (const pz of [-2.4, 2.4]) {
          addCyl(root, 0.16, 0.2, 1.7, [px, -0.95, pz], th.plat, [0, 0, 0], 10);
        }
      }
    }

    for (const p of basePlatforms.slice(3)) {
      for (let i = 0; i < 5; i++) {
        addBox(root, [0.92, 0.2, 3.4], [p.centerX - 1.9 + i * 0.95, p.top - 0.12, p.centerZ], th.plat);
      }
      for (const px2 of [-2.0, 2.0]) {
        addCyl(root, 0.14, 0.18, 3.0, [p.centerX + px2, p.top - 1.65, p.centerZ - 1.3], th.side, [0, 0, 0], 10);
      }
    }

    if (stageId !== 'papita') {
      for (let i = 0; i < 5; i++) {
        const cloud = new THREE.Group();
        cloud.position.set(-20 + i * 10, 10.5 + (i % 2) * 2, -13);
        root.add(cloud);
        clouds.push(cloud);
        for (let j = 0; j < 3; j++) {
          addSphere(cloud, 1.2, [j * 1.3 - 1.3, 0, 0], 0xffffff, [1.25, 0.6, 0.8]);
        }
      }
    }

    if (stageId === 'papita') {
      const gold = 0xd9a640;
      const portraitCols = [0x5980cc, 0xcc6659, 0x66bf73, 0xbf99e6, 0xe6bf59];
      for (let i = 0; i < 5; i++) {
        const x = -12 + i * 6;
        addBox(root, [2.4, 3.2, 0.18], [x, 6.4, -9.1], gold);
        addBox(root, [2.0, 2.8, 0.2], [x, 6.4, -9.05], portraitCols[i]);
        addSphere(root, 0.42, [x, 6.9, -8.9], 0xf2d9b3);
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
      // Chandelier
      addCyl(root, 0.06, 0.06, 3, [0, 11, -4.5], 0x33333d, [0, 0, 0], 8);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.14, 6, 24), mat(gold));
      ring.position.set(0, 9.4, -4.5);
      ring.rotation.x = Math.PI / 2;
      root.add(ring);
      const candleMat = new THREE.MeshBasicMaterial({ color: 0xffd973 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        addSphere(root, 0.17, [Math.cos(a) * 1.62, 9.75, -4.5 + Math.sin(a) * 1.62], 0xffd973, [1, 1, 1], candleMat);
      }

      // Mansion ghost hazard
      ghostNode = new THREE.Group();
      ghostNode.position.set(-14, 2.3, -0.6);
      root.add(ghostNode);
      const gm = new THREE.MeshStandardMaterial({
        color: 0xebf5ff,
        transparent: true,
        opacity: 0.82,
        emissive: 0x99bfff,
        emissiveIntensity: 0.55,
      });
      addSphere(ghostNode, 0.85, [0, 0, 0], 0xebf5ff, [1, 1.12, 0.9], gm);
      addCyl(ghostNode, 0.8, 0.18, 1.2, [0, -1.15, 0], 0xebf5ff, [0, 0, 0], 12, gm);
      for (const ex of [-0.3, 0.3]) {
        addSphere(ghostNode, 0.13, [ex, 0.18, 0.72], 0x141a40);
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
        addCyl(root, 0.05, 0.05, 1.4, [x, 9.6, -8.6], 0x4d4d57, [0, 0, 0], 8);
        addCyl(root, 0.85, 0.85, 0.14, [x, 8.7, -8.6], 0x40404d, [Math.PI / 2, 0, 0], 16);
      }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          addSphere(root, 0.34, [side * 12.8, 6.8 - i * 0.72, -6.5], i % 2 === 0 ? 0xd13d24 : 0x4d2924, [0.85, 1.25, 0.85]);
        }
        buildBarrel(root, [side * 11.8, 0.5, 3.6]);
      }
      for (let i = 0; i < 6; i++) {
        addSphere(root, 0.55, [-1.8 + i * 0.72, 0.6 + (i % 3) * 0.55, -1.6], 0xffffff, [1.2, 0.7, 0.9]);
      }
    } else if (stageId === 'mexican') {
      addSphere(root, 2.0, [15, 11, -14], 0xffd959, [1, 1, 1], new THREE.MeshBasicMaterial({ color: 0xffd959 }));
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
      const flagColors = [0xeb4d8c, 0xffcc33, 0x33bfe6, 0x59d966, 0xf28026];
      for (let i = 0; i < 11; i++) {
        const t = i / 10;
        addBox(root, [0.85, 1.05, 0.05], [-13 + t * 26, 9.3 - Math.sin(t * Math.PI) * 1.1, -7.2], flagColors[i % flagColors.length]);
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
        buildOrangeTree(root, [side * 12.2, 0, 3.4]);
        buildBarrel(root, [side * 11.4, 0.5, 4.4]);
      }
      for (let i = 0; i < 9; i++) {
        const x = -8 + i * 2;
        addCyl(root, 0.34, 0.38, 1.7, [x, 4.6, -8.4], 0x216b38, [0, 0, 0], 12);
        addCyl(root, 0.13, 0.3, 0.8, [x, 5.85, -8.4], 0x216b38, [0, 0, 0], 12);
        addBox(root, [0.5, 0.6, 0.06], [x, 4.55, -8.0], 0xf5e8c2);
      }
      addBox(root, [19, 0.35, 1.0], [0, 3.65, -8.4], 0x7a5733);
      for (let i = 0; i < 8; i++) {
        const side2 = i % 2 === 0 ? -1 : 1;
        addSphere(root, 0.24, [side2 * (5 + (i % 4) * 1.7), 0.22, 3.4 - (i % 3)], 0xd92e26);
      }
    }
  }

  // N64 layered silhouette hills
  const palettes: Record<CharId, number[]> = {
    banana: [0x8ccc9e, 0x4da66b, 0x247a47],
    papita: [0x6b5c9e, 0x4d3d80, 0x2e215c],
    faba: [0xfad99e, 0xebb373, 0xcc854d],
    mexican: [0xfab873, 0xeb854d, 0xbf5c33],
    sidra: [0x9ed1a8, 0x6bad7a, 0x3d8557],
  };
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
  const orbMat = new THREE.MeshBasicMaterial({ color: stageId === 'papita' ? 0xf2ebbf : 0xffdb66 });
  addSphere(root, 2.6, [-17, 12.5, -27], 0xffdb66, [1, 1, 1], orbMat);

  return {
    root,
    clouds,
    riverStrips,
    ghostNode,
    sombreroNode,
    dynamicPlatform,
    skyColor: skyColors[stageId],
  };
}
