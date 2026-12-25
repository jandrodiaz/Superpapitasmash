import type * as THREE from 'three';

export type CharId = 'banana' | 'faba' | 'mexican' | 'sidra' | 'papita';
export type StageId = CharId | 'colinas' | 'colina' | 'playa' | 'ruinas';
export type GameMode = 'arcade' | 'single' | 'demo' | 'versus';
export type GameState = 'menu' | 'fight' | 'over';
export type DemoEvent = 'jab' | 'smash' | 'special' | 'recovery' | 'shield' | 'grab' | 'final';

export interface DemoHudState {
  stepIndex: number;
  totalSteps: number;
  title: string;
  instruction: string;
  controlsHint: string;
  progress: string;
  completedFlash: boolean;
  finished: boolean;
}
export type ItemKind = 'smash_ball' | 'apple' | 'bat' | 'bomb' | 'star' | 'heart' | 'crate';
export type OverAction = 'rematch' | 'next_level' | 'boss_level' | 'extra_level' | 'retry_level' | 'arcade_again';

export const CHAR_ORDER: CharId[] = ['banana', 'faba', 'mexican', 'sidra', 'papita'];

export const CHAR_NAMES: Record<CharId, string> = {
  banana: 'Superbanana',
  faba: 'Fabio la Faba',
  mexican: 'Mexican Bros',
  sidra: 'Sidra Man',
  papita: 'Super Papita',
};

export const CHAR_ACCENTS: Record<CharId, number> = {
  banana: 0xffd11a,
  faba: 0x8cd959,
  mexican: 0xf28c1f,
  sidra: 0x339e4d,
  papita: 0x24269e,
};

export const STAGE_NAMES: Record<StageId, string> = {
  banana: 'Jungle Japes',
  faba: 'la cazuela de fabada',
  mexican: 'la taquería',
  sidra: 'el llagar de sidra',
  papita: 'la mansión',
  colinas: 'Colinas de la Patrulla',
  colina: 'la colina del árbol',
  playa: 'la playa',
  ruinas: 'el edificio en ruinas',
};

export const STAGE_ORDER: StageId[] = [
  'colina',
  'playa',
  'ruinas',
  'banana',
  'faba',
  'mexican',
  'sidra',
  'papita',
  'colinas',
];

export const ITEM_NAMES: Record<ItemKind, string> = {
  smash_ball: '¡Bola Smash!',
  apple: '¡Manzana!',
  bat: '¡Porra de pan!',
  bomb: '¡Bomba!',
  star: '¡Estrella!',
  heart: '¡Corazón!',
  crate: '¡Caja!',
};

export const ITEM_ROTATION: ItemKind[] = [
  'smash_ball',
  'bat',
  'crate',
  'star',
  'bomb',
  'bat',
  'crate',
  'star',
  'apple',
  'bomb',
  'crate',
  'heart',
];

export const ARENA_RADIUS = 13.5;
export const BLAST_RADIUS = 22.0;
export const BLAST_Y_LOW = -13.0;
export const BLAST_Y_HIGH = 21.0;

export interface Platform {
  centerX: number;
  centerZ: number;
  radius: number;
  top: number;
}

export interface FighterExtraInput {
  shieldHeld: boolean;
  shieldPressed: boolean;
  attackHeld: boolean;
  grabPressed: boolean;
  specialUp: boolean;
  dropThrough: boolean;
  jumpHeld: boolean;
  fastFall: boolean;
  diX?: number;
  diY?: number;
}

export interface FighterHudState {
  charId: CharId;
  name: string;
  accentHex: string;
  percent: number;
  lives: number;
  finalReady: boolean;
  isBoss: boolean;
  hitFlash: number;
  shieldRatio: number;
  offscreen: { visible: boolean; xPct: number; yPct: number; angleDeg: number } | null;
}

export interface GameSnapshot {
  state: GameState;
  gameMode: GameMode;
  levelLabel: string;
  banner: string;
  muted: boolean;
  screenFlash: number;
  versusVisible: boolean;
  versusTitle: string;
  versusSub: string;
  overVisible: boolean;
  overTitle: string;
  overSubtitle: string;
  overPrimaryText: string;
  overSecondaryText: string;
  overAction: OverAction;
  player: FighterHudState | null;
  cpu: FighterHudState | null;
  demo: DemoHudState | null;
  colinasUnlocked: boolean;
}

export interface GameHost {
  spawnProjectile(owner: FighterLike, target: FighterLike | null): void;
  spawnHitSpark(pos: THREE.Vector3, color: number, heavy?: boolean): void;
  spawnBlockSpark(pos: THREE.Vector3): void;
  spawnChargeSpark(pos: THREE.Vector3, color: number, amount: number): void;
  spawnDust(pos: THREE.Vector3, strength?: number): void;
  spawnSweat(pos: THREE.Vector3): void;
  spawnTrail(pos: THREE.Vector3, color: number, size?: number): void;
  onHit(attacker: FighterLike | null, defender: FighterLike, damage: number, knockScale: number): void;
  onBlock(attacker: FighterLike | null, defender: FighterLike, damage: number, knockScale: number): void;
  onAttackSwing(attacker: FighterLike, damage: number, reach: number): void;
  tryProjectileHitItem(projPos: THREE.Vector3, owner: FighterLike, damage: number): boolean;
  activateFinal(attacker: FighterLike, opponent: FighterLike | null): void;
  showBannerText(text: string, seconds?: number): void;
  playSfx(name: string): void;
  onDemoEvent?(attacker: FighterLike, event: DemoEvent): void;
}

export interface FighterLike {
  charId: CharId;
  displayName: string;
  accent: number;
  percent: number;
  lives: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  facing: number;
  facingDir: THREE.Vector3;
  onGround: boolean;
  jumpsLeft: number;
  hitstun: number;
  attackCooldown: number;
  specialCooldown: number;
  invuln: number;
  respawnTimer: number;
  dead: boolean;
  shielding: boolean;
  shieldHealth: number;
  recoveryUsed: boolean;
  finalReady: boolean;
  grabbing: FighterLike | null;
  grabbedBy: FighterLike | null;
  grabTimer: number;
  dodgeTimer: number;
  ledgeTimer: number;
  heldItem: '' | 'bat' | 'bomb';
  heldUses: number;
  starTimer: number;
  respawnPlatformTimer: number;
  isBoss: boolean;
  hitstop: number;
  windup: number;
  charging: boolean;
  rollTimer: number;
  takeHit(
    damage: number,
    dir: THREE.Vector3,
    knockScale: number,
    attacker?: FighterLike | null,
    launchAngleDeg?: number,
  ): boolean;
}
