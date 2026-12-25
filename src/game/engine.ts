import * as THREE from 'three';
import { SoundEngine } from './audio';
import { PadManager, type PadState } from './pad';
import { Fighter } from './fighter';
import { Projectile, type ProjectileKind } from './projectile';
import { buildStage, STAGE_LAYOUTS, type StageObjects } from './stages';
import { createLabelSprite } from './textures';
import {
  ARENA_RADIUS,
  BLAST_RADIUS,
  BLAST_Y_HIGH,
  BLAST_Y_LOW,
  CHAR_NAMES,
  CHAR_ORDER,
  ITEM_NAMES,
  ITEM_ROTATION,
  STAGE_NAMES,
  type CharId,
  type DemoEvent,
  type DemoHudState,
  type FighterLike,
  type GameHost,
  type GameMode,
  type GameSnapshot,
  type GameState,
  type ItemKind,
  type OverAction,
  type Platform,
  type StageId,
} from './types';

interface DemoStepDef {
  event: DemoEvent;
  target: number;
  title: string;
  instruction: string;
  controlsHint: string;
}

const DEMO_STEPS: DemoStepDef[] = [
  {
    event: 'jab',
    target: 2,
    title: 'Combo rápido (2 golpes)',
    instruction: 'Pulsa golpe varias veces seguidas para enlazar un combo.',
    controlsHint: 'Teclado: J / Z  ·  Táctil: GOLPE',
  },
  {
    event: 'smash',
    target: 1,
    title: '¡Ataque Smash cargado!',
    instruction: 'Mantén pulsado golpe para cargar energía dorada y suelta.',
    controlsHint: 'Mantén J / Z o GOLPE y suelta',
  },
  {
    event: 'special',
    target: 1,
    title: 'Golpe especial',
    instruction: 'Lanza tu ataque especial único contra el rival.',
    controlsHint: 'Teclado: K / X  ·  Táctil: ESPECIAL',
  },
  {
    event: 'recovery',
    target: 1,
    title: 'Recuperación aérea',
    instruction: 'Salta en el aire y pulsa Arriba + Especial para subir alto.',
    controlsHint: 'Espacio / SALTO → Arriba + K / ESPECIAL',
  },
  {
    event: 'shield',
    target: 1,
    title: 'Escudo y esquiva',
    instruction: 'Activa el escudo. Con dirección haces una esquiva rápida.',
    controlsHint: 'Teclado: L / Shift  ·  Táctil: ESCUDO',
  },
  {
    event: 'grab',
    target: 1,
    title: 'Agarre cercano',
    instruction: 'Acércate al rival en el suelo y usa agarre para lanzarlo.',
    controlsHint: 'Teclado: U  ·  Táctil: R · AGARRE',
  },
  {
    event: 'final',
    target: 1,
    title: '¡Final Smash!',
    instruction: 'Ya brillas con energía dorada. ¡Pulsa Especial para desatarlo!',
    controlsHint: 'Teclado: K / X  ·  Táctil: ESPECIAL',
  },
];

interface ItemEntity {
  node: THREE.Group;
  kind: ItemKind;
  vel: THREE.Vector3;
  health: number;
  landed: boolean;
  bob: number;
  thrown: boolean;
  owner: FighterLike | null;
  life: number;
}

interface FinalEffect {
  kind: CharId;
  owner: FighterLike;
  target: FighterLike;
  timer: number;
  spawned: number;
}

interface HazardEntity {
  node: THREE.Group;
  kind: string;
  owner: FighterLike;
  target: FighterLike;
  vel: THREE.Vector3;
  damage: number;
  knock: number;
  radius: number;
  life: number;
  hitDone: boolean;
}

interface RollingBarrel {
  node: THREE.Group;
  dir: number;
  hit: Set<Fighter>;
}

interface TrailEntity {
  node: THREE.Mesh;
  life: number;
  maxLife: number;
  size: number;
}

interface SparkEntity {
  node: THREE.Mesh;
  life: number;
}

interface ParticleEntity {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  baseScale: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface NetInputState {
  x: number;
  y: number;
  jump: boolean;
  attack: boolean;
  special: boolean;
  shield: boolean;
  grab: boolean;
}

export interface NetFighterState {
  x: number; y: number; vx: number; vy: number;
  facing: number; percent: number; lives: number;
  onGround: boolean; shielding: boolean; shieldHealth: number;
  hitstun: number; dead: boolean; finalReady: boolean;
  respawnTimer: number; heldItem: string; starTimer: number;
}

export interface NetMatchState {
  host: NetFighterState;
  guest: NetFighterState;
  banner: string;
  state: GameState;
  overTitle: string;
  overSubtitle: string;
  versusTitle: string;
  versusSub: string;
  versus: boolean;
}

function hexCss(hex: number): string {
  return '#' + hex.toString(16).padStart(6, '0');
}

export class GameEngine implements GameHost {
  private container: HTMLElement;
  private onSnapshot: (snap: GameSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sound = new SoundEngine();
  public readonly pad = new PadManager();
  private padState: PadState = {
    connected: false, id: '', mapping: '', moveX: 0, moveY: 0,
    held: { jump: false, attack: false, special: false, shield: false, grab: false, menu: false },
    anyActivity: false,
  };

  private selectedStage: StageId = 'colina';
  private platforms: Platform[] = [];
  private stage: StageObjects | null = null;
  private currentStage: StageId = 'banana';
  private colinasUnlocked = false;

  private player: Fighter | null = null;
  private cpu: Fighter | null = null;
  private fighters: Fighter[] = [];
  private projectiles: Projectile[] = [];
  private items: ItemEntity[] = [];
  private finalEffects: FinalEffect[] = [];
  private hazards: HazardEntity[] = [];
  private rollingBarrels: RollingBarrel[] = [];
  private trails: TrailEntity[] = [];
  private sparks: SparkEntity[] = [];
  private particles: ParticleEntity[] = [];
  private heldVisuals = new Map<Fighter, { kind: string; node: THREE.Group }>();
  private respawnPlatforms = new Map<Fighter, THREE.Group>();

  private state: GameState = 'menu';
  private gameMode: GameMode = 'arcade';
  private playerChar: CharId = 'banana';
  private cpuChar: CharId = 'faba';
  private arcadeOrder: CharId[] = [];
  private arcadeLevel = 0;
  private bossLevel = false;
  private aiFactor = 1.0;

  private levelLabel = '';
  private banner = '';
  private bannerTimer = 0;
  private demoStep = 0;
  private demoCount = 0;
  private demoFlashTimer = 0;
  private demoFinished = false;
  private versusTimer = 0;
  private versusTitle = '';
  private versusSub = '';
  private countdownTimer = 0;
  private countdownLast = 4;
  private overVisible = false;
  private overTitle = '';
  private overSubtitle = '';
  private overPrimaryText = 'Revancha';
  private overSecondaryText = 'Cambiar luchador';
  private overAction: OverAction = 'rematch';

  private itemTimer = 5;
  private itemIndex = 0;
  private itemKindNext: ItemKind = ITEM_ROTATION[0];
  private stageTime = 0;
  private ghostDir = 1;
  private ghostCd = new Map<Fighter, number>();
  private cannonCd = new Map<Fighter, number>();
  private plantCd = new Map<Fighter, number>();
  private plantTimer = 0;
  private windTimer = 9;
  private windActive = 0;
  private windDir = 1;
  private barrelTimer = 5;

  // Camera
  private camYaw = 0;
  private camPitch = 0.24;
  private camZoom = 1.0;
  private camDragging = false;
  private camLastX = 0;
  private camLastY = 0;
  private shake = 0;
  private shakeDir = new THREE.Vector2(1, 0);
  private screenFlash = 0;
  private zoomPulse = 0;
  private slowmoTimer = 0;
  private timeFactor = 1;
  private camFocus = new THREE.Vector3(0, 1.8, 0);
  // Reusable scratch vectors to avoid GC churn inside 60fps loop (iPhone perf)
  private _pLead = new THREE.Vector3();
  private _cLead = new THREE.Vector3();
  private _mid = new THREE.Vector3();
  private _desiredFocus = new THREE.Vector3();
  private _camTarget = new THREE.Vector3();
  private _projVec = new THREE.Vector3();

  // AI state
  private aiMove = new THREE.Vector3();
  private aiJump = false;
  private aiAttack = false;
  private aiSpecial = false;
  private aiTimer = 0;
  private aiShieldHeld = false;
  private aiShieldPressed = false;
  private aiAttackHeld = false;
  private aiGrab = false;
  private aiSpecialUp = false;
  private aiHoldAttack = 0;
  private aiShieldTime = 0;

  // Input state
  private keys = new Set<string>();
  private touch = { jump: false, attack: false, special: false, shield: false, grab: false };
  private joyValue = { x: 0, y: 0 };
  private prevJump = false;
  private prevAttack = false;
  private prevSpecial = false;
  private prevShield = false;
  private prevGrab = false;

  // Online versus (host authoritative; guest mirrors host state)
  private netRole: 'host' | 'guest' | null = null;
  private remoteInput: NetInputState = { x: 0, y: 0, jump: false, attack: false, special: false, shield: false, grab: false };
  private prevRemote = { jump: false, attack: false, special: false, shield: false, grab: false };
  private netTargets: { host: NetFighterState; guest: NetFighterState } | null = null;

  // Shared particle geometry
  private particleGeo = new THREE.SphereGeometry(0.14, 6, 4);
  private trailGeo = new THREE.SphereGeometry(0.5, 8, 6);
  private sparkGeo = new THREE.SphereGeometry(0.3, 10, 6);

  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private snapshotTimer = 0;
  private disposed = false;

  constructor(container: HTMLElement, onSnapshot: (snap: GameSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;

    const isMobile = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.renderer = new THREE.WebGLRenderer({ antialias: !isMobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 200);
    this.camera.position.set(0, 9, 24);
    this.camera.lookAt(0, 1.2, 0);

    try {
      this.colinasUnlocked = localStorage.getItem('sps_colinas_unlocked') === '1';
    } catch {
      this.colinasUnlocked = false;
    }

    this.buildLights();
    this.loadStage('banana');
    this.createFighters('banana', 'faba');
    this.handleResize();
    this.bindEvents();
    this.emitSnapshot();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private buildLights(): void {
    const hemi = new THREE.HemisphereLight(0xaed0ff, 0x557799, 0.72);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0d1, 1.65);
    sun.position.set(-14, 24, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 70;
    const d = 22;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xa6ccff, 0.4);
    fill.position.set(16, 10, -14);
    this.scene.add(fill);
  }

  private loadStage(stageId: StageId): void {
    if (this.stage) {
      this.scene.remove(this.stage.root);
    }
    this.clearRollingBarrels();
    this.ghostCd.clear();
    this.cannonCd.clear();
    this.plantCd.clear();
    this.plantTimer = 0;
    this.stageTime = 0;
    this.ghostDir = 1;
    this.windTimer = 9;
    this.windActive = 0;
    this.barrelTimer = 5;

    const layout = STAGE_LAYOUTS[stageId];
    this.platforms = layout.map((p) => ({ ...p }));
    this.currentStage = stageId;
    this.stage = buildStage(stageId, layout);
    if (this.stage.dynamicPlatform) {
      this.platforms.push(this.stage.dynamicPlatform);
    }
    this.scene.add(this.stage.root);
    this.scene.background = new THREE.Color(this.stage.skyColor);
    this.scene.fog = new THREE.Fog(this.stage.fogColor, 34, 88);
    this.sound.playMusicForStage(stageId);
  }

  private clearRollingBarrels(): void {
    for (const rb of this.rollingBarrels) {
      this.scene.remove(rb.node);
    }
    this.rollingBarrels = [];
  }

  private createFighters(pChar: CharId, cChar?: CharId, playerOnRight = false): void {
    for (const f of this.fighters) this.scene.remove(f.group);
    this.fighters = [];
    for (const p of this.projectiles) this.scene.remove(p.group);
    this.projectiles = [];
    for (const it of this.items) this.scene.remove(it.node);
    this.items = [];
    for (const hz of this.hazards) this.scene.remove(hz.node);
    this.hazards = [];
    this.finalEffects = [];
    for (const v of this.heldVisuals.values()) this.scene.remove(v.node);
    this.heldVisuals.clear();
    for (const rp of this.respawnPlatforms.values()) this.scene.remove(rp);
    this.respawnPlatforms.clear();

    this.itemTimer = 5;
    this.itemIndex = 0;
    this.itemKindNext = ITEM_ROTATION[0];

    this.playerChar = pChar;
    if (cChar) {
      this.cpuChar = cChar;
    } else {
      const others = CHAR_ORDER.filter((c) => c !== pChar);
      this.cpuChar = others[Math.floor(Math.random() * others.length)];
    }

    const spawnY = 3.2;
    this.player = new Fighter(this.playerChar, this.platforms, this);
    this.scene.add(this.player.group);
    this.player.resetForMatch(new THREE.Vector3(playerOnRight ? 6 : -6, spawnY, 0), playerOnRight ? -1 : 1);

    this.cpu = new Fighter(this.cpuChar, this.platforms, this);
    this.scene.add(this.cpu.group);
    this.cpu.resetForMatch(new THREE.Vector3(playerOnRight ? -6 : 6, spawnY, 0), playerOnRight ? 1 : -1);

    this.fighters = [this.player, this.cpu];
    this.emitSnapshot();
  }

  // --------------------------------------------------- public UI actions --

  public getPadState(): PadState {
    return this.pad.state;
  }

  public unlockAudio(): void {
    this.sound.unlock();
  }

  public toggleMute(): void {
    this.sound.toggleMute();
    this.emitSnapshot();
  }

  public toggleMode(): void {
    this.unlockAudio();
    this.gameMode = this.gameMode === 'arcade' ? 'single' : 'arcade';
    this.emitSnapshot();
  }

  public setSelectedStage(stageId: StageId): void {
    this.selectedStage = stageId;
    if (this.state === 'menu') {
      this.loadStage(stageId);
      this.createFighters(this.playerChar, this.cpuChar);
      this.emitSnapshot();
    }
  }

  public getSelectedStage(): StageId {
    return this.selectedStage;
  }

  public chooseFighter(cid: CharId): void {
    this.unlockAudio();
    if (this.gameMode === 'demo') {
      this.startDemo(cid);
    } else if (this.gameMode === 'arcade') {
      this.startArcade(cid);
    } else {
      const others = CHAR_ORDER.filter((c) => c !== cid);
      this.startMatch(cid, others[Math.floor(Math.random() * others.length)], this.selectedStage);
    }
  }

  public startDemo(pChar?: CharId): void {
    this.unlockAudio();
    const chosen = pChar ?? this.playerChar;
    this.playerChar = chosen;
    this.gameMode = 'demo';
    this.overVisible = false;
    this.demoStep = 0;
    this.demoCount = 0;
    this.demoFlashTimer = 0;
    this.demoFinished = false;
    this.loadStage('banana');
    const dummy = chosen === 'faba' ? 'banana' : 'faba';
    this.createFighters(chosen, dummy);
    this.player!.lives = 99;
    this.cpu!.lives = 99;
    this.player!.position.set(-2.5, 0, 0);
    this.cpu!.position.set(1.6, 0, 0);
    this.levelLabel = 'MODO DEMO · Controles';
    this.state = 'fight';
    this.versusTimer = 0;
    this.countdownTimer = 0;
    this.showBanner('¡ENTRENAMIENTO!', 1.0);
    this.emitSnapshot();
  }

  public skipDemoStep(): void {
    if (this.gameMode !== 'demo' || this.demoFinished) return;
    this.advanceDemoStep();
  }

  private advanceDemoStep(): void {
    this.demoFlashTimer = 0.65;
    this.demoCount = 0;
    this.demoStep += 1;
    if (this.demoStep >= DEMO_STEPS.length) {
      this.demoFinished = true;
      this.demoStep = DEMO_STEPS.length - 1;
      this.playSfx('go');
      this.showBanner('¡CONTROLES DOMINADOS!', 1.8);
    } else {
      this.playSfx('combo_ping');
      const next = DEMO_STEPS[this.demoStep];
      this.showBanner(`Paso ${this.demoStep + 1}: ${next.title}`, 1.1);
      if (next.event === 'final' && this.player) {
        this.player.finalReady = true;
        this.playSfx('final_charge');
        this.spawnChargeSpark(this.player.position.clone().add(new THREE.Vector3(0, 1.4, 0)), 0xffd940, 1.2);
      } else if (next.event === 'grab' && this.player && this.cpu) {
        this.cpu.position.set(this.player.position.x + this.player.facing * 1.4, 0, 0);
        this.cpu.velocity.set(0, 0, 0);
      }
    }
    this.emitSnapshot();
  }

  public onDemoEvent(attacker: FighterLike, event: DemoEvent): void {
    if (this.gameMode !== 'demo' || this.demoFinished || attacker !== this.player) return;
    const cur = DEMO_STEPS[this.demoStep];
    if (!cur || cur.event !== event) return;
    this.demoCount += 1;
    if (this.demoCount >= cur.target) {
      this.advanceDemoStep();
    } else {
      this.playSfx('combo_ping');
      this.emitSnapshot();
    }
  }

  public startMatch(pChar: CharId, cChar?: CharId, stageId?: StageId): void {
    const rival = cChar ?? CHAR_ORDER.filter((c) => c !== pChar)[Math.floor(Math.random() * 4)];
    const stage = stageId ?? rival;
    this.netRole = null;
    this.overVisible = false;
    this.loadStage(stage);
    this.createFighters(pChar, rival);
    this.aiFactor = 1.0;
    this.levelLabel = `${CHAR_NAMES[rival]} en ${STAGE_NAMES[stage]}`;
    this.state = 'fight';
    this.bossLevel = false;
    this.beginVersusCountdown(`${CHAR_NAMES[pChar]}\nVS\n${CHAR_NAMES[rival]}`, `en ${STAGE_NAMES[stage]}`);
    this.emitSnapshot();
  }

  // ---------------------------------------------------------- online --
  public startVersus(localChar: CharId, remoteChar: CharId, stageId: StageId, role: 'host' | 'guest'): void {
    this.unlockAudio();
    this.netRole = role;
    this.gameMode = 'versus';
    this.bossLevel = false;
    this.overVisible = false;
    this.remoteInput = { x: 0, y: 0, jump: false, attack: false, special: false, shield: false, grab: false };
    this.prevRemote = { jump: false, attack: false, special: false, shield: false, grab: false };
    this.netTargets = null;
    this.loadStage(stageId);
    // Host plays on the left, guest on the right, on both screens.
    this.createFighters(localChar, remoteChar, role === 'guest');
    this.levelLabel = role === 'host' ? '2 dispositivos · tú creaste la sala' : '2 dispositivos · sala unida';
    this.state = 'fight';
    const hostChar = role === 'host' ? localChar : remoteChar;
    const guestChar = role === 'host' ? remoteChar : localChar;
    this.beginVersusCountdown(
      `${CHAR_NAMES[hostChar]}\nVS\n${CHAR_NAMES[guestChar]}`,
      `en ${STAGE_NAMES[stageId]}`,
    );
    this.emitSnapshot();
  }

  public getNetRole(): 'host' | 'guest' | null {
    return this.netRole;
  }

  public setRemoteInput(input: NetInputState): void {
    this.remoteInput = input;
  }

  /** Current local controls as a plain state, for sending to the host. */
  public currentInputState(): NetInputState {
    this.padState = this.pad.state;
    let x = this.joyValue.x;
    let y = this.joyValue.y;
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      x = kx / len;
      y = ky / len;
    }
    if (Math.abs(this.padState.moveX) > 0.05 || Math.abs(this.padState.moveY) > 0.05) {
      x = this.padState.moveX;
      y = this.padState.moveY;
    }
    const ph = this.padState.held;
    return {
      x: clamp(x, -1, 1),
      y: clamp(y, -1, 1),
      jump: this.keys.has('Space') || this.touch.jump || ph.jump,
      attack: this.keys.has('KeyJ') || this.keys.has('KeyZ') || this.touch.attack || ph.attack,
      special: this.keys.has('KeyK') || this.keys.has('KeyX') || this.touch.special || ph.special,
      shield: this.keys.has('KeyL') || this.keys.has('ShiftLeft') || this.touch.shield || ph.shield,
      grab: this.keys.has('KeyU') || this.touch.grab || ph.grab,
    };
  }

  private fighterNetState(f: Fighter): NetFighterState {
    return {
      x: f.position.x, y: f.position.y, vx: f.velocity.x, vy: f.velocity.y,
      facing: f.facing, percent: f.percent, lives: f.lives,
      onGround: f.onGround, shielding: f.shielding, shieldHealth: f.shieldHealth,
      hitstun: f.hitstun, dead: f.dead, finalReady: f.finalReady,
      respawnTimer: f.respawnTimer, heldItem: f.heldItem, starTimer: f.starTimer,
    };
  }

  public serializeNetState(): NetMatchState | null {
    if (!this.player || !this.cpu || this.netRole !== 'host') return null;
    return {
      host: this.fighterNetState(this.player),
      guest: this.fighterNetState(this.cpu),
      banner: this.banner,
      state: this.state,
      overTitle: this.overTitle,
      overSubtitle: this.overSubtitle,
      versusTitle: this.versusTitle,
      versusSub: this.versusSub,
      versus: this.state === 'fight' && this.versusTimer > 0,
    };
  }

  public applyNetState(s: NetMatchState): void {
    if (this.netRole !== 'guest') return;
    this.netTargets = { host: s.host, guest: s.guest };
    this.banner = s.banner;
    this.versusTitle = s.versusTitle;
    this.versusSub = s.versusSub;
    if (s.versus) this.versusTimer = Math.max(this.versusTimer, 0.2);
    else this.versusTimer = 0;
    if (s.state === 'over' && this.state !== 'over') {
      this.state = 'over';
      this.overTitle = s.overTitle;
      this.overSubtitle = s.overSubtitle;
      this.overPrimaryText = 'Revancha';
      this.overSecondaryText = 'Salir de la sala';
      this.overVisible = true;
    }
    this.emitSnapshot();
  }

  /** Guest-side smoothing towards the host's authoritative positions. */
  private mirrorNetTargets(delta: number): void {
    if (!this.netTargets || !this.player || !this.cpu) return;
    const apply = (f: Fighter, t: NetFighterState) => {
      const k = Math.min(1, delta * 18);
      const dist = Math.hypot(t.x - f.position.x, t.y - f.position.y);
      if (dist > 4) {
        f.position.set(t.x, t.y, 0);
      } else {
        f.position.x += (t.x - f.position.x) * k;
        f.position.y += (t.y - f.position.y) * k;
      }
      f.velocity.set(t.vx, t.vy, 0);
      f.facing = t.facing;
      f.facingDir.set(t.facing, 0, 0);
      f.percent = t.percent;
      f.lives = t.lives;
      f.onGround = t.onGround;
      f.shielding = t.shielding;
      f.shieldHealth = t.shieldHealth;
      f.hitstun = t.hitstun;
      f.dead = t.dead;
      f.finalReady = t.finalReady;
      f.respawnTimer = t.respawnTimer;
      f.heldItem = (t.heldItem as '' | 'bat' | 'bomb') || '';
      f.starTimer = t.starTimer;
      f.group.visible = !t.dead && t.respawnTimer <= 0;
    };
    apply(this.cpu, this.netTargets.host);
    apply(this.player, this.netTargets.guest);
  }


  public startArcade(pChar: CharId): void {
    this.playerChar = pChar;
    this.gameMode = 'arcade';
    this.arcadeOrder = CHAR_ORDER.filter((c) => c !== pChar);
    this.arcadeLevel = 0;
    this.bossLevel = false;
    this.startArcadeLevel();
  }

  private startArcadeLevel(): void {
    this.overVisible = false;
    if (this.bossLevel) {
      this.loadStage('papita');
      this.createFighters(this.playerChar, 'papita');
      this.cpu!.setGoldenBoss();
      this.cpu!.lives = 5;
      this.aiFactor = 1.38;
      this.levelLabel = 'JEFE FINAL: Super Papita Dorado en la mansión';
      this.state = 'fight';
      this.beginVersusCountdown(
        `${CHAR_NAMES[this.playerChar]}\nVS\n¡SUPER PAPITA DORADO!`,
        'Jefe final en la mansión · 5 vidas',
      );
      this.emitSnapshot();
      return;
    }
    const rival = this.arcadeOrder[this.arcadeLevel];
    this.loadStage(rival);
    this.createFighters(this.playerChar, rival);
    this.aiFactor = 0.72 + this.arcadeLevel * 0.22;
    this.levelLabel = `Nivel ${this.arcadeLevel + 1}/${this.arcadeOrder.length + 1}: ${CHAR_NAMES[rival]} en ${STAGE_NAMES[rival]}`;
    this.state = 'fight';
    this.beginVersusCountdown(
      `NIVEL ${this.arcadeLevel + 1}\n${CHAR_NAMES[this.playerChar]} VS ${CHAR_NAMES[rival]}`,
      `en ${STAGE_NAMES[rival]}`,
    );
    this.emitSnapshot();
  }

  public startExtraColinas(pChar?: CharId): void {
    this.unlockAudio();
    const chosen = pChar ?? this.playerChar;
    this.playerChar = chosen;
    this.gameMode = 'single';
    this.bossLevel = false;
    this.overVisible = false;
    this.loadStage('colinas');
    const others = CHAR_ORDER.filter((c) => c !== chosen);
    const rival = others[Math.floor(Math.random() * others.length)];
    this.createFighters(chosen, rival);
    this.aiFactor = 1.15;
    this.levelLabel = 'EXTRA: Colinas de la Patrulla';
    this.state = 'fight';
    this.beginVersusCountdown(
      `${CHAR_NAMES[chosen]}\nVS\n${CHAR_NAMES[rival]}`,
      'en Colinas de la Patrulla',
    );
    this.emitSnapshot();
  }

  public onOverPrimary(): void {
    this.unlockAudio();
    switch (this.overAction) {
      case 'next_level':
        this.arcadeLevel += 1;
        this.startArcadeLevel();
        break;
      case 'boss_level':
        this.bossLevel = true;
        this.startArcadeLevel();
        break;
      case 'retry_level':
        this.startArcadeLevel();
        break;
      case 'arcade_again':
        this.startArcade(this.playerChar);
        break;
      case 'extra_level':
        this.startExtraColinas(this.playerChar);
        break;
      default:
        this.startMatch(this.playerChar, this.cpuChar);
    }
  }

  public backToMenu(): void {
    this.netRole = null;
    this.netTargets = null;
    this.overVisible = false;
    this.versusTimer = 0;
    this.countdownTimer = 0;
    this.banner = '';
    this.levelLabel = '';
    if (this.gameMode === 'demo' || this.gameMode === 'versus') this.gameMode = 'arcade';
    this.loadStage('banana');
    this.createFighters(this.playerChar, 'faba');
    this.state = 'menu';
    this.emitSnapshot();
  }

  public resetCamera(): void {
    this.camYaw = 0;
    this.camPitch = 0.18;
    this.camZoom = 1.0;
  }

  public setJoystick(x: number, y: number): void {
    this.joyValue.x = x;
    this.joyValue.y = y;
  }

  /** Drop every held input. Called when the page loses focus/visibility
   *  so a missed pointerup/keyup can never leave a direction stuck. */
  public resetAllInput(): void {
    this.keys.clear();
    this.touch = { jump: false, attack: false, special: false, shield: false, grab: false };
    this.joyValue = { x: 0, y: 0 };
    this.camDragging = false;
  }

  public setTouchButton(key: 'jump' | 'attack' | 'special' | 'shield' | 'grab', pressed: boolean): void {
    if (pressed) this.unlockAudio();
    this.touch[key] = pressed;
  }

  private beginVersusCountdown(title: string, sub: string): void {
    this.versusTitle = title;
    this.versusSub = sub;
    this.versusTimer = 1.35;
    this.countdownTimer = 0;
    this.countdownLast = 4;
  }

  // ------------------------------------------------------------- events --

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.unlockAudio();
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);
    if (e.code === 'KeyC' && !e.repeat) {
      this.resetCamera();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleWheel = (e: WheelEvent): void => {
    const factor = e.deltaY < 0 ? 0.92 : 1.09;
    this.camZoom = clamp(this.camZoom * factor, 0.55, 1.6);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.unlockAudio();
    if (e.target !== this.renderer.domElement) return;
    this.camDragging = true;
    this.camLastX = e.clientX;
    this.camLastY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.camDragging) return;
    const dx = e.clientX - this.camLastX;
    const dy = e.clientY - this.camLastY;
    this.camLastX = e.clientX;
    this.camLastY = e.clientY;
    this.camYaw = clamp(this.camYaw - dx * 0.0022, -0.35, 0.35);
    this.camPitch = clamp(this.camPitch + dy * 0.004, -0.12, 0.75);
  };

  private handlePointerUp = (): void => {
    this.camDragging = false;
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: true });
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  private handleBlur = (): void => {
    this.resetAllInput();
  };

  private handleVisibility = (): void => {
    if (document.hidden) this.resetAllInput();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.pad.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  // --------------------------------------------------------------- loop --

  private loop = (now: number): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.padState = this.pad.state;
    if (this.padState.anyActivity) this.unlockAudio();

    // 60 Hz fixed physics step
    this.accumulator += dt;
    const fixed = 1 / 60;
    while (this.accumulator >= fixed) {
      this.fixedUpdate(fixed);
      this.accumulator -= fixed;
    }

    // Visual-only ambient stage animations
    const ambT = now * 0.001;
    if (this.stage) {
      for (const cloud of this.stage.clouds) {
        cloud.position.x += dt * 0.38;
        if (cloud.position.x > 30) cloud.position.x = -30;
      }
      for (const strip of this.stage.riverStrips) {
        strip.position.z += dt * 3.4;
        if (strip.position.z > 13) strip.position.z -= 26;
      }
      for (const sw of this.stage.swayObjects) {
        sw.obj.rotation.z = sw.baseRotZ + Math.sin(ambT * sw.speed + sw.phase) * sw.amp;
      }
      for (const cb of this.stage.crowdBouncers) {
        cb.obj.position.y = cb.baseY + Math.abs(Math.sin(ambT * cb.speed + cb.phase)) * cb.amp;
      }
      for (const bn of this.stage.banners) {
        bn.obj.rotation.z = bn.baseRotZ + Math.sin(ambT * bn.speed + bn.phase) * bn.amp;
        bn.obj.rotation.y = Math.cos(ambT * bn.speed * 0.7 + bn.phase) * 0.22;
      }
      for (const sp of this.stage.steamPuffs) {
        const cycle = (ambT * sp.speed * 0.4 + sp.phase) % 1;
        sp.obj.position.y = sp.baseY + cycle * sp.amp;
        sp.obj.position.x = sp.baseX + Math.sin(ambT * 1.4 + sp.phase) * 0.35;
        const s = 0.75 + Math.sin(cycle * Math.PI) * 0.85;
        sp.obj.scale.set(s * 1.15, s * 0.75, s * 0.9);
      }
      for (const bb of this.stage.bubbles) {
        const pop = Math.abs(Math.sin(ambT * bb.speed + bb.phase));
        bb.obj.position.y = bb.baseY + pop * bb.amp;
        const s = 0.4 + pop * 0.9;
        bb.obj.scale.set(s, s * 0.6, s);
      }
      for (const cf of this.stage.candleFlames) {
        const flicker = 0.86 + Math.sin(ambT * cf.speed + cf.phase) * cf.amp;
        cf.obj.scale.set(0.9 * flicker, 1.2 * flicker, 0.9 * flicker);
      }
      for (const fm of this.stage.floatingMotes) {
        fm.obj.position.y = fm.baseY + Math.sin(ambT * fm.speed + fm.phase) * fm.amp;
        fm.obj.position.x = fm.baseX + Math.cos(ambT * fm.speed * 0.65 + fm.phase) * (fm.amp * 0.6);
      }
      for (let i = 0; i < this.stage.sunbeams.length; i++) {
        const beam = this.stage.sunbeams[i];
        const bmat = beam.material as THREE.MeshBasicMaterial;
        bmat.opacity = 0.065 + Math.sin(ambT * 0.75 + i * 1.8) * 0.022;
      }
    }
    this.screenFlash = Math.max(0, this.screenFlash - dt * 2.8);

    // Scheduled respawns
    const nowMs = performance.now();
    for (const f of this.fighters) {
      if (f.respawnAtMs !== null && nowMs >= f.respawnAtMs) {
        f.respawnAtMs = null;
        if (!f.dead) {
          const isPlayer = f === this.player;
          f.respawn(new THREE.Vector3(isPlayer ? -6 : 6, 7.5, 0));
          f.facingDir.set(isPlayer ? 1 : -1, 0, 0);
          f.facing = isPlayer ? 1 : -1;
        }
      }
    }

    this.snapshotTimer += dt;
    if (this.snapshotTimer >= 0.06) {
      this.snapshotTimer = 0;
      this.emitSnapshot();
    }

    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this.loop);
  };

  private fixedUpdate(delta: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= delta;
      if (this.bannerTimer <= 0) {
        this.banner = '';
        this.emitSnapshot();
      }
    }
    if (this.demoFlashTimer > 0) {
      this.demoFlashTimer = Math.max(0, this.demoFlashTimer - delta);
    }

    if (this.state !== 'fight' || !this.player || !this.cpu) {
      if (this.player) this.player.animate(delta);
      if (this.cpu) this.cpu.animate(delta);
      this.updateCamera(delta);
      return;
    }

    if (this.slowmoTimer > 0) {
      this.slowmoTimer -= delta;
      this.timeFactor += (0.3 - this.timeFactor) * Math.min(1, delta * 18);
    } else {
      this.timeFactor += (1.0 - this.timeFactor) * Math.min(1, delta * 6);
    }
    const fdelta = delta * this.timeFactor;

    if (this.versusTimer > 0 || this.countdownTimer > 0) {
      if (this.versusTimer > 0) {
        this.versusTimer -= delta;
        if (this.versusTimer <= 0) {
          this.countdownTimer = 1.65;
          this.countdownLast = 4;
          this.emitSnapshot();
        }
      } else {
        this.countdownTimer -= delta;
        const n = Math.ceil(this.countdownTimer / 0.55);
        if (n !== this.countdownLast && n >= 1) {
          this.countdownLast = n;
          this.showBanner(String(n), 0.55);
          this.playSfx('count');
        }
        if (this.countdownTimer <= 0) {
          this.showBanner('¡A LUCHAR!', 0.9);
          this.playSfx('go');
        }
      }
      this.player.animate(delta);
      this.cpu.animate(delta);
      this.updateCamera(delta);
      return;
    }

    if (this.netRole === 'guest') {
      // Host simulates; we only mirror its state and animate locally.
      this.mirrorNetTargets(delta);
      this.player.animate(delta);
      this.cpu.animate(delta);
      this.updateCamera(delta);
      return;
    }

    const input = this.readPlayerInput();
    if (input.attack && this.player.heldItem !== '' && !this.player.grabbing) {
      this.useHeldItem(this.player, this.cpu);
      input.attack = false;
      input.extra.attackHeld = false;
    }
    this.player.step(fdelta, input.move, input.jump, input.attack, input.special, this.cpu, input.extra);

    if (this.netRole === 'host') {
      const r = this.remoteInput;
      const grabPressed = r.grab && !this.prevRemote.grab;
      const attackPressed = r.attack && !this.prevRemote.attack;
      if (attackPressed && this.cpu.heldItem !== '' && !this.cpu.grabbing) {
        this.useHeldItem(this.cpu, this.player);
      }
      this.cpu.step(
        fdelta,
        new THREE.Vector3(clamp(r.x, -1, 1), 0, 0),
        r.jump && !this.prevRemote.jump,
        attackPressed && !grabPressed && this.cpu.heldItem === '',
        r.special && !this.prevRemote.special,
        this.player,
        {
          shieldHeld: r.shield,
          shieldPressed: r.shield && !this.prevRemote.shield,
          attackHeld: r.attack && !r.shield,
          grabPressed,
          specialUp: r.y < -0.42,
          dropThrough: r.y > 0.62,
          jumpHeld: r.jump,
          fastFall: r.y > 0.55,
          diX: clamp(r.x, -1, 1),
          diY: clamp(r.y, -1, 1),
        },
      );
      this.prevRemote = { jump: r.jump, attack: r.attack, special: r.special, shield: r.shield, grab: r.grab };
    } else {
      this.updateAi(fdelta);
      if (this.aiAttack && this.cpu.heldItem !== '' && !this.cpu.grabbing) {
        this.useHeldItem(this.cpu, this.player);
        this.aiAttack = false;
        this.aiAttackHeld = false;
      }
      this.cpu.step(fdelta, this.aiMove, this.aiJump, this.aiAttack, this.aiSpecial, this.player, {
        shieldHeld: this.aiShieldHeld,
        shieldPressed: this.aiShieldPressed,
        attackHeld: this.aiAttackHeld,
        grabPressed: this.aiGrab,
        specialUp: this.aiSpecialUp,
        dropThrough: false,
        jumpHeld: this.aiJump,
        fastFall: false,
      });
    }

    this.separateFighters();
    this.updateItems(fdelta);
    this.updateStageHazards(fdelta);
    this.updateHeldVisuals();
    this.updateRespawnPlatforms();
    this.updateFinals(fdelta);

    this.aiJump = false;
    this.aiAttack = false;
    this.aiSpecial = false;
    this.aiShieldPressed = false;
    this.aiGrab = false;
    this.aiSpecialUp = false;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.step(fdelta)) {
        this.scene.remove(p.group);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.trails.length - 1; i >= 0; i--) {
      const tr = this.trails[i];
      tr.life -= delta;
      const k = clamp(tr.life / tr.maxLife, 0, 1);
      tr.node.scale.setScalar(tr.size * k);
      (tr.node.material as THREE.MeshBasicMaterial).opacity = 0.4 * k;
      if (tr.life <= 0) {
        this.scene.remove(tr.node);
        (tr.node.material as THREE.Material).dispose();
        this.trails.splice(i, 1);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= delta;
      s.node.scale.setScalar(1 + (0.28 - s.life) * 6);
      if (s.life <= 0) {
        this.scene.remove(s.node);
        (s.node.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= delta;
      pt.vel.y += pt.gravity * delta;
      pt.mesh.position.addScaledVector(pt.vel, delta);
      const k = clamp(pt.life / pt.maxLife, 0, 1);
      pt.mesh.scale.setScalar(pt.baseScale * k);
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }

    this.checkRiver(this.player);
    this.checkRiver(this.cpu);
    this.checkBlastZones(this.player);
    this.checkBlastZones(this.cpu);
    this.updateCamera(delta);
  }

  private readPlayerInput() {
    this.padState = this.pad.state;
    let sx = this.joyValue.x;
    let sy = this.joyValue.y;

    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      sx = kx / len;
      sy = ky / len;
    }

    // Mando físico con asignación configurable (ver pad.ts): stick
    // izquierdo/cruceta mueven, botones/gatillos/teclas según asignación.
    const ph = this.padState.held;
    const gpJump = ph.jump;
    const gpAttack = ph.attack;
    const gpSpecial = ph.special;
    const gpShield = ph.shield;
    const gpGrab = ph.grab;
    if (Math.abs(this.padState.moveX) > 0.05 || Math.abs(this.padState.moveY) > 0.05) {
      sx = this.padState.moveX;
      sy = this.padState.moveY;
    }

    const jumpNow = this.keys.has('Space') || this.touch.jump || gpJump;
    const attackNow = this.keys.has('KeyJ') || this.keys.has('KeyZ') || this.touch.attack || gpAttack;
    const specialNow = this.keys.has('KeyK') || this.keys.has('KeyX') || this.touch.special || gpSpecial;
    const shieldNow =
      this.keys.has('KeyL') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.shield || gpShield;
    const touchGrabPressed = this.touch.grab && !this.prevGrab;
    const grabNow = this.keys.has('KeyU') || gpGrab || touchGrabPressed || (shieldNow && attackNow && !this.prevAttack);
    const attackPressed = attackNow && !this.prevAttack;

    const result = {
      move: new THREE.Vector3(clamp(sx, -1, 1), 0, 0),
      jump: jumpNow && !this.prevJump,
      attack: attackPressed && !grabNow,
      special: specialNow && !this.prevSpecial,
      extra: {
        shieldHeld: shieldNow,
        shieldPressed: shieldNow && !this.prevShield,
        attackHeld: attackNow && !shieldNow,
        grabPressed: grabNow,
        specialUp: sy < -0.42,
        dropThrough: sy > 0.62,
        jumpHeld: jumpNow,
        fastFall: sy > 0.55,
        diX: clamp(sx, -1, 1),
        diY: clamp(sy, -1, 1),
      },
    };
    this.prevJump = jumpNow;
    this.prevAttack = attackNow;
    this.prevSpecial = specialNow;
    this.prevShield = shieldNow;
    this.prevGrab = this.touch.grab;
    return result;
  }

  private updateAi(delta: number): void {
    const cpu = this.cpu!;
    const player = this.player!;

    // In Demo / Tutorial mode, keep the rival as a calm training dummy
    if (this.gameMode === 'demo') {
      this.aiMove.set(0, 0, 0);
      this.aiJump = false;
      this.aiAttack = false;
      this.aiSpecial = false;
      this.aiShieldHeld = false;
      this.aiShieldPressed = false;
      this.aiAttackHeld = false;
      this.aiGrab = false;
      this.aiSpecialUp = false;
      // Gently pull dummy back onto the stage if knocked away
      if (Math.abs(cpu.position.x) > 10.5 || cpu.position.y < -2.2) {
        cpu.position.set(2.2, 0.2, 0);
        cpu.velocity.set(0, 0, 0);
        cpu.hitstun = 0;
        cpu.percent = Math.min(cpu.percent, 40);
      }
      // Face the player nicely
      if (Math.abs(player.position.x - cpu.position.x) > 0.2) {
        cpu.facing = player.position.x >= cpu.position.x ? 1 : -1;
        cpu.facingDir.set(cpu.facing, 0, 0);
      }
      return;
    }

    if (this.aiHoldAttack > 0) {
      this.aiHoldAttack -= delta;
      this.aiAttackHeld = this.aiHoldAttack > 0;
    } else {
      this.aiAttackHeld = false;
    }
    if (this.aiShieldTime > 0) {
      this.aiShieldTime -= delta;
      this.aiShieldHeld = this.aiShieldTime > 0;
    } else {
      this.aiShieldHeld = false;
    }
    this.aiTimer -= delta;
    if (this.aiTimer > 0 || cpu.respawnTimer > 0) return;
    this.aiTimer = 0.16 / this.aiFactor;

    const toPlayer = player.position.clone().sub(cpu.position);
    const dy = toPlayer.y;
    toPlayer.y = 0;
    const dist = toPlayer.length();
    const radial = Math.hypot(cpu.position.x, cpu.position.z);
    const stageHalf = Math.max(...this.platforms.map((p) => Math.abs(p.centerX) + p.radius));
    const offstage = Math.abs(cpu.position.x) > stageHalf + 0.4 || cpu.position.y < -1.5;

    if (cpu.finalReady && dist < 8.5 && cpu.onGround) {
      this.aiSpecial = true;
      return;
    }
    if (offstage) {
      const toCenter = new THREE.Vector3(-cpu.position.x, 0, 0);
      this.aiMove = toCenter.length() > 0.1 ? toCenter.normalize() : new THREE.Vector3();
      const fumble = cpu.percent >= 130 && Math.random() < 0.45;
      if (cpu.velocity.y < 0.5 && cpu.jumpsLeft > 0 && !fumble) {
        this.aiJump = true;
      } else if (cpu.velocity.y < -1.0 && cpu.jumpsLeft <= 0 && !cpu.recoveryUsed && !fumble) {
        this.aiSpecial = true;
        this.aiSpecialUp = true;
      }
      return;
    }

    const playerThreat = dist < 3.0 && (player.windup > 0 || player.charging || player.rollTimer > 0);
    const shieldChance = 0.72 * this.aiFactor * (cpu.percent >= 110 ? 0.4 : 1.0);
    if (playerThreat && cpu.onGround && Math.random() < shieldChance) {
      if (Math.random() < 0.3) {
        this.aiMove.set(Math.random() < 0.5 ? -1 : 1, 0, 0);
        this.aiShieldPressed = true;
        this.aiShieldHeld = true;
        this.aiShieldTime = 0.12;
      } else {
        this.aiShieldHeld = true;
        this.aiShieldTime = 0.35 + Math.random() * 0.45;
        this.aiMove.set(0, 0, 0);
      }
      return;
    }

    for (const it of this.items) {
      const toItem = it.node.position.clone().sub(cpu.position);
      toItem.y = 0;
      if (
        toItem.length() < 6.5 &&
        (['smash_ball', 'bat', 'bomb', 'star', 'crate'].includes(it.kind) || cpu.percent > 45)
      ) {
        this.aiMove = toItem.length() > 0.05 ? toItem.normalize() : new THREE.Vector3();
        if ((it.kind === 'smash_ball' || it.kind === 'crate') && toItem.length() < 2.1 && Math.random() < 0.85) {
          this.aiAttack = true;
          this.aiAttackHeld = true;
          this.aiHoldAttack = 0.08;
        }
        return;
      }
    }

    if (dist > 1.55) {
      this.aiMove = toPlayer.length() > 0.05 ? toPlayer.normalize() : new THREE.Vector3();
      if (Math.abs(cpu.position.x) > stageHalf - 1.2 && Math.abs(player.position.x) > stageHalf) {
        this.aiMove.set(-Math.sign(cpu.position.x || 1), 0, 0);
      }
      if (dist < 4.2 && cpu.onGround && Math.random() < (player.percent > 70 ? 0.16 : 0.05)) {
        this.aiAttack = true;
        this.aiAttackHeld = true;
        this.aiHoldAttack = 0.45 + Math.random() * 0.5;
        this.aiMove.set(0, 0, 0);
      }
    } else {
      this.aiMove.set(0, 0, 0);
      if (dist > 0.05) {
        cpu.facingDir.set(Math.sign(toPlayer.x), 0, 0);
        cpu.facing = cpu.facingDir.x;
      }
      const roll = Math.random();
      if (player.shielding && roll < 0.55) {
        this.aiGrab = true;
      } else if (roll < 0.68 * this.aiFactor) {
        this.aiAttack = true;
        this.aiAttackHeld = true;
        this.aiHoldAttack = 0.08;
      }
    }

    if (dy > 1.8 && dist < 3.4 && cpu.onGround && Math.random() < 0.8) this.aiJump = true;
    else if (!cpu.onGround && dy > 2.6 && cpu.jumpsLeft > 0 && Math.random() < 0.5) this.aiJump = true;

    if (dist > 3.2 && dist < 9.0 && Math.abs(dy) < 2.2 && Math.random() < 0.4 * this.aiFactor) {
      this.aiSpecial = true;
    }
    if (Math.random() < 0.04) this.aiJump = true;
  }

  private separateFighters(): void {
    const p = this.player!;
    const c = this.cpu!;
    if (p.respawnTimer > 0 || c.respawnTimer > 0) return;
    const dx = c.position.x - p.position.x;
    const dy = c.position.y - p.position.y;
    if (Math.abs(dy) > 1.6) return;
    const dist = Math.abs(dx);
    const minDist = 1.05;
    if (dist >= minDist) return;
    const axis = dx >= 0 ? 1 : -1;
    const push = (minDist - dist) * 0.5;
    p.position.x -= axis * push;
    c.position.x += axis * push;
    if (p.velocity.x * -axis < 0) p.velocity.x = 0;
    if (c.velocity.x * axis < 0) c.velocity.x = 0;
  }

  private checkRiver(f: Fighter): void {
    if (f.respawnTimer > 0 || f.dead) return;
    const fell =
      this.currentStage === 'banana'
        ? Math.abs(f.position.x) < 3.6 && Math.abs(f.position.z) < 11 && f.position.y < -1.1
        : Math.abs(f.position.x) < 14.5 && f.position.y < -2.6;
    if (fell && f.percent >= 160) return;
    if (fell) {
      f.percent = Math.min(999, f.percent + 6);
      const side = f.position.x >= 0 ? 1 : -1;
      f.position.set(side * 4.6, 2.2, 0);
      f.velocity.set(side * 2, 7, 0);
      f.hitstun = 0.25;
      f.invuln = Math.max(f.invuln, 0.8);
      f.jumpsLeft = 2;
      f.recoveryUsed = false;
      this.spawnHitSpark(new THREE.Vector3(0, -0.6, 0), 0x66bfff);
      this.showBannerText(
        this.currentStage === 'banana'
          ? '¡AL RÍO! +6%'
          : this.currentStage === 'playa'
            ? '¡AL AGUA! +6%'
            : this.currentStage === 'colinas' || this.currentStage === 'colina'
              ? '¡RESCATE! +6%'
              : '¡DE VUELTA! +6%',
        0.8,
      );
    }
  }

  private checkBlastZones(f: Fighter): void {
    if (this.state !== 'fight' || f.respawnTimer > 0 || f.dead) return;
    const out = Math.abs(f.position.x) > BLAST_RADIUS || f.position.y < BLAST_Y_LOW || f.position.y > BLAST_Y_HIGH;
    if (!out) return;
    if (this.gameMode === 'demo') {
      // Keep demo flowing endlessly without game over
      f.respawn(new THREE.Vector3(f === this.player ? -2.5 : 2.5, 4.5, 0));
      f.percent = 0;
      this.showBanner('¡Reaparición!', 0.7);
      return;
    }
    f.lives -= 1;
    const clamped = new THREE.Vector3(
      clamp(f.position.x, -15, 15),
      clamp(f.position.y, -6, 13),
      0,
    );
    this.spawnKoBurst(clamped, f.accent);
    this.playSfx('ko_boom');
    this.shake = Math.max(this.shake, 0.72);
    this.shakeDir.set(Math.sign(f.position.x) || 1, f.position.y > 10 ? 1 : 0).normalize();
    this.screenFlash = Math.max(this.screenFlash, 0.75);
    this.zoomPulse = Math.max(this.zoomPulse, 0.085);
    this.slowmoTimer = f.lives <= 1 ? 0.95 : 0.58;
    if (f.lives <= 0) {
      this.showBanner('¡K.O.!', 1.4);
      f.dead = true;
      f.group.visible = false;
      this.endMatch(f === this.player ? this.cpu! : this.player!);
    } else {
      f.respawnTimer = 1.1;
      f.velocity.set(0, 0, 0);
      f.respawnAtMs = performance.now() + 1100;
      this.showBanner(`¡K.O.! ${f.displayName} pierde una vida`, 1.3);
    }
    this.emitSnapshot();
  }

  private endMatch(winner: Fighter): void {
    this.state = 'over';
    this.banner = '';
    if (this.gameMode === 'arcade' && this.arcadeOrder.length > 0) {
      if (winner === this.player && this.bossLevel) {
        this.colinasUnlocked = true;
        try {
          localStorage.setItem('sps_colinas_unlocked', '1');
        } catch {
          // ignore storage failure
        }
        this.overTitle = `¡CAMPEÓN: ${this.player.displayName.toUpperCase()}!`;
        this.overSubtitle = '¡Has vencido al Super Papita Dorado y desbloqueado Colinas de la Patrulla!';
        this.overPrimaryText = '¡Ir a Colinas de la Patrulla!';
        this.overAction = 'extra_level';
      } else if (winner === this.player && this.arcadeLevel >= this.arcadeOrder.length - 1) {
        this.overTitle = '¡ÚLTIMO NIVEL SUPERADO!';
        this.overSubtitle = 'Queda el jefe final: Super Papita Dorado en la mansión.';
        this.overPrimaryText = '¡A por el jefe!';
        this.overAction = 'boss_level';
      } else if (winner === this.player) {
        const nextRival = this.arcadeOrder[this.arcadeLevel + 1];
        this.overTitle = `¡NIVEL ${this.arcadeLevel + 1} SUPERADO!`;
        this.overSubtitle = `Siguiente: ${CHAR_NAMES[nextRival]} en ${STAGE_NAMES[nextRival]}`;
        this.overPrimaryText = 'Siguiente nivel';
        this.overAction = 'next_level';
      } else {
        this.overTitle = `¡GANA ${this.cpu!.displayName.toUpperCase()}!`;
        this.overSubtitle = this.bossLevel
          ? 'Jefe final en la mansión. ¡A reintentarlo!'
          : `Nivel ${this.arcadeLevel + 1}: ${CHAR_NAMES[this.cpuChar]} en ${STAGE_NAMES[this.cpuChar]}. ¡A reintentarlo!`;
        this.overPrimaryText = 'Reintentar nivel';
        this.overAction = 'retry_level';
      }
      this.overSecondaryText = 'Cambiar luchador';
    } else if (this.gameMode === 'versus') {
      this.overTitle = `¡GANA ${winner.displayName.toUpperCase()}!`;
      this.overSubtitle = winner === this.player ? '¡Has ganado en tu dispositivo!' : 'El otro dispositivo gana esta vez.';
      this.overPrimaryText = 'Revancha';
      this.overAction = 'rematch';
      this.overSecondaryText = 'Salir de la sala';
    } else {
      this.overTitle = `¡GANA ${winner.displayName.toUpperCase()}!`;
      this.overSubtitle = '';
      this.overPrimaryText = 'Revancha';
      this.overAction = 'rematch';
      this.overSecondaryText = 'Cambiar luchador';
    }
    this.overVisible = true;
    this.emitSnapshot();
  }

  // -------------------------------------------------------------- items --

  private makeItemVisual(kind: ItemKind): THREE.Group {
    const g = new THREE.Group();
    const addMesh = (
      geo: THREE.BufferGeometry,
      color: number,
      pos: [number, number, number] = [0, 0, 0],
      rot: [number, number, number] = [0, 0, 0],
      scl: [number, number, number] = [1, 1, 1],
      basic = false,
    ) => {
      const mat = basic
        ? new THREE.MeshBasicMaterial({ color })
        : new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rot[0], rot[1], rot[2]);
      m.scale.set(scl[0], scl[1], scl[2]);
      g.add(m);
    };

    switch (kind) {
      case 'smash_ball':
        addMesh(new THREE.SphereGeometry(0.62, 16, 12), 0x4dccff, [0, 0, 0], [0, 0, 0], [1, 1, 1], true);
        addMesh(new THREE.BoxGeometry(0.2, 1.3, 0.2), 0x0d0d1a);
        addMesh(new THREE.BoxGeometry(1.3, 0.2, 0.2), 0x0d0d1a);
        break;
      case 'bat':
        addMesh(new THREE.CylinderGeometry(0.3, 0.36, 1.7, 12), 0xebad57, [0, 0.45, 0], [0, 0, 0.5]);
        addMesh(new THREE.SphereGeometry(0.38, 12, 8), 0xfac76b, [-0.42, 1.18, 0]);
        addMesh(new THREE.CylinderGeometry(0.11, 0.13, 0.7, 10), 0x8c5c2e, [0.42, -0.35, 0], [0, 0, 0.5]);
        break;
      case 'bomb':
        addMesh(new THREE.SphereGeometry(0.55, 14, 10), 0x1f1f2e);
        addMesh(new THREE.SphereGeometry(0.18, 8, 6), 0xbfd9ff, [-0.2, 0.22, 0.45]);
        addMesh(new THREE.CylinderGeometry(0.16, 0.2, 0.3, 10), 0x737380, [0, 0.58, 0]);
        addMesh(new THREE.SphereGeometry(0.16, 8, 6), 0xffbf33, [0.18, 0.88, 0], [0, 0, 0], [1, 1, 1], true);
        break;
      case 'star':
        for (const rot of [0, Math.PI / 2.5, -Math.PI / 2.5]) {
          addMesh(new THREE.BoxGeometry(0.34, 1.35, 0.3), 0xffd933, [0, 0, 0], [0, 0, rot], [1, 1, 1], true);
        }
        for (const ex of [-0.14, 0.14]) {
          addMesh(new THREE.SphereGeometry(0.07, 8, 6), 0x1a140d, [ex, 0.12, 0.18]);
        }
        break;
      case 'heart':
        addMesh(new THREE.SphereGeometry(0.42, 12, 8), 0xf2334d, [-0.28, 0.22, 0]);
        addMesh(new THREE.SphereGeometry(0.42, 12, 8), 0xf2334d, [0.28, 0.22, 0]);
        addMesh(new THREE.BoxGeometry(0.78, 0.78, 0.55), 0xf2334d, [0, -0.18, 0], [0, 0, Math.PI / 4]);
        break;
      case 'crate':
        addMesh(new THREE.BoxGeometry(1.25, 1.25, 1.25), 0xb8854d);
        addMesh(new THREE.BoxGeometry(1.35, 0.22, 1.35), 0x8c6133, [0, 0.52, 0]);
        addMesh(new THREE.BoxGeometry(1.35, 0.22, 1.35), 0x8c6133, [0, -0.52, 0]);
        addMesh(new THREE.BoxGeometry(0.22, 1.3, 0.1), 0x8c6133, [0, 0, 0.64], [0, 0, 0.7]);
        addMesh(new THREE.BoxGeometry(0.22, 1.3, 0.1), 0x8c6133, [0, 0, 0.64], [0, 0, -0.7]);
        break;
      default:
        addMesh(new THREE.SphereGeometry(0.42, 12, 8), 0xe62924, [0, 0, 0], [0, 0, 0], [1, 0.92, 1]);
        addMesh(new THREE.BoxGeometry(0.09, 0.34, 0.09), 0x66401f, [0, 0.48, 0], [0, 0, 0.25]);
        addMesh(new THREE.SphereGeometry(0.2, 8, 6), 0x4dbf4d, [0.22, 0.58, 0], [0, 0, 0], [1.3, 0.45, 0.7]);
    }
    return g;
  }

  private spawnItem(kind: ItemKind, atPos?: THREE.Vector3): void {
    const node = this.makeItemVisual(kind);
    if (atPos) node.position.copy(atPos);
    else node.position.set((Math.random() - 0.5) * 18, 8.5, 0);
    const lbl = createLabelSprite(ITEM_NAMES[kind], '#ffeb73', 'rgba(26,20,51,0.92)', 2.8, 0.62, 58);
    lbl.position.set(0, 1.3, 0);
    node.add(lbl);
    this.scene.add(node);

    const health = kind === 'smash_ball' ? 18 : kind === 'crate' ? 22 : 1;
    this.items.push({
      node,
      kind,
      vel: new THREE.Vector3(0, -1.2, 0),
      health,
      landed: false,
      bob: Math.random() * Math.PI * 2,
      thrown: false,
      owner: null,
      life: 22,
    });
    this.showBanner(ITEM_NAMES[kind], 1.0);
    this.playSfx('item_spawn');
  }

  private pickupItem(it: ItemEntity, f: Fighter): void {
    const idx = this.items.indexOf(it);
    if (idx !== -1) this.items.splice(idx, 1);
    this.scene.remove(it.node);

    switch (it.kind) {
      case 'apple':
        f.percent = Math.max(0, f.percent - 18);
        this.showBanner(`${f.displayName} come la manzana: -18%`, 1.1);
        break;
      case 'heart':
        f.percent = Math.max(0, f.percent - 50);
        this.showBanner(`${f.displayName}: ¡corazón! -50%`, 1.2);
        break;
      case 'star':
        f.starTimer = 6.0;
        f.invuln = Math.max(f.invuln, 6.0);
        this.showBanner(`¡${f.displayName} es invencible!`, 1.2);
        break;
      case 'bat':
      case 'bomb':
        f.heldItem = it.kind;
        f.heldUses = it.kind === 'bat' ? 3 : 1;
        this.showBanner(
          `${f.displayName} coge ${it.kind === 'bat' ? 'la porra de pan' : 'la bomba'} · GOLPE para usar`,
          1.2,
        );
        break;
    }
    this.spawnHitSpark(f.position.clone().add(new THREE.Vector3(0, 1.3, 0)), 0x80ff8c);
    this.playSfx('item_pickup');
    this.emitSnapshot();
  }

  private useHeldItem(f: Fighter, opponent: Fighter): void {
    if (f.heldItem === 'bat') {
      f.triggerBatSwing();
      this.playSfx('swing');
      const toO = opponent.position.clone().sub(f.position);
      if (Math.abs(toO.x) < 3.1 && Math.abs(toO.y) < 2.2 && Math.sign(toO.x) === Math.sign(f.facingDir.x)) {
        opponent.takeHit(18, new THREE.Vector3(Math.sign(f.facingDir.x), 0, 0), 1.95, f);
      }
      this.onAttackSwing(f, 18, 3.0);
      f.heldUses -= 1;
      if (f.heldUses <= 0) {
        f.heldItem = '';
        this.showBanner('¡La porra se rompe!', 0.8);
      }
    } else if (f.heldItem === 'bomb') {
      f.heldItem = '';
      f.triggerThrowAnim();
      const node = this.makeItemVisual('bomb');
      node.position.copy(f.position).add(new THREE.Vector3(f.facingDir.x * 1.1, 1.7, 0));
      this.scene.add(node);
      this.items.push({
        node,
        kind: 'bomb',
        vel: new THREE.Vector3(f.facingDir.x * 11, 6.5, 0),
        health: 1,
        landed: false,
        bob: 0,
        thrown: true,
        owner: f,
        life: 4.0,
      });
      this.playSfx('throw');
    }
  }

  private explodeBomb(it: ItemEntity): void {
    const pos = it.node.position.clone();
    const idx = this.items.indexOf(it);
    if (idx !== -1) this.items.splice(idx, 1);
    this.scene.remove(it.node);

    this.spawnKoBurst(pos, 0xff8c26);
    this.burst(pos, 0xffcc4d, 26, 8.0, 1.4);
    this.shake = Math.max(this.shake, 0.45);
    this.playSfx('explosion');
    this.showBanner('¡BOOM!', 0.8);
    for (const f of this.fighters) {
      const d = f.position.clone().add(new THREE.Vector3(0, 1, 0)).sub(pos);
      if (d.length() < 3.4 && f.respawnTimer <= 0) {
        const dir3 = new THREE.Vector3(Math.abs(d.x) > 0.2 ? Math.sign(d.x) : 1, 0, 0);
        f.invuln = 0;
        f.takeHit(16, dir3, 1.55, it.owner);
      }
    }
  }

  private breakCrate(it: ItemEntity): void {
    const pos = it.node.position.clone();
    const idx = this.items.indexOf(it);
    if (idx !== -1) this.items.splice(idx, 1);
    this.scene.remove(it.node);
    this.burst(pos, 0xb8854d, 20, 6.0, 1.1);
    this.playSfx('crate');
    const drops: ItemKind[] = ['bat', 'star', 'bomb', 'bat', 'star', 'apple', 'bomb', 'heart'];
    const drop = drops[Math.floor(Math.random() * drops.length)];
    this.spawnItem(drop, pos.add(new THREE.Vector3(0, 0.8, 0)));
  }

  private updateItems(delta: number): void {
    if (this.state === 'fight' && this.gameMode !== 'demo') {
      this.itemTimer -= delta;
      if (this.itemTimer <= 0 && this.items.length < 2) {
        this.spawnItem(this.itemKindNext);
        this.itemIndex = (this.itemIndex + 1) % ITEM_ROTATION.length;
        this.itemKindNext = ITEM_ROTATION[this.itemIndex];
        this.itemTimer = 10 + Math.random() * 5;
      }
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      const node = it.node;
      it.bob += delta * 2.4;
      it.life -= delta;
      if (it.life <= 0 && !it.thrown) {
        this.scene.remove(node);
        this.items.splice(i, 1);
        continue;
      }
      if (it.kind === 'smash_ball') {
        if (node.position.y > 2.8) node.position.y -= delta * 1.6;
        node.position.y += Math.sin(it.bob) * delta * 0.55;
        node.position.x = clamp(node.position.x + Math.sin(it.bob * 0.37) * delta * 0.9, -11, 11);
        node.rotation.y += delta * 1.8;
        if (Math.random() < 0.2) this.spawnChargeSpark(node.position, 0x80d9ff, 0.5);
        continue;
      }
      if (it.thrown) {
        it.vel.y -= 24 * delta;
        node.position.addScaledVector(it.vel, delta);
        node.rotation.z -= delta * 7;
        const ground = this.groundHeightAt(node.position);
        let hitFighter = false;
        for (const f of this.fighters) {
          if (f !== it.owner && node.position.distanceTo(f.position.clone().add(new THREE.Vector3(0, 1.1, 0))) < 1.25) {
            hitFighter = true;
          }
        }
        if (hitFighter || (ground > -50 && node.position.y <= ground + 0.55) || node.position.y < -4 || it.life <= 0) {
          this.explodeBomb(it);
        }
        continue;
      }
      if (!it.landed) {
        it.vel.y -= 18 * delta;
        node.position.addScaledVector(it.vel, delta);
        const ground2 = this.groundHeightAt(node.position);
        if (ground2 > -50 && node.position.y <= ground2 + 0.6) {
          node.position.y = ground2 + 0.6;
          it.landed = true;
          this.spawnDust(node.position, 0.7);
        }
      } else {
        node.rotation.y += delta * 1.6;
        node.position.y += Math.sin(it.bob) * delta * 0.12;
      }
      if (it.kind === 'crate') continue;
      for (const f of this.fighters) {
        const canTake = it.kind === 'apple' || it.kind === 'heart' || it.kind === 'star' || f.heldItem === '';
        if (canTake && f.respawnTimer <= 0 && node.position.distanceTo(f.position.clone().add(new THREE.Vector3(0, 1.1, 0))) < 1.35) {
          this.pickupItem(it, f);
          break;
        }
      }
    }
  }

  private updateHeldVisuals(): void {
    for (const f of this.fighters) {
      const existing = this.heldVisuals.get(f);
      if (f.heldItem === '') {
        if (existing) {
          this.scene.remove(existing.node);
          this.heldVisuals.delete(f);
        }
        continue;
      }
      let entry = existing;
      if (!entry || entry.kind !== f.heldItem) {
        if (entry) this.scene.remove(entry.node);
        const node = this.makeItemVisual(f.heldItem);
        node.scale.setScalar(0.85);
        this.scene.add(node);
        entry = { kind: f.heldItem, node };
        this.heldVisuals.set(f, entry);
      }
      entry.node.position.set(f.position.x + f.facingDir.x * 1.25, f.position.y + 1.65, 0.35);
      entry.node.rotation.z = -f.facingDir.x * 0.5;
    }
  }

  private updateRespawnPlatforms(): void {
    for (const f of this.fighters) {
      let plat = this.respawnPlatforms.get(f);
      if (f.respawnPlatformTimer <= 0) {
        if (plat) plat.visible = false;
        continue;
      }
      if (!plat) {
        plat = new THREE.Group();
        const top = new THREE.Mesh(
          new THREE.CylinderGeometry(1.7, 1.45, 0.22, 16),
          new THREE.MeshStandardMaterial({ color: 0xbfd9ff }),
        );
        const bot = new THREE.Mesh(
          new THREE.CylinderGeometry(1.15, 0.25, 0.8, 12),
          new THREE.MeshStandardMaterial({ color: 0x7399f2 }),
        );
        bot.position.y = -0.5;
        plat.add(top, bot);
        this.scene.add(plat);
        this.respawnPlatforms.set(f, plat);
      }
      plat.visible = true;
      plat.position.set(f.position.x, f.position.y - 0.14, 0);
    }
  }

  private updateStageHazards(delta: number): void {
    if (!this.stage) return;
    this.stageTime += delta;
    switch (this.currentStage) {
      case 'banana': {
        for (const f of this.fighters) {
          const cd = Math.max(0, (this.cannonCd.get(f) ?? 0) - delta);
          this.cannonCd.set(f, cd);
          if (f.respawnTimer > 0 || f.dead || cd > 0) continue;
          for (const side of [-1, 1]) {
            const cannon = new THREE.Vector3(side * 15.6, -3.4, 0);
            if (f.position.distanceTo(cannon) < 3.1 && f.position.y < -0.8) {
              this.cannonCd.set(f, 2.5);
              f.position.copy(cannon).add(new THREE.Vector3(0, 0.8, 0));
              f.velocity.set(-side * 10.5, 17.5, 0);
              f.invuln = Math.max(f.invuln, 0.9);
              f.jumpsLeft = 2;
              f.recoveryUsed = false;
              f.hitstun = 0;
              this.spawnKoBurst(cannon, 0xffcc4d);
              this.showBanner('¡BARRIL CAÑÓN!', 0.9);
              this.playSfx('cannon');
              break;
            }
          }
        }
        break;
      }
      case 'papita': {
        const ghost = this.stage.ghostNode;
        if (ghost) {
          ghost.position.x += this.ghostDir * delta * 3.4;
          ghost.position.y = 2.3 + Math.sin(this.stageTime * 2.2) * 0.45;
          if (Math.abs(ghost.position.x) > 15) {
            this.ghostDir = -this.ghostDir;
            ghost.position.x = clamp(ghost.position.x, -15, 15);
          }
          for (const f of this.fighters) {
            const cd = Math.max(0, (this.ghostCd.get(f) ?? 0) - delta);
            this.ghostCd.set(f, cd);
            if (cd <= 0 && f.respawnTimer <= 0 && f.position.distanceTo(ghost.position) < 1.7) {
              this.ghostCd.set(f, 1.4);
              f.velocity.x += this.ghostDir * 6.5;
              f.velocity.y = Math.max(f.velocity.y, 3.5);
              this.spawnHitSpark(f.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xcce6ff);
              this.showBanner('¡El fantasma empuja!', 0.8);
              this.playSfx('ghost');
            }
          }
        }
        break;
      }
      case 'faba': {
        for (const f of this.fighters) {
          if (f.respawnTimer <= 0 && Math.abs(f.position.x) < 2.7 && f.position.y > -1.2 && f.position.y < 3.4 && !f.shielding) {
            f.velocity.y = Math.min(f.velocity.y + 46 * delta, 9.5);
            if (Math.random() < 0.35) {
              this.spawnChargeSpark(f.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.2, 0)), 0xffffff, 0.6);
            }
          }
        }
        break;
      }
      case 'mexican': {
        if (this.stage.sombreroNode && this.stage.dynamicPlatform) {
          const y = 5.0 + Math.sin(this.stageTime * 0.85) * 1.05;
          this.stage.sombreroNode.position.y = y;
          this.stage.dynamicPlatform.top = y + 0.15;
        }
        this.windTimer -= delta;
        if (this.windTimer <= 0) {
          this.windTimer = 11 + Math.random() * 5;
          this.windActive = 3.0;
          this.windDir = Math.random() < 0.5 ? 1 : -1;
          this.showBanner('¡Viento de arena!', 1.0);
          this.playSfx('wind');
        }
        if (this.windActive > 0) {
          this.windActive -= delta;
          for (const f of this.fighters) {
            if (f.respawnTimer <= 0 && !f.shielding) f.velocity.x += this.windDir * 7.5 * delta;
          }
          if (Math.random() < 0.6) {
            this.spawnDust(new THREE.Vector3(-this.windDir * 12, 0.3 + Math.random() * 2.2, 0), 1.2);
          }
        }
        break;
      }
      case 'sidra': {
        this.barrelTimer -= delta;
        if (this.barrelTimer <= 0 && this.rollingBarrels.length < 1) {
          this.barrelTimer = 8 + Math.random() * 4;
          const dirR = Math.random() < 0.5 ? 1 : -1;
          const node = new THREE.Group();
          node.position.set(-dirR * 13.5, 0.62, 0);
          const cyl = new THREE.Mesh(
            new THREE.CylinderGeometry(0.62, 0.62, 1.05, 14),
            new THREE.MeshStandardMaterial({ color: 0x94663b }),
          );
          cyl.rotation.x = Math.PI / 2;
          node.add(cyl);
          const bandMat = new THREE.MeshStandardMaterial({ color: 0x4d4d57 });
          for (const dz of [-0.38, 0.38]) {
            const band = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.05, 6, 16), bandMat);
            band.position.z = dz;
            node.add(band);
          }
          this.scene.add(node);
          this.rollingBarrels.push({ node, dir: dirR, hit: new Set() });
          this.showBanner('¡Barril rodante!', 0.9);
        }
        for (let i = this.rollingBarrels.length - 1; i >= 0; i--) {
          const rb = this.rollingBarrels[i];
          rb.node.position.x += rb.dir * delta * 5.2;
          rb.node.rotation.z -= rb.dir * delta * 8;
          const ax = Math.abs(rb.node.position.x);
          rb.node.position.y = ax < 3.4 ? -0.28 : 0.62;
          for (const f of this.fighters) {
            if (!rb.hit.has(f) && f.respawnTimer <= 0 && f.position.distanceTo(rb.node.position) < 1.45) {
              rb.hit.add(f);
              f.takeHit(6, new THREE.Vector3(rb.dir, 0, 0), 0.85, null);
              this.playSfx('barrel');
            }
          }
          if (ax > 15.5) {
            this.scene.remove(rb.node);
            this.rollingBarrels.splice(i, 1);
          }
        }
        break;
      }
      case 'colinas': {
        // 1) Interactive floating Patrol ? blocks (hit from below for healing coin or item)
        for (const qb of this.stage.questionBlocks) {
          if (qb.bump > 0) {
            qb.bump = Math.max(0, qb.bump - delta * 2.2);
            qb.node.position.y = qb.baseY + Math.sin(qb.bump * Math.PI) * 0.42;
          } else {
            qb.node.position.y = qb.baseY + Math.sin(this.stageTime * 2.1 + qb.node.position.x) * 0.04;
          }
          if (qb.used) {
            qb.cooldown -= delta;
            if (qb.cooldown <= 0) {
              qb.used = false;
              qb.boxMesh.material = qb.matActive;
              this.spawnChargeSpark(new THREE.Vector3(qb.node.position.x, qb.baseY, 0), 0xffe44d, 0.7);
            }
            continue;
          }
          for (const f of this.fighters) {
            if (f.respawnTimer > 0 || f.dead) continue;
            const dx = Math.abs(f.position.x - qb.node.position.x);
            const headY = f.position.y + 1.95;
            if (f.velocity.y > 0.25 && dx < 1.05 && headY >= qb.baseY - 0.62 && f.position.y + 0.9 <= qb.baseY + 0.45) {
              qb.used = true;
              qb.bump = 1.0;
              qb.cooldown = 13.0;
              qb.boxMesh.material = qb.matUsed;
              f.velocity.y = Math.min(f.velocity.y, -1.8);
              this.playSfx('block_hit');
              this.spawnHitSpark(new THREE.Vector3(qb.node.position.x, qb.baseY - 0.4, 0), 0xffe44d);
              if (Math.random() < 0.56) {
                f.percent = Math.max(0, f.percent - 12);
                this.playSfx('coin');
                this.burst(new THREE.Vector3(qb.node.position.x, qb.baseY + 0.85, 0), 0xffdd33, 12, 4.5, 0.9);
                this.showBanner('¡Moneda de la Patrulla! -12%', 0.95);
              } else {
                const pool: ItemKind[] = ['apple', 'heart', 'star', 'bat', 'bomb'];
                const pick = pool[Math.floor(Math.random() * pool.length)];
                this.spawnItem(pick, new THREE.Vector3(qb.node.position.x, qb.baseY + 1.15, 0));
              }
              this.emitSnapshot();
              break;
            }
          }
        }

        // 2) Original Patrol carnivorous plant rising from center green pipe (x = 0)
        const pNode = this.stage.plantNode;
        if (pNode) {
          this.plantTimer = (this.plantTimer + delta) % 6.8;
          // Hidden 0..2.2s, rise 2.2..3.0s, active/chomp 3.0..5.2s, retract 5.2..6.0s, hidden 6.0..6.8s
          let ext = 0;
          if (this.plantTimer >= 2.2 && this.plantTimer < 3.0) {
            ext = (this.plantTimer - 2.2) / 0.8;
          } else if (this.plantTimer >= 3.0 && this.plantTimer < 5.2) {
            ext = 1;
          } else if (this.plantTimer >= 5.2 && this.plantTimer < 6.0) {
            ext = 1 - (this.plantTimer - 5.2) / 0.8;
          }
          const smoothExt = ext * ext * (3 - 2 * ext);
          pNode.position.y = this.stage.plantBaseY + smoothExt * 1.95;

          const chomp = smoothExt > 0.7 ? Math.abs(Math.sin(this.stageTime * 8.5)) * 0.48 : 0.14;
          if (this.stage.plantJawUpper) this.stage.plantJawUpper.rotation.z = 0.22 + chomp;
          if (this.stage.plantJawLower) this.stage.plantJawLower.rotation.z = -(0.22 + chomp);

          if (smoothExt > 0.55) {
            const headPosY = pNode.position.y + 1.85;
            for (const f of this.fighters) {
              const cd = Math.max(0, (this.plantCd.get(f) ?? 0) - delta);
              this.plantCd.set(f, cd);
              if (cd > 0 || f.respawnTimer > 0 || f.dead) continue;
              const dx = f.position.x;
              const dy = f.position.y + 0.9 - headPosY;
              if (Math.hypot(dx, dy) < 1.65) {
                this.plantCd.set(f, 1.35);
                const dir = new THREE.Vector3(Math.abs(dx) > 0.12 ? Math.sign(dx) : 1, 0, 0);
                f.takeHit(7, dir, 0.92, null, 48);
                this.playSfx('plant_bite');
                this.spawnHitSpark(new THREE.Vector3(0, headPosY, 0.2), 0xff668e);
                this.showBanner('¡Cuidado con la planta!', 0.85);
              }
            }
          } else {
            for (const f of this.fighters) {
              const cd = Math.max(0, (this.plantCd.get(f) ?? 0) - delta);
              this.plantCd.set(f, cd);
            }
          }
        }
        break;
      }
    }
  }

  private groundHeightAt(pos: THREE.Vector3): number {
    let best = -50;
    for (const p of this.platforms) {
      if (Math.hypot(pos.x - p.centerX, pos.z - p.centerZ) <= p.radius && p.top <= pos.y + 0.5) {
        best = Math.max(best, p.top);
      }
    }
    return best;
  }

  // ----------------------------------------------------------- GameHost --

  public spawnProjectile(owner: FighterLike, target: FighterLike | null): void {
    let kind: ProjectileKind = 'faba';
    if (owner.charId === 'banana') kind = 'boomerang';
    else if (owner.charId === 'mexican') kind = 'jalapeno';
    else if (owner.charId === 'sidra') kind = 'cider';
    const proj = new Projectile(kind, owner, target, this);
    this.scene.add(proj.group);
    this.projectiles.push(proj);
  }

  public onHit(attacker: FighterLike | null, defender: FighterLike, damage: number, knockScale: number): void {
    const heavy = damage >= 11 || knockScale >= 1.15 || defender.percent >= 100;
    this.playSfx(heavy ? 'heavy_punch' : 'punch');
    const hs = clamp(0.038 + damage * 0.0044 + defender.percent * 0.0004 + (knockScale - 1) * 0.055, 0.042, 0.16);
    if (attacker && damage <= 9 && defender.percent < 55) {
      attacker.attackCooldown = Math.min(attacker.attackCooldown, 0.15);
    }
    defender.hitstop = Math.max(defender.hitstop, hs);
    if (attacker) attacker.hitstop = Math.max(attacker.hitstop, hs * 0.85);
    if (defender instanceof Fighter) {
      this.shakeDir.copy(defender.lastLaunchDir);
    }
    if (heavy) {
      this.shake = Math.max(this.shake, 0.34 + clamp(defender.percent / 360, 0, 0.35));
      this.zoomPulse = Math.max(this.zoomPulse, 0.058);
      if (defender.percent >= 115 && knockScale >= 1.2) {
        this.screenFlash = Math.max(this.screenFlash, 0.25);
      }
    } else if (knockScale >= 1.04) {
      this.shake = Math.max(this.shake, 0.14);
    }
  }

  public onBlock(attacker: FighterLike | null, defender: FighterLike, damage: number): void {
    this.playSfx('shield');
    const hs = clamp(0.025 + damage * 0.002, 0.03, 0.07);
    defender.hitstop = Math.max(defender.hitstop, hs);
    if (attacker) attacker.hitstop = Math.max(attacker.hitstop, hs);
  }

  public onAttackSwing(attacker: FighterLike, damage: number, reach: number): void {
    const dmg = Math.max(damage, 6);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.kind !== 'smash_ball' && it.kind !== 'crate') continue;
      const toItem = it.node.position.clone().sub(attacker.position.clone().add(new THREE.Vector3(0, 1.1, 0)));
      const flat = new THREE.Vector3(toItem.x, 0, toItem.z);
      if (flat.length() < reach + 0.5 && Math.abs(toItem.y) < 2.2 && (flat.length() < 0.9 || flat.normalize().dot(attacker.facingDir) > 0.15)) {
        if (it.kind === 'crate') {
          it.health -= dmg;
          this.spawnHitSpark(it.node.position, 0xd9a666);
          if (it.health <= 0) this.breakCrate(it);
        } else {
          this.damageSmashBall(it, attacker, dmg);
        }
      }
    }
  }

  public tryProjectileHitItem(projPos: THREE.Vector3, owner: FighterLike, damage: number): boolean {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if ((it.kind === 'smash_ball' || it.kind === 'crate') && projPos.distanceTo(it.node.position) < 1.05) {
        if (it.kind === 'crate') {
          it.health -= damage;
          if (it.health <= 0) this.breakCrate(it);
        } else {
          this.damageSmashBall(it, owner, damage);
        }
        return true;
      }
    }
    return false;
  }

  private damageSmashBall(it: ItemEntity, attacker: FighterLike, damage: number): void {
    it.health -= damage;
    this.spawnHitSpark(it.node.position, 0x8ce6ff);
    this.shake = Math.max(this.shake, 0.16);
    if (it.health <= 0) {
      const pos = it.node.position.clone();
      const idx = this.items.indexOf(it);
      if (idx !== -1) this.items.splice(idx, 1);
      this.scene.remove(it.node);
      this.spawnKoBurst(pos, 0x80d9ff);
      attacker.finalReady = true;
      this.showBanner(`¡FINAL SMASH de ${attacker.displayName}! Pulsa ESPECIAL`, 1.6);
      this.slowmoTimer = Math.max(this.slowmoTimer, 0.35);
    }
  }

  public activateFinal(attacker: FighterLike, opponent: FighterLike | null): void {
    if (!opponent) return;
    this.playSfx('final_charge');
    this.playSfx('final');
    this.showBanner('¡FINAL SMASH!', 1.3);
    this.shake = Math.max(this.shake, 0.58);
    this.screenFlash = Math.max(this.screenFlash, 0.65);
    this.zoomPulse = Math.max(this.zoomPulse, 0.075);
    this.slowmoTimer = Math.max(this.slowmoTimer, 0.45);
    this.spawnKoBurst(attacker.position.clone().add(new THREE.Vector3(0, 1.4, 0)), 0xffd940);
    this.finalEffects.push({ kind: attacker.charId, owner: attacker, target: opponent, timer: 0, spawned: 0 });
  }

  private spawnHazard(
    kind: string,
    owner: FighterLike,
    target: FighterLike,
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    damage: number,
    knock: number,
    radius: number,
  ): void {
    const node = new THREE.Group();
    node.position.copy(pos);
    const add = (geo: THREE.BufferGeometry, color: number, p: [number, number, number] = [0, 0, 0], scl: [number, number, number] = [1, 1, 1]) => {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
      m.position.set(p[0], p[1], p[2]);
      m.scale.set(scl[0], scl[1], scl[2]);
      node.add(m);
    };
    if (kind === 'potato') {
      add(new THREE.SphereGeometry(0.42, 10, 8), 0xd4a659, [0, 0, 0], [1, 1.25, 0.85]);
      add(new THREE.BoxGeometry(0.7, 0.16, 0.7), 0x0d0d0f, [0, 0.55, 0]);
    } else if (kind === 'cluster') {
      for (const off of [
        [-0.4, 0, 0],
        [0.4, 0, 0],
        [0, 0.45, 0],
        [-0.2, -0.4, 0.2],
        [0.25, -0.35, -0.2],
      ] as Array<[number, number, number]>) {
        add(new THREE.SphereGeometry(0.42, 10, 8), 0xffd41f, off, [1, 1.3, 0.8]);
      }
    } else if (kind === 'taco') {
      add(new THREE.SphereGeometry(0.42, 10, 8), 0xf5c76b, [0, 0, 0], [1.15, 0.85, 0.55]);
      add(new THREE.SphereGeometry(0.2, 8, 6), 0x59c74d, [0, 0.3, 0], [1.4, 0.6, 0.8]);
      add(new THREE.SphereGeometry(0.14, 8, 6), 0xe63829, [0.25, 0.32, 0.1]);
    } else if (kind === 'cider_drop') {
      add(new THREE.SphereGeometry(0.34, 10, 8), 0xfad973, [0, 0, 0], [0.85, 1.25, 0.85]);
      add(new THREE.SphereGeometry(0.16, 8, 6), 0xffffff, [0.15, 0.35, 0.1]);
    } else {
      add(new THREE.SphereGeometry(0.55, 10, 8), 0xf0dea8, [0, 0, 0], [0.95, 1.25, 0.8]);
      add(new THREE.SphereGeometry(0.3, 8, 6), 0xd9401f, [0.3, 0.5, 0.2]);
    }
    this.scene.add(node);
    this.hazards.push({ node, kind, owner, target, vel, damage, knock, radius, life: 3, hitDone: false });
  }

  private updateFinals(delta: number): void {
    for (let i = this.finalEffects.length - 1; i >= 0; i--) {
      const fx = this.finalEffects[i];
      fx.timer += delta;
      if (fx.kind === 'papita') {
        if (fx.timer > fx.spawned * 0.13 && fx.spawned < 14) {
          fx.spawned += 1;
          this.spawnHazard(
            'potato',
            fx.owner,
            fx.target,
            fx.target.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3.6, 11, 0)),
            new THREE.Vector3((Math.random() - 0.5) * 2, -13, 0),
            7,
            1.05,
            1.4,
          );
        }
        if (fx.timer > 2.4) this.finalEffects.splice(i, 1);
      } else if (fx.kind === 'banana') {
        if (fx.spawned === 0) {
          fx.spawned = 1;
          const dir = fx.target.position.clone().sub(fx.owner.position);
          dir.y = 0;
          if (dir.length() > 0.1) dir.normalize();
          else dir.copy(fx.owner.facingDir);
          this.spawnHazard(
            'cluster',
            fx.owner,
            fx.target,
            fx.owner.position.clone().add(new THREE.Vector3(0, 1.6, 0)),
            dir.multiplyScalar(13).add(new THREE.Vector3(0, 3, 0)),
            24,
            1.7,
            1.5,
          );
        }
        if (fx.timer > 1.2) this.finalEffects.splice(i, 1);
      } else if (fx.kind === 'mexican') {
        if (fx.timer > fx.spawned * 0.11 && fx.spawned < 16) {
          fx.spawned += 1;
          this.spawnHazard(
            'taco',
            fx.owner,
            fx.target,
            fx.target.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4.4, 11, 0)),
            new THREE.Vector3((Math.random() - 0.5) * 2.4, -12, 0),
            6.5,
            0.95,
            1.35,
          );
        }
        if (fx.timer > 2.6) this.finalEffects.splice(i, 1);
      } else if (fx.kind === 'sidra') {
        if (fx.spawned === 0 && fx.timer > 0.4) {
          fx.spawned = 1;
          const pos4 = fx.target.position.clone();
          this.spawnKoBurst(pos4.clone().add(new THREE.Vector3(0, 0.6, 0)), 0xfad973);
          this.shake = Math.max(this.shake, 0.6);
          for (let k = 0; k < 9; k++) {
            const a = Math.random() * Math.PI * 2;
            this.spawnHazard(
              'cider_drop',
              fx.owner,
              fx.target,
              pos4.clone().add(new THREE.Vector3(Math.cos(a) * 0.6, 0.4, 0)),
              new THREE.Vector3(Math.cos(a) * (0.8 + Math.random() * 2.2), 11 + Math.random() * 5, 0),
              8,
              1.15,
              1.25,
            );
          }
          if (Math.abs(fx.target.position.x - pos4.x) < 3.2) {
            const dir = new THREE.Vector3(Math.sign(fx.target.position.x - fx.owner.position.x) || 1, 0, 0);
            fx.target.takeHit(15, dir, 1.5, fx.owner);
          }
        }
        if (fx.timer > 1.8) this.finalEffects.splice(i, 1);
      } else {
        if (fx.spawned === 0 && fx.timer > 0.45) {
          fx.spawned = 1;
          const pos2 = fx.target.position.clone();
          this.spawnKoBurst(pos2.clone().add(new THREE.Vector3(0, 0.6, 0)), 0xe67326);
          this.shake = Math.max(this.shake, 0.65);
          for (let k = 0; k < 7; k++) {
            const a = Math.random() * Math.PI * 2;
            this.spawnHazard(
              'fabada',
              fx.owner,
              fx.target,
              pos2.clone().add(new THREE.Vector3(Math.cos(a) * 0.7, 0.4, 0)),
              new THREE.Vector3(Math.cos(a) * (1 + Math.random() * 2.5), 10 + Math.random() * 5, 0),
              9,
              1.25,
              1.2,
            );
          }
          if (Math.abs(fx.target.position.x - pos2.x) < 3.4) {
            const dir = new THREE.Vector3(Math.sign(fx.target.position.x - pos2.x) || 1, 0, 0);
            fx.target.takeHit(16, dir, 1.55, fx.owner);
          }
        }
        if (fx.timer > 1.6) this.finalEffects.splice(i, 1);
      }
    }

    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      hz.life -= delta;
      if (hz.kind === 'cluster') {
        const toT = hz.target.position.clone().add(new THREE.Vector3(0, 1, 0)).sub(hz.node.position);
        if (toT.length() > 0.1) hz.vel.lerp(toT.normalize().multiplyScalar(15), Math.min(1, delta * 3.2));
      } else {
        hz.vel.y -= 26 * delta;
      }
      hz.node.position.addScaledVector(hz.vel, delta);
      hz.node.rotation.z += delta * 7;
      let remove = hz.life <= 0;
      if (!hz.hitDone && hz.node.position.distanceTo(hz.target.position.clone().add(new THREE.Vector3(0, 1, 0))) < hz.radius) {
        hz.hitDone = true;
        const dir = new THREE.Vector3(Math.abs(hz.vel.x) > 0.2 ? Math.sign(hz.vel.x) : 1, 0, 0);
        hz.target.takeHit(hz.damage, dir, hz.knock, hz.owner);
        this.spawnHitSpark(hz.node.position, 0xffd94d);
        if (hz.kind === 'cluster') {
          this.spawnKoBurst(hz.node.position, 0xffcc33);
          this.shake = Math.max(this.shake, 0.6);
        }
        remove = true;
      }
      if (hz.node.position.y < -7) remove = true;
      if (remove) {
        this.scene.remove(hz.node);
        this.hazards.splice(i, 1);
      }
    }
  }

  public showBannerText(text: string, seconds = 1.2): void {
    this.showBanner(text, seconds);
  }

  private showBanner(text: string, seconds = 1.4): void {
    this.banner = text;
    this.bannerTimer = seconds;
    this.emitSnapshot();
  }

  public playSfx(name: string): void {
    this.sound.playSfx(name);
  }

  public spawnTrail(pos: THREE.Vector3, color: number, size = 0.5): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, depthWrite: false });
    const mesh = new THREE.Mesh(this.trailGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(size);
    this.scene.add(mesh);
    this.trails.push({ node: mesh, life: 0.32, maxLife: 0.32, size });
    if (this.trails.length > 36) {
      const old = this.trails.shift()!;
      this.scene.remove(old.node);
      (old.node.material as THREE.Material).dispose();
    }
  }

  private burst(pos: THREE.Vector3, color: number, amount: number, speed: number, size: number, gravity = -9): void {
    const count = Math.max(2, Math.floor(amount / 2));
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 140) break;
      const mat = new THREE.MeshBasicMaterial({ color });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(pos);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const spd = speed * (0.45 + Math.random() * 0.55);
      const vel = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd,
        Math.sin(phi) * Math.sin(theta) * spd * 0.5,
      );
      const baseScale = size * (0.55 + Math.random() * 0.45);
      mesh.scale.setScalar(baseScale);
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life: 0.45, maxLife: 0.45, gravity, baseScale });
    }
  }

  public spawnHitSpark(pos: THREE.Vector3, color: number, heavy = false): void {
    this.burst(pos, color, heavy ? 32 : 20, heavy ? 10.5 : 7.5, heavy ? 1.55 : 1.3);
    this.burst(pos, 0xffffff, heavy ? 16 : 10, heavy ? 7.2 : 5.0, heavy ? 1.15 : 0.9);
    if (heavy) {
      this.burst(pos, 0xffe066, 12, 8.8, 1.25, -2);
    }
    const mat = new THREE.MeshBasicMaterial({ color: heavy ? 0xffe87a : color, transparent: true, opacity: heavy ? 0.65 : 0.45, depthWrite: false });
    const mesh = new THREE.Mesh(this.sparkGeo, mat);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.sparks.push({ node: mesh, life: heavy ? 0.36 : 0.28 });
  }

  public spawnBlockSpark(pos: THREE.Vector3): void {
    this.burst(pos, 0xa6e0ff, 14, 5.5, 1.0);
    this.burst(pos, 0xffffff, 6, 3.5, 0.8);
  }

  public spawnChargeSpark(pos: THREE.Vector3, color: number, amount: number): void {
    this.burst(pos, color, Math.floor(4 + amount * 6), 3.2, 0.7, 2.0);
  }

  public spawnDust(pos: THREE.Vector3, strength = 1.0): void {
    this.burst(pos.clone().add(new THREE.Vector3(0, 0.12, 0)), 0xf2ebd1, Math.floor(8 * strength), 2.6 * strength, 1.1, 1.5);
  }

  public spawnSweat(pos: THREE.Vector3): void {
    this.burst(pos, 0xbfe6ff, 4, 1.8, 0.65, -6);
  }

  private spawnKoBurst(pos: THREE.Vector3, color: number): void {
    this.burst(pos, color, 44, 13.0, 1.9, -4);
    this.burst(pos, 0xffe666, 26, 10.0, 1.4, -4);
  }

  private updateCamera(delta: number): void {
    if (!this.player || !this.cpu) return;
    // Predictive velocity lead using reused scratch vectors (zero allocations per frame)
    this._pLead.copy(this.player.position).addScaledVector(this.player.velocity, 0.085);
    this._cLead.copy(this.cpu.position).addScaledVector(this.cpu.velocity, 0.085);
    this._mid.copy(this._pLead).add(this._cLead).multiplyScalar(0.5);
    const sepX = Math.abs(this._pLead.x - this._cLead.x);
    const sepY = Math.abs(this._pLead.y - this._cLead.y);
    const sep = Math.max(sepX, sepY * 1.35);

    this._desiredFocus.set(
      clamp(this._mid.x * 0.72, -8.5, 8.5),
      clamp(1.65 + this._mid.y * 0.42, 1.3, 6.2),
      0,
    );
    this.camFocus.lerp(this._desiredFocus, Math.min(1, delta * 7.5));

    this.shake = Math.max(0, this.shake - delta * 2.1);
    this.zoomPulse = Math.max(0, this.zoomPulse - delta * 0.25);

    const dist = clamp(15.6 + sep * 0.82, 16.0, 29.5) * this.camZoom * (1 - this.zoomPulse);
    this._camTarget.copy(this.camFocus);
    this._camTarget.x += this.camYaw * 5.2;
    this._camTarget.y += 2.0 + this.camPitch * 6.8;
    this._camTarget.z += dist;
    this.camera.position.lerp(this._camTarget, Math.min(1, delta * 6.2));

    if (this.shake > 0) {
      const amp = this.shake * this.shake * 0.62;
      const bias = Math.sin(performance.now() * 0.09);
      this.camera.position.x += ((Math.random() * 2 - 1) * 0.5 + this.shakeDir.x * bias * 0.75) * amp;
      this.camera.position.y += ((Math.random() * 2 - 1) * 0.5 + this.shakeDir.y * bias * 0.75) * amp;
      this.camera.position.z += (Math.random() * 2 - 1) * amp * 0.45;
    }
    this.camera.lookAt(this.camFocus);
  }

  private computeOffscreen(f: Fighter): { visible: boolean; xPct: number; yPct: number; angleDeg: number } | null {
    if (this.state !== 'fight' || f.respawnTimer > 0 || f.dead) return null;
    this._projVec.copy(f.position);
    this._projVec.y += 1.2;
    this._projVec.project(this.camera);
    const v = this._projVec;
    const off = v.x < -0.96 || v.x > 0.96 || v.y < -0.94 || v.y > 0.94 || v.z > 1;
    if (!off) return { visible: false, xPct: 50, yPct: 50, angleDeg: 0 };
    let nx = v.z > 1 ? -v.x : v.x;
    let ny = v.z > 1 ? -v.y : v.y;
    const mag = Math.hypot(nx, ny) || 1;
    nx /= mag;
    ny /= mag;
    const xPct = clamp(50 + nx * 44, 6, 94);
    const yPct = clamp(50 - ny * 41, 12, 88);
    const angleDeg = (Math.atan2(-ny, nx) * 180) / Math.PI;
    return { visible: true, xPct, yPct, angleDeg };
  }

  private emitSnapshot(): void {
    this.onSnapshot({
      state: this.state,
      gameMode: this.gameMode,
      levelLabel: this.levelLabel,
      banner: this.banner,
      muted: this.sound.muted,
      screenFlash: this.screenFlash,
      colinasUnlocked: this.colinasUnlocked,
      versusVisible: this.state === 'fight' && this.versusTimer > 0,
      versusTitle: this.versusTitle,
      versusSub: this.versusSub,
      overVisible: this.overVisible,
      overTitle: this.overTitle,
      overSubtitle: this.overSubtitle,
      overPrimaryText: this.overPrimaryText,
      overSecondaryText: this.overSecondaryText,
      overAction: this.overAction,
      player: this.player
        ? {
            charId: this.player.charId,
            name: this.player.displayName,
            accentHex: hexCss(this.player.accent),
            percent: Math.floor(this.player.percent),
            lives: Math.max(0, this.player.lives),
            finalReady: this.player.finalReady,
            isBoss: this.player.isBoss,
            hitFlash: this.player.hitFlash,
            shieldRatio: clamp(this.player.shieldHealth / 100, 0, 1),
            offscreen: this.computeOffscreen(this.player),
          }
        : null,
      cpu: this.cpu
        ? {
            charId: this.cpu.charId,
            name: this.cpu.displayName,
            accentHex: hexCss(this.cpu.accent),
            percent: Math.floor(this.cpu.percent),
            lives: Math.max(0, this.cpu.lives),
            finalReady: this.cpu.finalReady,
            isBoss: this.cpu.isBoss,
            hitFlash: this.cpu.hitFlash,
            shieldRatio: clamp(this.cpu.shieldHealth / 100, 0, 1),
            offscreen: this.computeOffscreen(this.cpu),
          }
        : null,
      demo:
        this.gameMode === 'demo' && this.state === 'fight'
          ? {
              stepIndex: this.demoStep,
              totalSteps: DEMO_STEPS.length,
              title: this.demoFinished ? '¡Entrenamiento completado!' : DEMO_STEPS[this.demoStep].title,
              instruction: this.demoFinished
                ? 'Ya dominas combos, smash, especiales, escudo, agarre y Final Smash.'
                : DEMO_STEPS[this.demoStep].instruction,
              controlsHint: this.demoFinished
                ? 'Puedes seguir practicando o volver al menú para luchar.'
                : DEMO_STEPS[this.demoStep].controlsHint,
              progress: this.demoFinished
                ? `${DEMO_STEPS.length}/${DEMO_STEPS.length}`
                : `${Math.min(this.demoCount, DEMO_STEPS[this.demoStep].target)}/${DEMO_STEPS[this.demoStep].target}`,
              completedFlash: this.demoFlashTimer > 0,
              finished: this.demoFinished,
            }
          : null,
    });
  }
}
