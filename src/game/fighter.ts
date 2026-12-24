import * as THREE from 'three';
import {
  CHAR_ACCENTS,
  CHAR_NAMES,
  type CharId,
  type FighterExtraInput,
  type FighterLike,
  type GameHost,
  type Platform,
} from './types';
import { createLabelSprite, createTextPlane, extrudeProfile, roundedTaperProfile } from './textures';

const GRAVITY = 33.5;
const MOVE_SPEED = 9.5;
const DASH_SPEED = 12.2;
const AIR_MAX_SPEED = 8.1;
const JUMP_VEL = 13.8;
const DOUBLE_JUMP_VEL = 12.3;
const MAX_FALL = 23.0;
const JUMP_SQUAT_TIME = 0.048;
const COYOTE_TIME = 0.085;

function moveToward(cur: number, target: number, maxDelta: number): number {
  if (Math.abs(target - cur) <= maxDelta) return target;
  return cur + Math.sign(target - cur) * maxDelta;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeRimMaterial(albedoHex: number, rimHex: number, rimStrength = 0.5): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAlbedo: { value: new THREE.Color(albedoHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
      uRimStrength: { value: rimStrength },
      uBruise: { value: 0 },
      uFlash: { value: 0 },
      uLightDir: { value: new THREE.Vector3(0.45, 0.78, 0.55).normalize() },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uAlbedo;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform float uBruise;
      uniform float uFlash;
      uniform vec3 uLightDir;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewDir);
        float ndl = max(dot(n, uLightDir), 0.0);
        float shade = 0.54 + 0.56 * ndl;
        vec3 h = normalize(uLightDir + v);
        float spec = pow(max(dot(n, h), 0.0), 22.0) * 0.2;
        float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
        vec3 col = mix(uAlbedo, vec3(0.52, 0.13, 0.11), uBruise * 0.38);
        vec3 lit = col * shade + vec3(spec);
        lit += uRimColor * fres * uRimStrength + vec3(1.0, 0.25, 0.18) * uFlash * 0.55;
        gl_FragColor = vec4(lit, 1.0);
      }
    `,
  });
}

export class Fighter implements FighterLike {
  public group = new THREE.Group();
  public charId: CharId;
  public displayName: string;
  public accent: number;
  public percent = 0;
  public lives = 3;
  public position: THREE.Vector3;
  public velocity = new THREE.Vector3();
  public facing = 1;
  public facingDir = new THREE.Vector3(1, 0, 0);
  public onGround = false;
  public jumpsLeft = 2;
  public hitstun = 0;
  public attackCooldown = 0;
  public specialCooldown = 0;
  public invuln = 0;
  public respawnTimer = 0;
  public dead = false;

  public platforms: Platform[];
  public game: GameHost;
  public arenaRadius = 13.5;

  public shieldHealth = 100;
  public shielding = false;
  public shieldStun = 0;
  public shieldBrokenTimer = 0;
  public dodgeTimer = 0;
  public dodgeCooldown = 0;
  private dodgeDir = new THREE.Vector3(1, 0, 0);
  private airDodgeUsed = false;
  public chargeAmount = 0;
  public charging = false;
  private chargeTime = 0;
  public recoveryUsed = false;
  public recoveryTimer = 0;
  public finalReady = false;
  public grabbing: FighterLike | null = null;
  public grabbedBy: FighterLike | null = null;
  public grabTimer = 0;
  private grabCooldown = 0;
  private dropTimer = 0;
  private dropTop = -999;
  public ledgeTimer = 0;
  public heldItem: '' | 'bat' | 'bomb' = '';
  public heldUses = 0;
  public starTimer = 0;
  public respawnPlatformTimer = 0;
  private techBuffer = 0;
  private grabAge = 0;
  private pummelCd = 0;
  public isBoss = false;
  private jabStage = 0;
  private jabWindow = 0;
  private landLag = 0;
  private jumpHeldPrev = false;
  private canJumpCut = false;
  private fastFalling = false;
  private fastFallSparkDone = false;
  private jumpSquatTimer = 0;
  private jumpSquatGrounded = true;
  private coyoteTimer = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private lastMoveSign = 0;
  private diInput = new THREE.Vector2(0, 0);
  public lastLaunchDir = new THREE.Vector2(1, 0.4);
  private ledgeUsed = false;
  private ledgePoint = new THREE.Vector3();
  private ledgeCenter = new THREE.Vector3();

  public hitstop = 0;
  public windup = 0;
  public rollTimer = 0;
  private rollDir = new THREE.Vector3(1, 0, 0);
  private rollHitDone = false;
  private bufJump = 0;
  private bufAttack = 0;
  private bufSpecial = 0;
  private pending = '';
  private pendingOpp: FighterLike | null = null;
  private pendingDamage = 7;
  private pendingKnock = 1;
  private pendingReach = 2;
  private pendingAngle = 36;
  private recoil = 0;
  private recoilDir = new THREE.Vector3();
  private prevHvel = new THREE.Vector3();
  private lean = new THREE.Vector2();
  private jumpStretch = 0;
  private landSquash = 0;
  private spinAngle = 0;
  private bounceDone = false;
  private trailTimer = 0;
  private bruiseTimer = 0;
  private auraTimer = 0;
  private walkTime = 0;
  private flash = 0;
  private squash = 0;
  private wasGround = false;
  private dustTimer = 0;
  private attackAnim = 0;
  private attackKind = 'punch';
  private attackDur = 0.34;
  private specialAnim = 0;

  public get hitFlash(): number {
    return clamp(this.flash / 0.18, 0, 1);
  }

  private model = new THREE.Group();
  private bodyRoot = new THREE.Group();
  private armR = new THREE.Group();
  private armL = new THREE.Group();
  private legR = new THREE.Group();
  private legL = new THREE.Group();
  private cape: THREE.Object3D | null = null;
  private partner: THREE.Group | null = null;
  private partnerArmR: THREE.Group | null = null;
  private partnerArmL: THREE.Group | null = null;
  private partnerLegR: THREE.Group | null = null;
  private partnerLegL: THREE.Group | null = null;
  private shadowBlob!: THREE.Mesh;
  private shieldBubble!: THREE.Mesh;
  private chargeGlow!: THREE.Mesh;
  private finalAura!: THREE.Mesh;
  private stars!: THREE.Group;
  private nameLabel: THREE.Sprite | null = null;

  private matCache = new Map<number, THREE.ShaderMaterial>();
  private mats: THREE.ShaderMaterial[] = [];
  private lastBruise = -1;
  private lastFlash = -1;

  public respawnAtMs: number | null = null;

  constructor(charId: CharId, platforms: Platform[], game: GameHost) {
    this.charId = charId;
    this.platforms = platforms;
    this.game = game;
    this.position = this.group.position;
    if (platforms.length > 0) this.arenaRadius = platforms[0].radius;
    this.displayName = CHAR_NAMES[charId];
    this.accent = CHAR_ACCENTS[charId];
    this.buildModel();
    this.model.scale.setScalar(1.28);
    this.buildNameLabel();
  }

  public resetForMatch(spawn: THREE.Vector3, pFacing: number): void {
    this.position.copy(spawn);
    this.facing = pFacing;
    this.facingDir.set(pFacing, 0, 0);
    this.percent = 0;
    this.lives = 3;
    this.velocity.set(0, 0, 0);
    this.hitstun = 0;
    this.attackCooldown = 0;
    this.specialCooldown = 0;
    this.invuln = 0;
    this.respawnTimer = 0;
    this.respawnAtMs = null;
    this.dead = false;
    this.rollTimer = 0;
    this.hitstop = 0;
    this.bufJump = 0;
    this.bufAttack = 0;
    this.bufSpecial = 0;
    this.windup = 0;
    this.pending = '';
    this.recoil = 0;
    this.spinAngle = 0;
    this.group.visible = true;
    this.jumpsLeft = 2;
    this.onGround = false;
    this.heldItem = '';
    this.heldUses = 0;
    this.starTimer = 0;
    this.respawnPlatformTimer = 0;
    this.jumpSquatTimer = 0;
    this.coyoteTimer = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.lastMoveSign = 0;
    this.fastFallSparkDone = false;
    this.diInput.set(0, 0);
    this.resetSmashState(true);
  }

  private resetSmashState(full: boolean): void {
    this.shieldHealth = 100;
    this.shielding = false;
    this.shieldStun = 0;
    this.shieldBrokenTimer = 0;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.airDodgeUsed = false;
    this.chargeAmount = 0;
    this.charging = false;
    this.chargeTime = 0;
    this.recoveryUsed = false;
    this.recoveryTimer = 0;
    if (full) this.finalReady = false;
    if (this.grabbing) this.grabbing.grabbedBy = null;
    this.grabbing = null;
    this.grabbedBy = null;
    this.grabTimer = 0;
    this.grabCooldown = 0;
    this.dropTimer = 0;
    this.ledgeTimer = 0;
    this.ledgeUsed = false;
  }

  public respawn(spawn: THREE.Vector3): void {
    this.position.copy(spawn);
    this.percent = 0;
    this.velocity.set(0, 0, 0);
    this.hitstun = 0;
    this.invuln = 2.6;
    this.heldItem = '';
    this.heldUses = 0;
    this.starTimer = 0;
    this.respawnPlatformTimer = 2.4;
    this.respawnTimer = 0;
    this.jumpsLeft = 2;
    this.onGround = false;
    this.rollTimer = 0;
    this.hitstop = 0;
    this.windup = 0;
    this.pending = '';
    this.spinAngle = 0;
    this.group.visible = true;
    this.resetSmashState(false);
  }

  public setGoldenBoss(): void {
    this.isBoss = true;
    this.displayName = 'Super Papita Dorado';
    this.accent = 0xffc733;
    if (this.nameLabel) {
      this.group.remove(this.nameLabel);
    }
    this.nameLabel = createLabelSprite(this.displayName, '#ffd94d', 'rgba(30,20,10,0.92)', 3.6, 0.72, 54);
    this.nameLabel.position.set(0, 5.5, 0);
    this.group.add(this.nameLabel);
    this.model.scale.setScalar(1.82);
    const gold = new THREE.Color(0xfac238);
    for (const mat of this.mats) {
      (mat.uniforms.uAlbedo.value as THREE.Color).lerp(gold, 0.62);
      (mat.uniforms.uRimColor.value as THREE.Color).set(0xffd94d);
      mat.uniforms.uRimStrength.value = 0.85;
    }
  }

  public step(
    delta: number,
    moveInput: THREE.Vector3,
    jumpPressed: boolean,
    attackPressed: boolean,
    specialPressed: boolean,
    opponent: FighterLike | null,
    extra: FighterExtraInput,
  ): void {
    const moveDir = moveInput.clone();
    this.bufJump = Math.max(0, this.bufJump - delta);
    this.bufAttack = Math.max(0, this.bufAttack - delta);
    this.bufSpecial = Math.max(0, this.bufSpecial - delta);
    if (jumpPressed) this.bufJump = 0.15;
    if (attackPressed) this.bufAttack = 0.15;
    if (specialPressed) this.bufSpecial = 0.15;

    // Store latest directional input for DI (up/down inverted so +Y is screen-up)
    const rawDiX = extra.diX !== undefined ? extra.diX : moveDir.x;
    const rawDiY = extra.diY !== undefined ? -extra.diY : 0;
    this.diInput.set(clamp(rawDiX, -1, 1), clamp(rawDiY, -1, 1));

    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - delta);
      // Tactile hitlag vibration on defender (subtle on attacker)
      const vibAmp = this.hitstun > 0 ? 0.14 : 0.04;
      this.bodyRoot.position.x = (Math.random() * 2 - 1) * vibAmp;
      this.bodyRoot.position.y = (Math.random() * 2 - 1) * (vibAmp * 0.65);
      return;
    }

    this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    this.specialCooldown = Math.max(0, this.specialCooldown - delta);
    this.invuln = Math.max(0, this.invuln - delta);
    this.attackAnim = Math.max(0, this.attackAnim - delta);
    this.specialAnim = Math.max(0, this.specialAnim - delta);
    this.flash = Math.max(0, this.flash - delta);
    this.recoil = Math.max(0, this.recoil - delta);
    this.jumpStretch = Math.max(0, this.jumpStretch - delta);
    this.landSquash = Math.max(0, this.landSquash - delta);
    this.shieldStun = Math.max(0, this.shieldStun - delta);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - delta);
    this.grabCooldown = Math.max(0, this.grabCooldown - delta);
    this.dropTimer = Math.max(0, this.dropTimer - delta);
    this.recoveryTimer = Math.max(0, this.recoveryTimer - delta);
    this.techBuffer = Math.max(0, this.techBuffer - delta);
    this.pummelCd = Math.max(0, this.pummelCd - delta);
    this.jabWindow = Math.max(0, this.jabWindow - delta);
    if (this.jabWindow <= 0) this.jabStage = 0;
    this.landLag = Math.max(0, this.landLag - delta);
    this.dashTimer = Math.max(0, this.dashTimer - delta);
    this.dashCooldown = Math.max(0, this.dashCooldown - delta);
    if (this.onGround) {
      this.coyoteTimer = COYOTE_TIME;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - delta);
    }

    // Complete jump-squat into short-hop or full-hop
    if (this.jumpSquatTimer > 0) {
      this.jumpSquatTimer -= delta;
      this.squash = Math.max(this.squash, 0.09);
      if (this.jumpSquatTimer <= 0) {
        const shortHop = !extra.jumpHeld;
        this.canJumpCut = this.jumpSquatGrounded && !shortHop;
        const baseVel = this.jumpSquatGrounded ? JUMP_VEL : DOUBLE_JUMP_VEL;
        this.velocity.y = shortHop && this.jumpSquatGrounded ? baseVel * 0.72 : baseVel;
        this.jumpsLeft = Math.max(0, this.jumpsLeft - 1);
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpStretch = 0.2;
        this.fastFallSparkDone = false;
        this.game.playSfx(this.jumpSquatGrounded ? 'jump' : 'double_jump');
        this.game.spawnDust(this.position, this.jumpSquatGrounded ? 0.85 : 0.55);
        this.squash = 0;
      }
    }

    if (this.canJumpCut && this.jumpHeldPrev && !extra.jumpHeld && this.velocity.y > 5.8) {
      this.velocity.y *= 0.48;
      this.canJumpCut = false;
    }
    this.jumpHeldPrev = extra.jumpHeld;
    const nowFastFalling = extra.fastFall && !this.onGround && this.velocity.y < 1.2 && this.hitstun <= 0;
    if (nowFastFalling && !this.fastFallSparkDone) {
      this.fastFallSparkDone = true;
      this.game.spawnChargeSpark(this.position.clone().add(new THREE.Vector3(0, 1.35, 0)), 0xffffff, 0.65);
    }
    this.fastFalling = nowFastFalling;

    if (this.starTimer > 0) {
      this.starTimer = Math.max(0, this.starTimer - delta);
      this.invuln = Math.max(this.invuln, 0.12);
      if (Math.random() < 0.5) {
        this.game.spawnChargeSpark(this.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xffe64d, 0.8);
      }
    }

    if (this.shieldBrokenTimer > 0) {
      this.shieldBrokenTimer = Math.max(0, this.shieldBrokenTimer - delta);
      if (this.shieldBrokenTimer <= 0) this.shieldHealth = 100;
    }

    if (this.respawnTimer > 0) {
      this.respawnTimer -= delta;
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    moveDir.y = 0;
    moveDir.z = 0;
    this.position.z = 0;
    this.velocity.z = 0;
    if (Math.abs(moveDir.x) > 1) moveDir.x = Math.sign(moveDir.x);

    if (extra.shieldPressed && this.hitstun > 0 && !this.onGround) {
      this.techBuffer = 0.28;
    }

    if (this.respawnPlatformTimer > 0) {
      this.respawnPlatformTimer -= delta;
      this.invuln = Math.max(this.invuln, 0.15);
      if (jumpPressed || attackPressed || specialPressed || Math.abs(moveDir.x) > 0.45 || this.respawnPlatformTimer <= 0) {
        this.respawnPlatformTimer = 0;
        this.velocity.y = jumpPressed ? 2.0 : 0;
        this.jumpsLeft = jumpPressed ? 1 : 2;
      } else {
        this.position.y = Math.max(this.position.y - delta * 1.15, 5.4);
        this.velocity.set(0, 0, 0);
        this.animate(delta);
        return;
      }
    }

    if (this.grabbedBy) {
      this.grabTimer -= delta;
      if (jumpPressed || attackPressed || specialPressed) this.grabTimer -= 0.22;
      this.position.copy(this.grabbedBy.position).addScaledVector(this.grabbedBy.facingDir, 1.25);
      this.position.y = this.grabbedBy.position.y;
      this.velocity.set(0, 0, 0);
      if (this.grabTimer <= 0) {
        this.grabbedBy.grabbing = null;
        this.grabbedBy = null;
        this.invuln = Math.max(this.invuln, 0.25);
      }
      this.animate(delta);
      return;
    }

    if (this.ledgeTimer > 0) {
      this.ledgeTimer -= delta;
      this.position.copy(this.ledgePoint).add(new THREE.Vector3(0, -1.15, 0));
      this.velocity.set(0, 0, 0);
      if (this.ledgeTimer <= 0) {
        const inward = this.ledgeCenter.clone().sub(this.ledgePoint);
        inward.y = 0;
        inward.normalize();
        this.position.copy(this.ledgePoint).addScaledVector(inward, 1.1).add(new THREE.Vector3(0, 0.15, 0));
        this.velocity.copy(inward).multiplyScalar(3.5).add(new THREE.Vector3(0, 5.0, 0));
        this.facingDir.copy(inward);
        this.facing = inward.x >= 0 ? 1 : -1;
        this.jumpsLeft = 2;
        this.recoveryUsed = false;
        this.airDodgeUsed = false;
        this.invuln = Math.max(this.invuln, 0.35);
      }
      this.animate(delta);
      return;
    }

    if (this.windup > 0) {
      this.windup -= delta;
      if (this.windup <= 0) this.resolvePending();
    }

    if (this.rollTimer > 0) {
      this.rollTimer -= delta;
      this.velocity.x = this.rollDir.x * 13.5;
      this.velocity.z = this.rollDir.z * 13.5;
      this.trailTimer -= delta;
      if (this.trailTimer <= 0) {
        this.trailTimer = 0.03;
        this.game.spawnTrail(this.position.clone().add(new THREE.Vector3(0, 0.75, 0)), this.accent, 0.55);
        this.game.spawnDust(this.position, 0.8);
      }
      if (opponent && !this.rollHitDone) {
        const toO = opponent.position.clone().sub(this.position);
        toO.y = 0;
        if (toO.length() < 1.75 && Math.abs(opponent.position.y - this.position.y) < 1.9) {
          if (opponent.takeHit(10.0, this.rollDir, 1.2, this, 28)) {
            this.rollHitDone = true;
          }
        }
      }
    }

    if (this.grabbing) {
      this.grabTimer -= delta;
      this.grabAge += delta;
      this.grabbing.position.copy(this.position).addScaledVector(this.facingDir, 1.25);
      this.grabbing.position.y = this.position.y;
      this.velocity.x = moveToward(this.velocity.x, 0, 60 * delta);
      this.velocity.z = moveToward(this.velocity.z, 0, 60 * delta);
      if (attackPressed && this.pummelCd <= 0) {
        this.pummelCd = 0.3;
        this.attackAnim = 0.24;
        this.grabbing.percent = Math.min(999, this.grabbing.percent + 3.0);
        this.grabTimer = Math.min(this.grabTimer + 0.12, 2.0);
        this.game.spawnHitSpark(this.grabbing.position.clone().add(new THREE.Vector3(0, 1.2, 0)), this.accent);
      } else if (specialPressed || this.grabTimer <= 0 || (this.grabAge > 0.38 && Math.abs(moveDir.x) > 0.55)) {
        this.throwGrabbed(moveDir);
      }
    }

    const stunned = this.hitstun > 0 || this.shieldBrokenTimer > 0;
    const controlled = !stunned && this.rollTimer <= 0 && !this.grabbing && this.landLag <= 0;

    if (controlled && extra.grabPressed && this.grabCooldown <= 0 && this.onGround) {
      this.tryGrab(opponent);
    }

    this.shielding = false;
    if (
      controlled &&
      extra.shieldPressed &&
      moveDir.length() > 0.42 &&
      this.dodgeCooldown <= 0 &&
      (this.onGround || !this.airDodgeUsed)
    ) {
      this.startDodge(moveDir);
    } else if (
      controlled &&
      extra.shieldHeld &&
      this.onGround &&
      this.shieldStun <= 0 &&
      this.shieldBrokenTimer <= 0 &&
      this.dodgeTimer <= 0
    ) {
      this.shielding = true;
      this.shieldHealth -= 20 * delta;
      if (extra.shieldPressed) this.game.onDemoEvent?.(this, 'shield');
      if (this.shieldHealth <= 0) this.breakShield();
    } else if (!extra.shieldHeld) {
      this.shieldHealth = Math.min(100, this.shieldHealth + 15 * delta);
    }

    if (this.charging) {
      if (extra.attackHeld && controlled && this.onGround && !this.shielding) {
        this.chargeTime += delta;
        this.chargeAmount = clamp((this.chargeTime - 0.16) / 0.85, 0, 1);
        if (this.chargeAmount > 0 && Math.random() < 0.55) {
          this.game.spawnChargeSpark(this.position.clone().add(new THREE.Vector3(0, 1.1, 0)), this.accent, this.chargeAmount);
        }
      } else {
        const amt = this.chargeAmount;
        this.charging = false;
        this.chargeAmount = 0;
        this.chargeTime = 0;
        if (controlled) this.releaseAttack(opponent, amt);
      }
    }

    this.hitstun = Math.max(0, this.hitstun - delta);

    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= delta;
      this.velocity.x = this.dodgeDir.x * 11.5;
      this.velocity.z = this.dodgeDir.z * 11.5;
      if (!this.onGround) this.velocity.y = Math.max(this.velocity.y, 1.5);
    } else if (controlled && !this.shielding && !this.charging) {
      const moveSign = Math.abs(moveDir.x) > 0.2 ? Math.sign(moveDir.x) : 0;
      if (Math.abs(moveDir.x) > 0.08) {
        // Trigger initial dash burst + turnaround skid dust
        if (this.onGround && moveSign !== 0 && moveSign !== this.lastMoveSign) {
          if (this.lastMoveSign !== 0 && Math.abs(this.velocity.x) > 5.0) {
            this.game.spawnDust(this.position, 0.95);
          }
          if (this.dashCooldown <= 0 && Math.abs(moveDir.x) > 0.65) {
            this.dashTimer = 0.16;
            this.dashCooldown = 0.34;
            this.velocity.x = moveSign * DASH_SPEED;
            this.game.spawnDust(this.position, 0.78);
            this.game.playSfx('dash');
          }
        }
        this.facingDir.set(Math.sign(moveDir.x), 0, 0);
        this.facing = Math.sign(moveDir.x);
      }
      this.lastMoveSign = moveSign;

      const maxSpd = this.onGround ? (this.dashTimer > 0 ? DASH_SPEED : MOVE_SPEED) : AIR_MAX_SPEED;
      const targetVx = moveDir.x * maxSpd;
      let accel = this.onGround ? 68.0 : 32.0;
      if (!this.onGround && Math.abs(this.velocity.x) > AIR_MAX_SPEED && Math.sign(targetVx) !== Math.sign(this.velocity.x)) {
        accel = 10.5;
      }
      if (this.recoveryTimer > 0) accel = 16.0;
      this.velocity.x = moveToward(this.velocity.x, targetVx, accel * delta);
      this.velocity.z = moveToward(this.velocity.z, 0, accel * delta);

      if (extra.grabPressed && this.grabCooldown <= 0 && this.onGround) {
        this.tryGrab(opponent);
      } else if (this.bufJump > 0 && extra.dropThrough && this.onGround && this.position.y > 0.4) {
        this.bufJump = 0;
        this.dropTop = this.position.y;
        this.dropTimer = 0.32;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.velocity.y = -3.2;
        this.jumpsLeft = 1;
      } else if (this.bufJump > 0 && this.jumpSquatTimer <= 0 && (this.jumpsLeft > 0 || this.coyoteTimer > 0)) {
        this.bufJump = 0;
        const groundedJump = this.onGround || this.coyoteTimer > 0;
        if (groundedJump) {
          // Ground jump enters brief jump-squat for short-hop detection
          this.jumpSquatTimer = JUMP_SQUAT_TIME;
          this.jumpSquatGrounded = true;
          this.coyoteTimer = 0;
        } else {
          // Double jump is immediate & snappy in midair
          this.velocity.y = DOUBLE_JUMP_VEL;
          this.jumpsLeft = Math.max(0, this.jumpsLeft - 1);
          this.canJumpCut = false;
          this.jumpStretch = 0.2;
          this.fastFallSparkDone = false;
          this.game.playSfx('double_jump');
          this.game.spawnDust(this.position, 0.55);
          this.squash = 0;
        }
      }

      if (this.bufAttack > 0 && this.attackCooldown <= 0 && this.pending === '' && !this.grabbing) {
        this.bufAttack = 0;
        if (this.onGround) {
          this.charging = true;
          this.chargeTime = 0;
          this.chargeAmount = 0;
          this.attackAnim = 0.2;
        } else {
          this.tryAerial(opponent);
        }
      }

      if (this.bufSpecial > 0 && this.specialCooldown <= 0 && this.pending === '' && !this.grabbing) {
        this.bufSpecial = 0;
        if (this.finalReady) {
          this.tryFinal(opponent);
        } else if (!this.onGround && (extra.specialUp || this.jumpsLeft <= 0) && !this.recoveryUsed) {
          this.tryRecovery(moveDir);
        } else {
          this.trySpecial(opponent);
        }
      }
    } else if (this.shielding || this.charging) {
      this.velocity.x = moveToward(this.velocity.x, 0, 74 * delta);
      this.velocity.z = moveToward(this.velocity.z, 0, 74 * delta);
    } else if (stunned && this.hitstun > 0) {
      const hs = Math.hypot(this.velocity.x, this.velocity.z);
      const drag = this.onGround ? 2.4 + hs * 0.018 : 0.42 + hs * 0.006;
      const f = Math.exp(-drag * delta);
      this.velocity.x *= f;
      this.velocity.z *= f;
      // Subtle active air drift control during late hitstun (DI feeling)
      if (!this.onGround && Math.abs(this.diInput.x) > 0.15) {
        this.velocity.x += this.diInput.x * 4.2 * delta;
      }
      if (this.onGround && hs < 0.6) {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }
    }

    const fallSpeed = this.velocity.y;
    this.velocity.y = Math.max(
      this.velocity.y - GRAVITY * (this.fastFalling ? 2.1 : 1.0) * delta,
      this.fastFalling ? -31.0 : -MAX_FALL,
    );
    const prevY = this.position.y;
    this.position.addScaledVector(this.velocity, delta);
    this.position.z = 0;
    this.velocity.z = 0;

    if (
      (this.onGround && this.hitstun <= 0 && this.dodgeTimer <= 0 && this.rollTimer <= 0 && moveDir.length() < 0.92) ||
      this.shielding
    ) {
      let best: Platform | null = null;
      let bestD = 1e9;
      for (const p of this.platforms) {
        if (Math.abs(prevY - p.top) < 0.1) {
          const dd = Math.hypot(this.position.x - p.centerX, this.position.z - p.centerZ);
          if (dd < bestD) {
            bestD = dd;
            best = p;
          }
        }
      }
      if (best) {
        const dx = this.position.x - best.centerX;
        const dz = this.position.z - best.centerZ;
        const d = Math.hypot(dx, dz);
        if (d > best.radius - 0.35) {
          this.position.x = best.centerX + (dx / d) * (best.radius - 0.35);
          this.position.z = 0;
        }
        if (this.shielding) {
          this.position.y = best.top;
          this.velocity.y = 0;
        }
      }
    }

    if (!this.onGround && !this.ledgeUsed && this.hitstun <= 0 && this.velocity.y < 3.5) {
      const mainPlats = this.platforms.slice(0, 3);
      for (const p of mainPlats) {
        const dx = this.position.x - p.centerX;
        const dz = this.position.z - p.centerZ;
        const dist = Math.hypot(dx, dz);
        if (this.position.y > p.top - 3.2 && this.position.y < p.top + 0.7 && dist > p.radius - 0.9 && dist < p.radius + 3.0) {
          this.ledgeUsed = true;
          this.ledgeTimer = 0.48;
          const edgeDir = new THREE.Vector3(dx, 0, dz).normalize();
          this.ledgeCenter.set(p.centerX, p.top, p.centerZ);
          this.ledgePoint.copy(this.ledgeCenter).addScaledVector(edgeDir, p.radius - 0.25);
          this.position.copy(this.ledgePoint).add(new THREE.Vector3(0, -1.15, 0));
          this.velocity.set(0, 0, 0);
          this.facingDir.copy(edgeDir).negate();
          this.facing = this.facingDir.x >= 0 ? 1 : -1;
          this.invuln = Math.max(this.invuln, 0.6);
          this.game.spawnDust(this.ledgePoint, 0.8);
          this.animate(delta);
          return;
        }
      }
    }

    let landed = false;
    if (this.velocity.y <= 0) {
      for (const p of this.platforms) {
        if (this.dropTimer > 0 && Math.abs(p.top - this.dropTop) < 0.05) continue;
        if (Math.hypot(this.position.x - p.centerX, this.position.z - p.centerZ) <= p.radius + 0.25) {
          if (prevY >= p.top - 0.02 && this.position.y <= p.top) {
            this.position.y = p.top;
            this.velocity.y = 0;
            landed = true;
            break;
          }
        }
      }
    }

    if (landed) {
      if (this.hitstun > 0 && this.techBuffer > 0) {
        this.techBuffer = 0;
        this.hitstun = 0;
        this.invuln = Math.max(this.invuln, 0.3);
        this.onGround = true;
        this.jumpsLeft = 2;
        this.recoveryUsed = false;
        this.velocity.x *= 0.25;
        this.game.spawnDust(this.position, 1.2);
        this.game.showBannerText('¡TECH!', 0.55);
      } else if (this.hitstun > 0 && this.percent >= 70 && fallSpeed < -9.0 && !this.bounceDone) {
        this.bounceDone = true;
        this.velocity.y = clamp(-fallSpeed * 0.42, 4.0, 9.0);
        this.velocity.x *= 0.72;
        this.velocity.z *= 0.72;
        this.landSquash = 0.22;
        this.hitstun = Math.max(this.hitstun, 0.28);
        this.game.spawnDust(this.position, 1.6);
      } else {
        if (!this.wasGround && fallSpeed < -4.0) {
          this.landLag = this.attackAnim > 0 && this.attackKind === 'aerial' ? 0.17 : 0.09;
        }
        this.onGround = true;
        this.jumpsLeft = 2;
        this.recoveryUsed = false;
        this.recoveryTimer = 0;
        this.airDodgeUsed = false;
        this.ledgeUsed = false;
        this.landSquash = clamp(-fallSpeed * 0.014, 0.06, 0.24);
      }
    } else if (this.onGround) {
      let supported = false;
      for (const p of this.platforms) {
        if (Math.abs(this.position.y - p.top) < 0.05 && Math.hypot(this.position.x - p.centerX, this.position.z - p.centerZ) <= p.radius + 0.25) {
          supported = true;
          break;
        }
      }
      this.onGround = supported;
      if (!supported && this.jumpsLeft === 2) this.jumpsLeft = 1;
    }

    if (this.onGround && !this.wasGround && this.velocity.y <= 0) {
      this.squash = Math.max(this.squash, this.landSquash);
      this.fastFallSparkDone = false;
      this.game.spawnDust(this.position, clamp(-fallSpeed * 0.09, 0.7, 1.4));
      if (fallSpeed < -10.5) {
        this.game.playSfx('land');
      }
    }
    this.wasGround = this.onGround;

    const hspeed = Math.hypot(this.velocity.x, this.velocity.z);
    const totalSpeed = Math.hypot(this.velocity.x, this.velocity.y);
    if (this.onGround && hspeed > 4.5) {
      this.dustTimer -= delta;
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.14;
        const back = new THREE.Vector3(this.velocity.x, 0, this.velocity.z).normalize();
        this.game.spawnDust(this.position.clone().addScaledVector(back, -0.35), 0.55);
      }
    }
    // High-velocity launch smoke/energy trails during hitstun
    if (this.hitstun > 0 && totalSpeed > 11.5) {
      this.trailTimer -= delta;
      if (this.trailTimer <= 0) {
        this.trailTimer = 0.032;
        const trailCol = this.percent >= 100 ? 0xffaa4d : 0xedf6ff;
        this.game.spawnTrail(this.position.clone().add(new THREE.Vector3(0, 1.0, 0)), trailCol, clamp(totalSpeed * 0.038, 0.45, 0.95));
      }
    }
    if (this.percent >= 105) {
      this.bruiseTimer -= delta;
      if (this.bruiseTimer <= 0) {
        this.bruiseTimer = 0.22;
        this.game.spawnSweat(this.position.clone().add(new THREE.Vector3(0, 1.9, 0)));
      }
    }
    if (this.finalReady) {
      this.auraTimer -= delta;
      if (this.auraTimer <= 0) {
        this.auraTimer = 0.09;
        this.game.spawnChargeSpark(this.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xffd940, 0.9);
      }
    }

    this.animate(delta);
  }

  public releaseAttack(opponent: FighterLike | null, amt: number): void {
    if (amt <= 0.02) {
      this.jabStage = this.jabWindow > 0 ? this.jabStage + 1 : 1;
      if (this.jabStage > 3) this.jabStage = 1;
      this.jabWindow = 0.56;
      const dmg = [4.0, 5.0, 8.0][this.jabStage - 1];
      const knk = [0.68, 0.8, 1.2][this.jabStage - 1];
      const ang = [18, 22, 48][this.jabStage - 1];
      this.tryAttack(opponent, dmg, knk, 2.2, this.jabStage % 2 === 1 ? 'punch' : 'punch2', ang);
      this.attackCooldown = this.jabStage < 3 ? 0.22 : 0.38;
      this.game.onDemoEvent?.(this, 'jab');
    } else {
      const baseDmg = this.charId === 'papita' ? 8.5 : 7.5;
      this.tryAttack(opponent, baseDmg + 15.5 * amt, 1.08 + 0.95 * amt, 2.2 + 0.55 * amt, 'kick', 34);
      if (amt >= 0.2) this.game.onDemoEvent?.(this, 'smash');
      this.game.spawnChargeSpark(
        this.position.clone().addScaledVector(this.facingDir, 1.2).add(new THREE.Vector3(0, 1.1, 0)),
        0xffe659,
        1.0,
      );
    }
  }

  public triggerBatSwing(): void {
    this.attackKind = 'kick';
    this.attackDur = 0.42;
    this.attackAnim = 0.42;
    this.attackCooldown = Math.max(this.attackCooldown, 0.5);
  }

  public triggerThrowAnim(): void {
    this.attackAnim = 0.36;
  }

  private tryAttack(
    opponent: FighterLike | null,
    damage = -1,
    knock = -1,
    reach = -1,
    kind = 'punch',
    angle = 36,
  ): void {
    if (this.attackCooldown > 0) return;
    this.attackKind = kind;
    this.attackDur = kind === 'kick' ? 0.42 : 0.34;
    this.attackCooldown = kind === 'kick' ? 0.45 : 0.31;
    this.attackAnim = this.attackDur;
    this.windup = 0.072;
    this.pending = 'attack';
    this.pendingOpp = opponent;
    this.pendingDamage = damage < 0 ? (this.charId === 'papita' ? 8 : 7) : damage;
    this.pendingKnock = knock < 0 ? (this.charId === 'papita' ? 1.08 : 1.0) : knock;
    this.pendingReach = reach < 0 ? (this.charId === 'papita' ? 2.25 : 2.05) : reach;
    this.pendingAngle = angle;
  }

  private tryAerial(opponent: FighterLike | null): void {
    this.tryAttack(opponent, 9.2, 1.14, 2.2, 'aerial', 38);
    this.velocity.y = Math.max(this.velocity.y, 1.25);
  }

  private startDodge(moveDir: THREE.Vector3): void {
    this.dodgeTimer = 0.38;
    this.dodgeCooldown = 0.62;
    this.dodgeDir.copy(moveDir).normalize();
    this.facingDir.copy(this.dodgeDir);
    this.facing = this.facingDir.x >= 0 ? 1 : -1;
    this.invuln = Math.max(this.invuln, 0.32);
    if (!this.onGround) {
      this.airDodgeUsed = true;
      this.velocity.y = Math.max(this.velocity.y, 2.0);
    }
    this.game.spawnDust(this.position, 0.9);
  }

  private breakShield(): void {
    this.shielding = false;
    this.shieldHealth = 0;
    this.shieldBrokenTimer = 2.2;
    this.charging = false;
    this.chargeAmount = 0;
    this.velocity.set(0, 0, 0);
    this.game.spawnHitSpark(this.position.clone().add(new THREE.Vector3(0, 1.3, 0)), 0x99d9ff);
    this.game.showBannerText('¡ESCUDO ROTO!', 0.9);
    this.game.playSfx('shield_break');
  }

  private tryGrab(opponent: FighterLike | null): void {
    this.grabCooldown = 0.75;
    this.attackAnim = 0.3;
    if (!opponent || opponent.invuln > 0 || opponent.respawnTimer > 0 || opponent.dead || opponent.dodgeTimer > 0 || opponent.ledgeTimer > 0) {
      return;
    }
    const toOpp = opponent.position.clone().sub(this.position);
    const dy = toOpp.y;
    toOpp.y = 0;
    if (toOpp.length() > 2.0 || Math.abs(dy) > 1.6) return;
    const dir3 = toOpp.length() > 0.05 ? toOpp.clone().normalize() : this.facingDir.clone();
    if (toOpp.length() > 0.85 && dir3.dot(this.facingDir) < 0.1) return;
    this.facingDir.copy(dir3);
    this.facing = dir3.x >= 0 ? 1 : -1;
    this.grabbing = opponent;
    this.grabAge = 0;
    opponent.grabbedBy = this;
    this.grabTimer = clamp(0.75 + opponent.percent * 0.011, 0.75, 2.0);
    opponent.grabTimer = this.grabTimer;
    opponent.shielding = false;
    opponent.charging = false;
    opponent.velocity.set(0, 0, 0);
    this.game.playSfx('grab');
    this.game.onDemoEvent?.(this, 'grab');
    this.game.spawnDust(opponent.position, 0.7);
  }

  private throwGrabbed(moveDir: THREE.Vector3): void {
    if (!this.grabbing) return;
    const victim = this.grabbing;
    this.grabbing = null;
    victim.grabbedBy = null;
    const back = Math.abs(moveDir.x) > 0.35 && Math.sign(moveDir.x) !== Math.sign(this.facingDir.x);
    const dir3 = Math.abs(moveDir.x) > 0.35 ? new THREE.Vector3(Math.sign(moveDir.x), 0, 0) : this.facingDir.clone();
    this.facingDir.copy(dir3);
    this.facing = dir3.x >= 0 ? 1 : -1;
    this.attackAnim = 0.36;
    this.attackCooldown = Math.max(this.attackCooldown, 0.35);
    victim.takeHit(back ? 10.5 : 8.5, dir3, back ? 1.4 : 1.18, this, back ? 42 : 30);
  }

  private tryRecovery(moveDir: THREE.Vector3): void {
    this.recoveryUsed = true;
    this.recoveryTimer = 0.85;
    this.specialCooldown = 0.7;
    this.specialAnim = 0.5;
    const dir3 = moveDir.length() > 0.25 ? moveDir.clone().normalize() : this.facingDir.clone();
    this.facingDir.copy(dir3);
    this.facing = dir3.x >= 0 ? 1 : -1;
    this.velocity.x = dir3.x * 6.5;
    this.velocity.z = dir3.z * 6.5;
    this.velocity.y = 16.5;
    this.jumpsLeft = 0;
    this.invuln = Math.max(this.invuln, 0.18);
    this.game.onDemoEvent?.(this, 'recovery');
    this.game.spawnTrail(this.position.clone().add(new THREE.Vector3(0, 0.8, 0)), this.accent, 0.7);
  }

  private tryFinal(opponent: FighterLike | null): void {
    this.finalReady = false;
    this.specialCooldown = 1.2;
    this.specialAnim = 0.7;
    this.game.onDemoEvent?.(this, 'final');
    this.game.activateFinal(this, opponent);
  }

  private trySpecial(opponent: FighterLike | null): void {
    if (this.specialCooldown > 0) return;
    this.specialAnim = 0.42;
    this.windup = 0.12;
    this.pendingOpp = opponent;
    this.game.onDemoEvent?.(this, 'special');
    if (this.charId === 'papita') {
      this.specialCooldown = 1.5;
      this.pending = 'roll';
    } else if (this.charId === 'mexican') {
      this.specialCooldown = 1.0;
      this.pending = 'special';
    } else if (this.charId === 'sidra') {
      this.specialCooldown = 1.25;
      this.pending = 'special';
    } else {
      this.specialCooldown = 1.15;
      this.pending = 'special';
    }
  }

  private resolvePending(): void {
    const kind = this.pending;
    const opponent = this.pendingOpp;
    this.pending = '';
    this.pendingOpp = null;
    if (kind === 'attack') {
      this.game.onAttackSwing(this, this.pendingDamage, this.pendingReach);
      if (!opponent) return;
      const toOpp = opponent.position.clone().sub(this.position);
      const dy = toOpp.y;
      toOpp.y = 0;
      const dist = toOpp.length();
      if (dist < this.pendingReach && Math.abs(dy) < 1.8) {
        const dir3 = dist > 0.05 ? toOpp.clone().normalize() : this.facingDir.clone();
        if (dist < 0.85 || dir3.dot(this.facingDir) > 0.25) {
          this.facingDir.copy(dir3);
          this.facing = dir3.x >= 0 ? 1 : -1;
          opponent.takeHit(this.pendingDamage, dir3, this.pendingKnock, this, this.pendingAngle);
        }
      }
    } else if (kind === 'special') {
      this.game.spawnProjectile(this, opponent);
    } else if (kind === 'roll') {
      this.specialAnim = 0.62;
      this.rollTimer = 0.62;
      this.rollHitDone = false;
      this.rollDir.copy(this.facingDir);
      if (opponent) {
        const toO = opponent.position.clone().sub(this.position);
        toO.y = 0;
        if (toO.length() > 0.05 && toO.length() < 7.0) {
          this.rollDir.copy(toO.normalize());
          this.facingDir.copy(this.rollDir);
          this.facing = this.rollDir.x >= 0 ? 1 : -1;
        }
      }
      this.velocity.y = Math.max(this.velocity.y, 2.2);
    }
  }

  public takeHit(
    damage: number,
    dir: THREE.Vector3,
    knockScale: number,
    attacker: FighterLike | null = null,
    launchAngleDeg = 36,
  ): boolean {
    if (this.invuln > 0 || this.respawnTimer > 0 || this.dead || this.dodgeTimer > 0 || this.ledgeTimer > 0) {
      return false;
    }
    if (this.shielding) {
      this.shieldHealth -= damage * 2.4 + knockScale * 7.0;
      this.shieldStun = 0.2;
      const bd = dir.clone();
      bd.y = 0;
      if (bd.length() > 0.05) bd.normalize();
      else bd.set(1, 0, 0);
      this.velocity.x = bd.x * 0.55;
      this.velocity.z = bd.z * 0.55;
      this.velocity.y = 0;
      this.flash = 0.1;
      this.game.spawnBlockSpark(this.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
      this.game.onBlock(attacker, this, damage, knockScale);
      if (this.shieldHealth <= 0) this.breakShield();
      return true;
    }
    this.percent = Math.min(999, this.percent + damage);
    const over = Math.max(0, this.percent - 78);
    const d = new THREE.Vector3(dir.x, 0, 0);
    if (d.length() > 0.05) d.normalize();
    else d.set(1, 0, 0);

    // Base knockback magnitude & angle (150% smash = KO, 200% normal hit = KO)
    const highOver = Math.max(0, this.percent - 150);
    let kbMag = (4.2 + this.percent * 0.075 + over * 0.165 + highOver * 0.14) * knockScale;
    let angleRad = (launchAngleDeg * Math.PI) / 180;
    const baseDir = new THREE.Vector2(d.x * Math.cos(angleRad), Math.sin(angleRad)).normalize();

    // True Directional Influence (DI): rotate launch vector up to +/-18 deg perpendicular to trajectory
    const diLen = this.diInput.length();
    if (diLen > 0.15) {
      const diNorm = this.diInput.clone().normalize();
      const cross = baseDir.x * diNorm.y - baseDir.y * diNorm.x; // perpendicular component
      const angleShift = clamp(cross, -1, 1) * (18 * Math.PI / 180);
      angleRad = clamp(angleRad + (d.x >= 0 ? angleShift : -angleShift), 0.12, Math.PI * 0.48);
      // Slight KB modulation (+/-6%) when holding toward/away from launch
      const along = baseDir.dot(diNorm);
      kbMag *= 1 + clamp(along, -1, 1) * 0.06;
    }

    this.velocity.x = d.x * Math.cos(angleRad) * kbMag;
    this.velocity.z = 0;
    this.velocity.y = Math.sin(angleRad) * kbMag + 1.85 * knockScale;
    this.lastLaunchDir.set(d.x * Math.cos(angleRad), Math.sin(angleRad)).normalize();

    // Hitstun scales clearly with knockback magnitude
    this.hitstun = clamp(0.24 + kbMag * 0.032 + this.percent * 0.0022, 0.24, 1.35);
    this.rollTimer = 0;
    this.windup = 0;
    this.jumpSquatTimer = 0;
    this.charging = false;
    this.chargeAmount = 0;
    this.shielding = false;
    this.recoveryUsed = false;
    this.recoveryTimer = 0;
    if (this.grabbing) this.grabbing.grabbedBy = null;
    this.grabbing = null;
    this.pending = '';
    this.bounceDone = false;
    this.recoil = 0.28;
    this.recoilDir.copy(d);
    this.onGround = false;
    this.jumpsLeft = Math.min(this.jumpsLeft, 1);
    this.flash = 0.2;
    const heavy = damage >= 11 || knockScale >= 1.15 || this.percent >= 100;
    this.game.spawnHitSpark(this.position.clone().add(new THREE.Vector3(0, 1.15, 0)), this.accent, heavy);
    this.game.onHit(attacker, this, damage, knockScale);
    return true;
  }

  public animate(delta: number): void {
    const now = performance.now();
    const targetRot = Math.atan2(this.facingDir.x, this.facingDir.z);
    this.model.rotation.y = lerpAngle(this.model.rotation.y, targetRot, Math.min(1, delta * 14));

    const hspeed = Math.hypot(this.velocity.x, this.velocity.z);
    const moving = this.onGround && hspeed > 0.6;
    if (moving) this.walkTime += delta * 11;
    const bob = moving ? Math.abs(Math.sin(this.walkTime)) * 0.1 : Math.sin(now * 0.003) * 0.035;
    this.bodyRoot.position.y = bob;
    this.bodyRoot.position.z = 0;

    this.squash = Math.max(0, this.squash - delta);
    let squashK = Math.sin(clamp(this.squash / 0.2, 0, 1) * Math.PI) * 0.26;
    let stretch = !this.onGround ? clamp(Math.abs(this.velocity.y) * 0.009, 0, 0.16) : 0;
    if (this.jumpStretch > 0) {
      stretch += Math.sin(clamp(this.jumpStretch / 0.18, 0, 1) * Math.PI) * 0.2;
    }
    let wind = 0;
    if (this.windup > 0) {
      wind = 1 - clamp(this.windup / 0.12, 0, 1);
      squashK += wind * 0.14;
    }
    this.bodyRoot.scale.set(1 + squashK - stretch * 0.5, 1 - squashK + stretch, 1 + squashK * 0.6);

    const hvel = new THREE.Vector3(this.velocity.x, 0, this.velocity.z);
    const accel = hvel.clone().sub(this.prevHvel).divideScalar(Math.max(delta, 0.001));
    this.prevHvel.copy(hvel);
    const side = new THREE.Vector3(-this.facingDir.z, 0, this.facingDir.x);
    const leanTarget = new THREE.Vector2(
      clamp(accel.dot(side) * 0.006, -0.3, 0.3),
      clamp(hspeed * 0.018 + accel.dot(this.facingDir) * 0.005, -0.22, 0.34),
    );
    this.lean.lerp(leanTarget, Math.min(1, delta * 8));
    this.bodyRoot.rotation.x = this.lean.y - wind * 0.28;
    this.bodyRoot.rotation.z = this.lean.x;

    if (this.attackAnim > 0 && this.windup <= 0 && this.attackKind === 'kick') {
      const kt = clamp(1 - this.attackAnim / this.attackDur, 0, 1);
      this.bodyRoot.rotation.x -= Math.sin(kt * Math.PI) * 0.22;
    }
    if (this.recoil > 0) {
      const rk = Math.sin(clamp(this.recoil / 0.28, 0, 1) * Math.PI);
      const back = this.recoilDir.clone().negate();
      this.bodyRoot.rotation.x += rk * 0.42 * back.dot(this.facingDir);
      this.bodyRoot.rotation.z += rk * 0.42 * back.dot(side);
      this.bodyRoot.position.z -= rk * 0.14;
    }
    if (this.hitstun > 0 && !this.onGround && this.percent >= 45 && this.rollTimer <= 0) {
      this.spinAngle += delta * clamp(this.percent * 0.045, 2, 9);
      this.bodyRoot.rotation.x += Math.sin(this.spinAngle) * 0.85;
      this.bodyRoot.rotation.z += Math.cos(this.spinAngle) * 0.45;
    } else if (this.onGround) {
      this.spinAngle = 0;
    }

    if (this.rollTimer > 0) {
      const rt = 1 - this.rollTimer / 0.62;
      this.bodyRoot.rotation.x = rt * Math.PI * 2 * 1.6;
      this.bodyRoot.position.y = -0.25 + Math.abs(Math.sin(rt * Math.PI * 3)) * 0.12;
      this.bodyRoot.scale.setScalar(0.92);
    } else if (this.charId === 'papita') {
      this.bodyRoot.rotation.z = moving ? Math.sin(this.walkTime) * 0.06 : 0;
    }

    let legSwing = moving ? Math.sin(this.walkTime) * 0.85 : 0;
    if (!this.onGround && this.hitstun <= 0) legSwing = 0.45;
    if (this.rollTimer > 0) legSwing = 1.2;
    this.legR.rotation.x = legSwing;
    this.legL.rotation.x = -legSwing;
    this.legR.position.z = 0.02;
    if (this.charging) {
      this.legR.rotation.x = 0.85;
    } else if (this.attackAnim > 0 && (this.attackKind === 'kick' || this.attackKind === 'aerial')) {
      if (this.windup > 0) {
        this.legR.rotation.x = 0.9;
      } else {
        const kt2 = clamp(1 - this.attackAnim / this.attackDur, 0, 1);
        const ext = Math.sin(kt2 * Math.PI);
        this.legR.rotation.x = -1.55 * ext;
        this.legR.position.z = 0.02 + ext * 0.35;
        this.legL.rotation.x = 0.35 * ext;
      }
    }

    if (this.cape) {
      if (this.charId === 'papita') {
        const flutter = Math.sin(now * 0.009 + this.walkTime * 0.7);
        this.cape.rotation.x = 0.1 + flutter * 0.07 + clamp(hspeed * 0.035, 0, 0.38);
        this.cape.rotation.z = Math.sin(now * 0.007) * 0.045;
        this.cape.position.y = 0.6 + flutter * 0.025;
        if (this.rollTimer > 0) this.cape.rotation.x += Math.sin(now * 0.025) * 0.18;
      } else if (this.charId === 'banana') {
        const flutter = Math.sin(now * 0.01 + this.walkTime * 0.85);
        this.cape.rotation.x = 0.22 + flutter * 0.09 + clamp(hspeed * 0.045, 0, 0.52);
        this.cape.rotation.z = Math.sin(now * 0.0075) * 0.06;
        if (!this.onGround) this.cape.rotation.x += 0.22;
      } else {
        this.cape.rotation.x = 0.16 + Math.sin(now * 0.006) * 0.12 + clamp(hspeed * 0.03, 0, 0.35);
      }
    }

    if (this.partner) {
      const back = -this.facing;
      const target = new THREE.Vector3(back * 1.02, moving ? Math.abs(Math.sin(this.walkTime - 0.9)) * 0.12 : 0, 0.38);
      this.partner.position.lerp(target, Math.min(1, delta * 7));
      this.partner.rotation.y = lerpAngle(this.partner.rotation.y, Math.atan2(this.facingDir.x, this.facingDir.z), Math.min(1, delta * 10));
      this.partner.visible = this.model.visible && this.respawnTimer <= 0;
      const pswing = moving ? Math.sin(this.walkTime - 0.9) * 0.8 : 0.1;
      if (this.partnerArmR && this.partnerArmL && this.partnerLegR && this.partnerLegL) {
        this.partnerArmR.rotation.x = pswing;
        this.partnerArmL.rotation.x = -pswing;
        this.partnerLegR.rotation.x = -pswing;
        this.partnerLegL.rotation.x = pswing;
      }
    }

    let groundY = -50;
    for (const p of this.platforms) {
      if (Math.hypot(this.position.x - p.centerX, this.position.z - p.centerZ) <= p.radius + 0.25 && p.top <= this.position.y + 0.05) {
        groundY = Math.max(groundY, p.top);
      }
    }
    if (groundY > -49) {
      this.shadowBlob.visible = true;
      this.shadowBlob.position.set(0, groundY - this.position.y + 0.03, 0);
      const h = clamp(this.position.y - groundY, 0, 6);
      const sc = clamp(1 - h * 0.09, 0.45, 1);
      this.shadowBlob.scale.set(sc, 0.08, sc);
    } else {
      this.shadowBlob.visible = false;
    }

    const swing = moving ? Math.sin(this.walkTime) * 0.7 : 0.12;
    let armRRot = swing;
    let armLRot = -swing;
    this.armR.position.z = 0.02;
    if (this.attackAnim > 0 && (this.attackKind === 'punch' || this.attackKind === 'punch2')) {
      if (this.windup > 0) {
        armRRot = 0.95;
      } else {
        const t = clamp(1 - this.attackAnim / this.attackDur, 0, 1);
        const ext2 = Math.sin(t * Math.PI);
        if (this.attackKind === 'punch2') {
          armLRot = -1.62 * ext2;
          armRRot = 0.55 * ext2;
        } else {
          armRRot = -1.62 * ext2;
          this.armR.position.z = 0.02 + ext2 * 0.42;
          armLRot = 0.55 * ext2;
        }
      }
    }
    if (this.specialAnim > 0 && this.rollTimer <= 0) {
      if (this.windup > 0) {
        armRRot = 1.1;
        armLRot = -0.5;
      } else {
        const t2 = clamp(1 - this.specialAnim / 0.3, 0, 1);
        armRRot = -Math.sin(t2 * Math.PI) * 2.6;
        armLRot = Math.sin(t2 * Math.PI) * 0.8;
      }
    }
    if (!this.onGround && this.hitstun <= 0) {
      armRRot = -0.7;
      armLRot = 0.7;
    }
    if (this.hitstun > 0) {
      armRRot = -2.4;
      armLRot = 2.4;
    }
    this.armR.rotation.x = armRRot;
    this.armL.rotation.x = armLRot;

    this.model.visible = this.invuln > 0 ? Math.floor(now / 110) % 2 === 0 : true;
    const baseScale = this.isBoss ? 1.82 : 1.3;
    this.model.scale.setScalar(baseScale + this.flash * 0.9);

    const bruise = clamp((this.percent - 35) / 110, 0, 1);
    const flashV = clamp(this.flash * 3, 0, 1);
    if (Math.abs(bruise - this.lastBruise) > 0.01 || Math.abs(flashV - this.lastFlash) > 0.02) {
      this.lastBruise = bruise;
      this.lastFlash = flashV;
      for (const m of this.mats) {
        m.uniforms.uBruise.value = bruise;
        m.uniforms.uFlash.value = flashV;
      }
    }

    this.shieldBubble.visible = this.shielding;
    if (this.shielding) {
      const ratio = clamp(this.shieldHealth / 100, 0, 1);
      let bs = 0.72 + (1.14 - 0.72) * ratio;
      const smat = this.shieldBubble.material as THREE.MeshBasicMaterial;
      if (ratio < 0.28) {
        bs *= 0.92 + 0.08 * Math.sin(now * 0.042);
        smat.color.setHex(0xff5247);
        smat.opacity = 0.44 + 0.1 * Math.sin(now * 0.035);
      } else if (ratio < 0.5) {
        smat.color.setHex(0xffbf40);
        smat.opacity = 0.36;
      } else {
        smat.color.setHex(0x73bfff);
        smat.opacity = 0.34;
      }
      this.shieldBubble.scale.setScalar(bs);
      this.shieldBubble.position.y = 1.25;
    }

    this.chargeGlow.visible = this.charging && this.chargeAmount > 0.02;
    if (this.chargeGlow.visible) {
      this.chargeGlow.scale.setScalar(0.8 + this.chargeAmount * 0.9 + Math.sin(now * 0.04) * 0.06);
      this.bodyRoot.position.x = (Math.random() * 2 - 1) * 0.035 * this.chargeAmount;
    } else {
      this.bodyRoot.position.x = 0;
    }

    this.finalAura.visible = this.finalReady;
    if (this.finalReady) {
      this.finalAura.rotation.y += delta * 2.6;
      const fs2 = 1 + Math.sin(now * 0.012) * 0.08;
      this.finalAura.scale.set(fs2, 1, fs2);
    }

    this.stars.visible = (this.percent >= 80 || this.shieldBrokenTimer > 0) && this.respawnTimer <= 0;
    if (this.stars.visible) {
      this.stars.rotation.y += delta * 4.5;
      const starsY = this.charId === 'papita' ? 3.78 : 2.35;
      this.stars.position.y = starsY + Math.sin(now * 0.008) * 0.07;
    }
  }

  // ------------------------------------------------ model builders --

  private mat(color: number): THREE.ShaderMaterial {
    const existing = this.matCache.get(color);
    if (existing) return existing;
    const rimColor = new THREE.Color(this.accent).lerp(new THREE.Color(0xbfdbff), 0.55).getHex();
    const m = makeRimMaterial(color, rimColor, 0.5);
    this.matCache.set(color, m);
    this.mats.push(m);
    return m;
  }

  private add(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    pos: [number, number, number],
    color: number,
    rot: [number, number, number] = [0, 0, 0],
    scl: [number, number, number] = [1, 1, 1],
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, this.mat(color));
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.scale.set(scl[0], scl[1], scl[2]);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private buildNameLabel(): void {
    const sprite = createLabelSprite(this.displayName, '#ffffff', 'rgba(20,20,52,0.92)', 2.8, 0.58, 58);
    sprite.position.set(0, this.charId === 'papita' ? 4.8 : 3.25, 0);
    this.nameLabel = sprite;
    this.group.add(sprite);
  }

  private buildModel(): void {
    const blobGeo = new THREE.SphereGeometry(0.62, 16, 8);
    const blobMat = new THREE.MeshBasicMaterial({
      color: 0x0d1f0d,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.shadowBlob = new THREE.Mesh(blobGeo, blobMat);
    this.group.add(this.shadowBlob);

    this.group.add(this.model);
    this.model.add(this.bodyRoot);

    if (this.charId === 'banana') this.buildBanana(this.bodyRoot);
    else if (this.charId === 'papita') this.buildPapita(this.bodyRoot);
    else if (this.charId === 'mexican') this.buildMexican(this.bodyRoot);
    else if (this.charId === 'sidra') this.buildSidra(this.bodyRoot);
    else this.buildFaba(this.bodyRoot);

    this.stars = new THREE.Group();
    this.stars.position.set(0, this.charId === 'papita' ? 3.78 : 2.35, 0);
    this.stars.visible = false;
    this.group.add(this.stars);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffd933 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 4), starMat);
      st.position.set(Math.cos(a) * 0.52, Math.sin(a * 2) * 0.08, Math.sin(a) * 0.52);
      st.scale.set(1.6, 0.45, 0.45);
      this.stars.add(st);
    }

    this.shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.28, 22, 14),
      new THREE.MeshBasicMaterial({ color: 0x73bfff, transparent: true, opacity: 0.34, depthWrite: false }),
    );
    this.shieldBubble.position.y = 1.25;
    this.shieldBubble.visible = false;
    this.group.add(this.shieldBubble);

    this.chargeGlow = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 18, 12),
      new THREE.MeshBasicMaterial({ color: 0xffe04d, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    this.chargeGlow.position.y = 1.2;
    this.chargeGlow.visible = false;
    this.group.add(this.chargeGlow);

    this.finalAura = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.12, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd940, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.finalAura.rotation.x = Math.PI / 2;
    this.finalAura.position.y = 0.16;
    this.finalAura.visible = false;
    this.group.add(this.finalAura);
  }

  private buildArms(parent: THREE.Object3D, sleeve: number, glove: number, y: number, spread: number): void {
    this.armR = new THREE.Group();
    this.armR.position.set(spread, y, 0);
    parent.add(this.armR);
    this.add(this.armR, new THREE.CapsuleGeometry(0.11, 0.35, 6, 8), [0.08, -0.26, 0], sleeve, [0, 0, -0.25]);
    this.add(this.armR, new THREE.SphereGeometry(0.16, 12, 8), [0.16, -0.55, 0], glove);

    this.armL = new THREE.Group();
    this.armL.position.set(-spread, y, 0);
    parent.add(this.armL);
    this.add(this.armL, new THREE.CapsuleGeometry(0.11, 0.35, 6, 8), [-0.08, -0.26, 0], sleeve, [0, 0, 0.25]);
    this.add(this.armL, new THREE.SphereGeometry(0.16, 12, 8), [-0.16, -0.55, 0], glove);
  }

  private stickLimb(parent: THREE.Object3D, pos: [number, number, number], side: number, hand: number): THREE.Group {
    const arm = new THREE.Group();
    arm.position.set(pos[0], pos[1], pos[2]);
    parent.add(arm);
    this.add(arm, new THREE.CylinderGeometry(0.028, 0.028, 0.62, 8), [side * 0.12, -0.27, 0], 0x0d0d0f, [0, 0, side * -0.38]);
    this.add(arm, new THREE.SphereGeometry(0.13, 10, 8), [side * 0.24, -0.56, 0], hand);
    return arm;
  }

  private stickLeg(parent: THREE.Object3D, pos: [number, number, number], foot: number): THREE.Group {
    const leg = new THREE.Group();
    leg.position.set(pos[0], pos[1], pos[2]);
    parent.add(leg);
    this.add(leg, new THREE.CylinderGeometry(0.03, 0.03, 0.52, 8), [0, -0.24, 0], 0x0d0d0f);
    this.add(leg, new THREE.SphereGeometry(0.14, 10, 8), [0, -0.5, 0.06], foot, [0, 0, 0], [0.9, 0.6, 1.35]);
    return leg;
  }

  private buildFace(parent: THREE.Object3D, eyeY: number, eyeZ: number, spread: number): void {
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      this.add(parent, new THREE.SphereGeometry(0.105, 10, 8), [s * spread, eyeY, eyeZ], 0xffffff);
      this.add(parent, new THREE.SphereGeometry(0.055, 8, 6), [s * spread, eyeY, eyeZ + 0.075], 0x141424);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), glintMat);
      glint.position.set(s * spread + 0.025, eyeY + 0.035, eyeZ + 0.125);
      parent.add(glint);
      this.add(parent, new THREE.SphereGeometry(0.085, 8, 6), [s * (spread + 0.17), eyeY - 0.17, eyeZ - 0.02], 0xff9e99, [0, 0, 0], [1, 0.7, 0.45]);
    }
  }

  private drawnFace(parent: THREE.Object3D, eyeY: number, eyeZ: number, spread: number, serious = false): void {
    const black = 0x0d0d0f;
    for (const s of [-1, 1]) {
      this.add(parent, new THREE.CapsuleGeometry(0.035, 0.35, 6, 8), [s * spread, eyeY, eyeZ], black, [0, 0, 0], [1, 1, 0.45]);
    }
    if (serious) {
      this.add(parent, new THREE.BoxGeometry(0.42, 0.055, 0.04), [0, eyeY - 0.42, eyeZ], black);
    } else {
      const pts: Array<[number, number]> = [
        [0.24, 0.1],
        [-0.24, 0.1],
      ];
      for (let i = 1; i <= 10; i++) {
        const a = (Math.PI * i) / 10;
        pts.push([-Math.cos(a) * 0.24, 0.1 - Math.sin(a) * 0.28]);
      }
      this.add(parent, extrudeProfile(pts, 0.04), [0, eyeY - 0.38, eyeZ], black);
    }
  }

  private buildBanana(parent: THREE.Group): void {
    const yellow = 0xfce029;
    const yellowSoft = 0xf2d21d;
    const limeGreen = 0x7fd11f;
    const limeTip = 0x6abf15;
    const stemDark = 0x3b6e0d;
    const bootBrown = 0x9b683b;
    const bootCuff = 0xad7848;
    const bootSole = 0x6d4522;
    const browDark = 0x302216;
    const pupilDark = 0x261c14;
    const red = 0xdc1e28;
    const redDark = 0xa3101a;
    const gold = 0xffcf33;

    // 1) Flowing Hero Cape (pivoted at upper shoulders behind the backpack!)
    const capePivot = new THREE.Group();
    capePivot.position.set(0, 1.52, -0.34);
    parent.add(capePivot);
    const capePts: Array<[number, number]> = [
      [-0.78, -1.08],
      [-0.48, -1.24],
      [-0.18, -1.06],
      [0.08, -1.26],
      [0.36, -1.08],
      [0.72, -1.16],
      [0.54, -0.02],
      [0.34, 0.08],
      [-0.34, 0.08],
      [-0.54, -0.02],
    ];
    this.add(capePivot, extrudeProfile(capePts, 0.065), [0, -0.02, -0.18], red);
    for (const s of [-1, 1]) {
      this.add(capePivot, new THREE.BoxGeometry(0.24, 1.06, 0.045), [s * 0.54, -0.54, -0.13], redDark, [0, s * -0.32, s * -0.06]);
    }
    // Gold shoulder clasps anchoring cape over the backpack seam
    for (const s of [-1, 1]) {
      this.add(capePivot, new THREE.SphereGeometry(0.085, 10, 8), [s * 0.34, 0.06, 0.14], gold, [0, 0, 0], [1, 1, 0.55]);
    }
    this.cape = capePivot;

    // 2) Smooth curved banana body (green bottom tip -> bright yellow body -> green top neck)
    const bodyCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.44, 0.42),   // bottom green tip sweeping forward
      new THREE.Vector3(0, 0.68, 0.2),    // lower curve
      new THREE.Vector3(0, 0.98, 0.02),   // plump belly
      new THREE.Vector3(0, 1.32, -0.04),  // chest
      new THREE.Vector3(0, 1.62, -0.08),  // face area
      new THREE.Vector3(0, 1.88, -0.15),  // upper lime neck
      new THREE.Vector3(0, 2.08, -0.24),  // top flared green stem
    ]);
    const colorTip = new THREE.Color(limeTip);
    const colorLime = new THREE.Color(limeGreen);
    const colorYel = new THREE.Color(yellow);
    const colorMid = new THREE.Color(yellowSoft);
    const segs = 12;
    const sampleRadius = (t: number): number => {
      if (t < 0.08) return 0.11 + (t / 0.08) * 0.12;
      if (t < 0.48) return 0.23 + Math.sin(((t - 0.08) / 0.4) * Math.PI * 0.6) * 0.22;
      if (t < 0.8) return 0.44 - ((t - 0.48) / 0.32) * 0.14;
      if (t < 0.94) return 0.3 - ((t - 0.8) / 0.14) * 0.18;
      return 0.12 + ((t - 0.94) / 0.06) * 0.035;
    };
    const sampleColor = (t: number): number => {
      const c = new THREE.Color();
      if (t < 0.16) c.copy(colorTip).lerp(colorLime, t / 0.16);
      else if (t < 0.32) c.copy(colorLime).lerp(colorYel, (t - 0.16) / 0.16);
      else if (t < 0.72) c.copy(colorYel).lerp(colorMid, Math.sin(((t - 0.32) / 0.4) * Math.PI) * 0.18);
      else if (t < 0.86) c.copy(colorYel).lerp(colorLime, (t - 0.72) / 0.14);
      else c.copy(colorLime).lerp(colorTip, (t - 0.86) / 0.14);
      return c.getHex();
    };
    // Smooth rounded bottom green tip sphere
    const botPt = bodyCurve.getPoint(0);
    this.add(parent, new THREE.SphereGeometry(0.115, 14, 10), [botPt.x, botPt.y, botPt.z], limeTip, [0.4, 0, 0], [0.98, 1.15, 1.05]);
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const tm = (t0 + t1) * 0.5;
      const p0 = bodyCurve.getPoint(t0);
      const p1 = bodyCurve.getPoint(t1);
      const dir = new THREE.Vector3().subVectors(p1, p0);
      const len = dir.length();
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
      const euler = new THREE.Euler().setFromQuaternion(quat);
      const col = sampleColor(tm);
      const r0 = sampleRadius(t0);
      const r1 = sampleRadius(t1);
      // Slight scaleZ plumpness for classic rounded cartoon banana volume
      this.add(
        parent,
        new THREE.CylinderGeometry(r1, r0, len * 1.14, 16),
        [(p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5, (p0.z + p1.z) * 0.5],
        col,
        [euler.x, euler.y, euler.z],
        [0.95, 1, 1.03],
      );
    }
    // Hollow recessed green stem opening at peak
    const topPt = bodyCurve.getPoint(1);
    const topTan = bodyCurve.getTangent(1).normalize();
    const stemQuat = new THREE.Quaternion().setFromUnitVectors(up, topTan);
    const stemEuler = new THREE.Euler().setFromQuaternion(stemQuat);
    const stemRim = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.036, 8, 16), this.mat(limeTip));
    stemRim.position.copy(topPt);
    stemRim.rotation.copy(stemEuler);
    stemRim.rotateX(Math.PI / 2);
    parent.add(stemRim);
    const stemHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 0.04, 12),
      new THREE.MeshBasicMaterial({ color: stemDark }),
    );
    stemHole.position.copy(topPt).addScaledVector(topTan, -0.01);
    stemHole.rotation.copy(stemEuler);
    parent.add(stemHole);

    // 3) Expressive Face (matching reference image: close oval eyes, droopy lids, thick brows, big green nose, smile)
    const eyeY = 1.66;
    const eyeZ = 0.285;
    const eyeSpread = 0.115;
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      // Plump vertical white oval eye
      this.add(parent, new THREE.SphereGeometry(0.125, 12, 10), [s * eyeSpread, eyeY, eyeZ], 0xffffff, [0, 0, s * -0.06], [0.88, 1.24, 0.58]);
      // Half-drooped yellow upper eyelid for confident friendly smirk
      this.add(
        parent,
        new THREE.SphereGeometry(0.132, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
        [s * eyeSpread, eyeY + 0.025, eyeZ + 0.006],
        yellow,
        [0.14, 0, s * -0.1],
        [0.9, 1.15, 0.62],
      );
      // Dark brown pupil + bright specular glint
      this.add(parent, new THREE.SphereGeometry(0.06, 10, 8), [s * eyeSpread * 0.92, eyeY - 0.025, eyeZ + 0.066], pupilDark, [0, 0, 0], [0.88, 1.16, 0.35]);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), glintMat);
      glint.position.set(s * eyeSpread * 0.92 + 0.022, eyeY + 0.005, eyeZ + 0.09);
      parent.add(glint);
      // Thick dark brown curved floating eyebrow
      this.add(parent, new THREE.CapsuleGeometry(0.036, 0.14, 6, 8), [s * 0.145, eyeY + 0.225, eyeZ - 0.015], browDark, [0, 0, Math.PI / 2 + s * -0.22], [1, 1, 0.68]);
    }
    // Iconic bulbous bright green-lime round nose
    this.add(parent, new THREE.SphereGeometry(0.145, 14, 10), [0, 1.485, 0.425], limeGreen, [0, 0, 0], [1.06, 0.94, 0.98]);
    // Confident warm sideways smile arc right beneath nose
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.022, 8, 16, Math.PI * 0.72), this.mat(browDark));
    smile.position.set(0.04, 1.41, 0.355);
    smile.rotation.set(0.15, 0.18, Math.PI + 0.55);
    parent.add(smile);

    // 4) Brown Explorer Backpack & Curved Shoulder Straps (tucked neatly under the cape!)
    const pack = new THREE.Group();
    pack.position.set(0, 1.24, -0.34);
    pack.rotation.x = 0.08;
    parent.add(pack);
    this.add(pack, new THREE.BoxGeometry(0.56, 0.66, 0.28), [0, 0, 0], bootBrown);
    this.add(pack, new THREE.SphereGeometry(0.28, 12, 8), [0, 0.26, -0.02], bootCuff, [0, 0, 0], [1.04, 0.52, 0.62]);
    this.add(pack, new THREE.BoxGeometry(0.42, 0.28, 0.1), [0, -0.14, -0.15], bootSole);
    for (const s of [-1, 1]) {
      // Rounded shoulder strap looping over each side of the banana chest to the backpack
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 8, 16, Math.PI * 1.15), this.mat(bootBrown));
      strap.position.set(s * 0.34, 1.24, -0.02);
      strap.rotation.set(0, Math.PI / 2 + s * 0.16, -0.2);
      strap.scale.set(1.18, 1.25, 1);
      parent.add(strap);
    }

    // 5) Yellow Curved Arms & Plump Cartoon Hands (tucked forward like gripping straps at rest)
    const buildCartoonHand = (arm: THREE.Group, side: number) => {
      this.add(arm, new THREE.CapsuleGeometry(0.082, 0.34, 6, 8), [side * 0.09, -0.2, 0.06], yellow, [0.35, 0, side * -0.35]);
      // Forearm curving forward toward chest/straps
      this.add(arm, new THREE.CapsuleGeometry(0.078, 0.24, 6, 8), [side * 0.12, -0.36, 0.22], yellow, [1.22, 0, side * 0.22]);
      const hand = new THREE.Group();
      hand.position.set(side * 0.05, -0.34, 0.36);
      arm.add(hand);
      this.add(hand, new THREE.SphereGeometry(0.115, 10, 8), [0, 0, 0], yellow, [0, 0, 0], [1.0, 0.95, 1.0]);
      // Three plump curled knuckles + thumb
      for (const fi of [-0.055, 0, 0.055]) {
        this.add(hand, new THREE.SphereGeometry(0.046, 8, 6), [side * -0.04, fi, 0.085], yellowSoft);
      }
      this.add(hand, new THREE.SphereGeometry(0.044, 8, 6), [side * -0.075, 0.075, 0.02], yellowSoft);
    };
    this.armR = new THREE.Group();
    this.armR.position.set(0.36, 1.38, -0.02);
    parent.add(this.armR);
    buildCartoonHand(this.armR, 1);

    this.armL = new THREE.Group();
    this.armL.position.set(-0.36, 1.38, -0.02);
    parent.add(this.armL);
    buildCartoonHand(this.armL, -1);

    // 6) Slender Yellow Legs & Chunky Brown Explorer Boots (bottom resting on y = 0)
    const buildExplorerBoot = (leg: THREE.Group) => {
      // Yellow cylindrical leg descending from banana underside
      this.add(leg, new THREE.CylinderGeometry(0.072, 0.068, 0.34, 10), [0, -0.15, 0], yellow);
      // Rolled rounded cuff collar
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.044, 8, 16), this.mat(bootCuff));
      cuff.position.set(0, -0.29, 0.0);
      cuff.rotation.x = Math.PI / 2;
      leg.add(cuff);
      // Boot ankle shaft
      this.add(leg, new THREE.CylinderGeometry(0.132, 0.145, 0.24, 12), [0, -0.4, 0.0], bootBrown);
      // Plump rounded explorer toe dome
      this.add(leg, new THREE.SphereGeometry(0.162, 12, 10), [0, -0.47, 0.13], bootBrown, [0, 0, 0], [0.98, 0.72, 1.34]);
      // Thick darker brown explorer sole resting flush on ground (y = -0.56 relative to pivot)
      this.add(leg, new THREE.BoxGeometry(0.28, 0.075, 0.44), [0, -0.535, 0.1], bootSole);
    };

    this.legR = new THREE.Group();
    this.legR.position.set(0.18, 0.57, -0.04);
    parent.add(this.legR);
    buildExplorerBoot(this.legR);

    this.legL = new THREE.Group();
    this.legL.position.set(-0.18, 0.57, -0.04);
    parent.add(this.legL);
    buildExplorerBoot(this.legL);
  }

  private buildFaba(parent: THREE.Group): void {
    const cream = 0xf0dea8;
    const creamDark = 0xd1b87a;
    const green = 0x4dad47;
    const red = 0xc72924;
    const brown = 0x6b4524;

    this.add(parent, new THREE.SphereGeometry(0.58, 16, 12), [0, 1.02, 0], cream, [0, 0, 0.08], [0.95, 1.28, 0.78]);
    this.add(parent, new THREE.CapsuleGeometry(0.07, 0.5, 6, 8), [0.3, 1.05, 0.4], brown, [0.15, 0, -0.18]);
    this.add(parent, new THREE.CapsuleGeometry(0.05, 0.8, 6, 8), [-0.38, 1.0, 0.3], creamDark, [0, 0, 0.22]);
    this.add(parent, new THREE.CylinderGeometry(0.035, 0.05, 0.3, 8), [-0.05, 1.86, 0], green, [0, 0, 0.25]);
    this.add(parent, new THREE.SphereGeometry(0.2, 10, 8), [-0.26, 2.02, 0], green, [0, 0, 0.7], [1.25, 0.45, 0.6]);
    this.add(parent, new THREE.SphereGeometry(0.17, 10, 8), [0.14, 2.06, 0], 0x6bcc57, [0, 0, -0.6], [1.25, 0.45, 0.6]);
    // Montera picona
    this.add(parent, new THREE.SphereGeometry(0.34, 12, 8), [0.34, 1.72, -0.05], 0x1f1f29, [0, 0, -0.35], [1, 0.62, 1]);
    this.add(parent, new THREE.CylinderGeometry(0.02, 0.13, 0.42, 10), [0.58, 1.88, -0.05], 0x1f1f29, [0, 0, -1.15]);
    this.buildFace(parent, 1.38, 0.44, 0.19);
    this.add(parent, new THREE.SphereGeometry(0.09, 10, 8), [0, 1.24, 0.48], 0xf2b88c);
    for (const s of [-1, 1]) {
      this.add(parent, new THREE.SphereGeometry(0.16, 10, 8), [s * 0.17, 1.12, 0.44], 0x40291a, [0, 0, s * -0.45], [1.35, 0.5, 0.55]);
    }
    // Open mouth + playful tongue sticking out
    this.add(parent, new THREE.SphereGeometry(0.12, 10, 8), [0, 0.96, 0.44], 0x2a1414, [0, 0, 0], [1.25, 0.8, 0.5]);
    this.add(parent, new THREE.CapsuleGeometry(0.065, 0.14, 6, 8), [0.02, 0.89, 0.5], 0xf25c7a, [0.42, 0, -0.08], [1.1, 1.0, 0.65]);
    this.add(parent, new THREE.TorusGeometry(0.37, 0.07, 8, 18), [0, 0.72, 0], red, [Math.PI / 2, 0, 0]);
    this.add(parent, new THREE.BoxGeometry(0.2, 0.42, 0.06), [0.24, 0.48, 0.38], red, [0.1, 0, -0.2]);
    this.buildArms(parent, green, cream, 1.18, 0.52);

    this.legR = new THREE.Group();
    this.legR.position.set(0.22, 0.42, 0.02);
    parent.add(this.legR);
    this.add(this.legR, new THREE.CapsuleGeometry(0.1, 0.14, 6, 8), [0, -0.17, 0], 0x403359);
    this.add(this.legR, new THREE.BoxGeometry(0.26, 0.16, 0.44), [0, -0.33, 0.08], brown);
    this.add(this.legR, new THREE.BoxGeometry(0.26, 0.1, 0.12), [0, -0.39, -0.1], brown);

    this.legL = new THREE.Group();
    this.legL.position.set(-0.22, 0.42, 0.02);
    parent.add(this.legL);
    this.add(this.legL, new THREE.CapsuleGeometry(0.1, 0.14, 6, 8), [0, -0.17, 0], 0x403359);
    this.add(this.legL, new THREE.BoxGeometry(0.26, 0.16, 0.44), [0, -0.33, 0.08], brown);
    this.add(this.legL, new THREE.BoxGeometry(0.26, 0.1, 0.12), [0, -0.39, -0.1], brown);
  }

  private buildPapita(parent: THREE.Group): void {
    const potato = 0xd4a659;
    const black = 0x0c0c0e;
    const blue = 0x0d7ae0;
    const red = 0xe0141a;
    const redDark = 0x9e0a12;

    const capePts: Array<[number, number]> = [
      [-1.05, -0.34],
      [-0.79, -0.56],
      [-0.48, -0.31],
      [-0.17, -0.58],
      [0.13, -0.31],
      [0.44, -0.56],
      [0.74, -0.31],
      [1.05, -0.38],
      [0.98, 0.46],
      [0.68, 0.58],
      [-0.68, 0.58],
      [-0.98, 0.46],
    ];
    this.cape = this.add(parent, extrudeProfile(capePts, 0.09), [0, 0.6, -0.36], red);
    for (const s of [-1, 1]) {
      this.add(this.cape, new THREE.BoxGeometry(0.34, 1.04, 0.05), [s * 0.82, -0.04, 0.075], redDark, [0, s * -0.38, s * 0.05]);
    }

    // Potato body-head
    this.add(parent, extrudeProfile(roundedTaperProfile(0.56, 0.72, 0.92, 1.03), 0.78), [0, 1.55, 0], potato);

    // Tall black top hat
    const hatPts: Array<[number, number]> = [
      [-0.5, -0.34],
      [0.5, -0.34],
      [0.74, 0.34],
      [-0.74, 0.34],
    ];
    const hat = this.add(parent, extrudeProfile(hatPts, 0.82), [0, 2.52, 0], black);
    hat.castShadow = false;
    const hatTop = this.add(parent, new THREE.BoxGeometry(1.5, 0.07, 0.84), [0, 2.87, 0], 0x1a1a1f);
    hatTop.castShadow = false;

    // Closed vertical black line eyes
    for (const s of [-1, 1]) {
      this.add(parent, new THREE.CapsuleGeometry(0.038, 0.45, 6, 8), [s * 0.22, 1.82, 0.405], black, [0, 0, s * -0.06], [1, 1, 0.45]);
    }

    // Big open black smile crescent
    const mouthPts: Array<[number, number]> = [
      [0.27, 0.13],
      [-0.27, 0.13],
    ];
    for (let i = 1; i <= 12; i++) {
      const a = (Math.PI * i) / 12;
      mouthPts.push([-Math.cos(a) * 0.27, 0.13 - Math.sin(a) * 0.34]);
    }
    this.add(parent, extrudeProfile(mouthPts, 0.045), [0.03, 1.34, 0.405], black);

    // Blue trapezoid chest + inverted red triangle emblem + P
    const chestPts: Array<[number, number]> = [
      [-0.36, -0.28],
      [0.36, -0.28],
      [0.55, 0.28],
      [-0.55, 0.28],
    ];
    this.add(parent, extrudeProfile(chestPts, 0.2), [0, 0.74, 0.31], blue);
    this.add(
      parent,
      extrudeProfile(
        [
          [0, -0.31],
          [0.34, 0.22],
          [-0.34, 0.22],
        ],
        0.04,
      ),
      [0, 0.75, 0.425],
      black,
    );
    this.add(
      parent,
      extrudeProfile(
        [
          [0, -0.26],
          [0.28, 0.17],
          [-0.28, 0.17],
        ],
        0.04,
      ),
      [0, 0.75, 0.45],
      red,
    );
    const pMesh = createTextPlane('P', '#0d0d10', 0.36, 0.24, 150);
    pMesh.position.set(0, 0.79, 0.485);
    parent.add(pMesh);

    this.armR = this.stickLimb(parent, [0.57, 1.02, 0.02], 1, blue);
    this.armL = this.stickLimb(parent, [-0.57, 1.02, 0.02], -1, blue);
    this.legR = this.stickLeg(parent, [0.25, 0.58, 0.02], blue);
    this.legL = this.stickLeg(parent, [-0.25, 0.58, 0.02], blue);
  }

  private buildMexican(parent: THREE.Group): void {
    const tortilla = 0xf5c76b;
    const tortillaDark = 0xe0a34d;
    const black = 0x0d0d0f;

    const tacoPts: Array<[number, number]> = [[-0.72, 0]];
    for (let i = 1; i <= 15; i++) {
      const a = Math.PI - (Math.PI * i) / 15;
      tacoPts.push([Math.cos(a) * 0.72, Math.sin(a) * 0.78]);
    }
    tacoPts.push([0.72, 0]);
    this.add(parent, extrudeProfile(tacoPts, 0.52), [0, 0.62, 0], tortilla);

    const fillColors = [0x59c74d, 0xe63829, 0xffc733, 0x59c74d];
    for (let i = 0; i < 9; i++) {
      const a = Math.PI - (Math.PI * i) / 8;
      this.add(
        parent,
        new THREE.SphereGeometry(0.15, 10, 8),
        [Math.cos(a) * 0.7, 0.62 + Math.sin(a) * 0.78, 0.05],
        fillColors[i % fillColors.length],
        [0, 0, 0],
        [1.15, 0.8, 0.9],
      );
    }
    for (const pos of [
      [-0.42, 0.82, 0.27],
      [0.45, 0.95, 0.27],
      [0.1, 0.72, 0.27],
    ] as Array<[number, number, number]>) {
      this.add(parent, new THREE.SphereGeometry(0.09, 8, 6), pos, tortillaDark, [0, 0, 0], [1, 0.8, 0.3]);
    }
    this.drawnFace(parent, 1.12, 0.28, 0.2);
    this.armR = this.stickLimb(parent, [0.66, 0.85, 0.02], 1, 0xe63829);
    this.armL = this.stickLimb(parent, [-0.66, 0.85, 0.02], -1, 0x59c74d);
    this.legR = this.stickLeg(parent, [0.3, 0.56, 0.02], black);
    this.legL = this.stickLeg(parent, [-0.3, 0.56, 0.02], black);

    // Nacho partner trailing behind
    this.partner = new THREE.Group();
    this.partner.position.set(-1.02, 0, 0.38);
    this.group.add(this.partner);
    this.add(
      this.partner,
      extrudeProfile(
        [
          [-0.55, 0],
          [0.55, 0],
          [0.05, 1.05],
        ],
        0.34,
      ),
      [0, 0.52, 0],
      0xfad173,
    );
    for (const pos of [
      [-0.2, 0.72, 0.18],
      [0.22, 0.9, 0.18],
      [0.02, 1.18, 0.18],
    ] as Array<[number, number, number]>) {
      this.add(this.partner, new THREE.SphereGeometry(0.07, 8, 6), pos, tortillaDark, [0, 0, 0], [1, 0.8, 0.3]);
    }
    this.add(this.partner, new THREE.SphereGeometry(0.16, 10, 8), [0.05, 1.52, 0], 0xe0291f, [0, 0, 0], [1, 0.75, 0.8]);
    this.drawnFace(this.partner, 1.02, 0.19, 0.16);
    this.partnerArmR = this.stickLimb(this.partner, [0.48, 0.78, 0.02], 1, 0xffc733);
    this.partnerArmL = this.stickLimb(this.partner, [-0.48, 0.78, 0.02], -1, 0xe63829);
    this.partnerLegR = this.stickLeg(this.partner, [0.24, 0.52, 0.02], black);
    this.partnerLegL = this.stickLeg(this.partner, [-0.24, 0.52, 0.02], black);
  }

  private buildSidra(parent: THREE.Group): void {
    const glass = 0x216b38;
    const black = 0x0d0d0f;
    const bottlePts: Array<[number, number]> = [
      [-0.5, 0],
      [0.5, 0],
      [0.52, 0.85],
      [0.34, 1.22],
      [0.19, 1.38],
      [0.19, 1.78],
      [-0.19, 1.78],
      [-0.19, 1.38],
      [-0.34, 1.22],
      [-0.52, 0.85],
    ];
    this.add(parent, extrudeProfile(bottlePts, 0.62), [0, 0.5, 0], glass);
    this.add(parent, new THREE.BoxGeometry(0.13, 1.15, 0.04), [-0.3, 1.05, 0.32], 0x8cd999);
    this.add(parent, new THREE.CylinderGeometry(0.21, 0.21, 0.24, 12), [0, 2.4, 0], 0xd1a86b);
    this.add(parent, new THREE.CylinderGeometry(0.23, 0.23, 0.12, 12), [0, 2.28, 0], 0xc72424);
    this.add(parent, new THREE.BoxGeometry(0.78, 0.72, 0.05), [0, 0.92, 0.32], 0xf5e8c2);
    this.add(parent, new THREE.SphereGeometry(0.15, 10, 8), [0, 1.12, 0.37], 0xd92924, [0, 0, 0], [1, 0.92, 0.45]);
    this.add(parent, new THREE.SphereGeometry(0.08, 8, 6), [0.1, 1.28, 0.37], 0x4db34d, [0, 0, -0.6], [1.3, 0.5, 0.4]);
    const labelPlane = createTextPlane('SIDRA', '#144d29', 0.68, 0.34, 72);
    labelPlane.position.set(0, 0.77, 0.36);
    parent.add(labelPlane);
    this.drawnFace(parent, 1.72, 0.33, 0.17, true);
    this.armR = this.stickLimb(parent, [0.52, 1.25, 0.02], 1, 0xd92924);
    this.armL = this.stickLimb(parent, [-0.52, 1.25, 0.02], -1, 0xd92924);
    this.legR = this.stickLeg(parent, [0.26, 0.54, 0.02], black);
    this.legL = this.stickLeg(parent, [-0.26, 0.54, 0.02], black);
  }
}
