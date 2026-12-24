import * as THREE from 'three';
import type { FighterLike, GameHost } from './types';

export type ProjectileKind = 'boomerang' | 'faba' | 'jalapeno' | 'cider';

export class Projectile {
  public group = new THREE.Group();
  public kind: ProjectileKind;
  public owner: FighterLike;
  public target: FighterLike | null;
  public velocity = new THREE.Vector3();
  public life = 0;
  public hasHit = false;
  private spin = 0;
  private returning = false;
  private trailTimer = 0;
  private game: GameHost;

  constructor(kind: ProjectileKind, owner: FighterLike, target: FighterLike | null, game: GameHost) {
    this.kind = kind;
    this.owner = owner;
    this.target = target;
    this.game = game;

    const dir = owner.facingDir.clone();
    this.group.position.copy(owner.position).addScaledVector(dir, 0.7).add(new THREE.Vector3(0, 1.35, 0));
    this.group.rotation.y = Math.atan2(dir.x, dir.z);

    if (kind === 'boomerang') {
      this.velocity.copy(dir).multiplyScalar(15.0).add(new THREE.Vector3(0, 1.2, 0));
      this.life = 1.7;
      this.buildBoomerang();
    } else if (kind === 'jalapeno') {
      this.velocity.copy(dir).multiplyScalar(13.5).add(new THREE.Vector3(0, 5.5, 0));
      this.life = 1.8;
      this.buildJalapeno();
    } else if (kind === 'cider') {
      this.group.position.copy(owner.position).addScaledVector(dir, 0.5).add(new THREE.Vector3(0, 2.1, 0));
      this.velocity.copy(dir).multiplyScalar(8.0).add(new THREE.Vector3(0, 5.5, 0));
      this.life = 2.2;
      this.buildCider();
    } else {
      this.velocity.copy(dir).multiplyScalar(7.5).add(new THREE.Vector3(0, 9.5, 0));
      this.life = 2.4;
      this.buildFaba();
    }
  }

  public step(delta: number): boolean {
    this.life -= delta;
    if (this.life <= 0) return false;
    this.spin += delta * 16.0;

    if (this.kind === 'boomerang') {
      if (!this.returning && this.life < 1.15) {
        this.returning = true;
      }
      if (this.returning && !this.owner.dead) {
        const toOwner = this.owner.position.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(this.group.position);
        if (toOwner.length() < 0.55) return false;
        const desired = toOwner.normalize().multiplyScalar(16.0);
        this.velocity.lerp(desired, Math.min(1, delta * 5.0));
      }
      this.group.rotation.z = this.spin;
    } else {
      this.velocity.y -= (this.kind === 'cider' ? 17.0 : 24.0) * delta;
      this.group.rotation.z -= delta * 7.0 * Math.sign(this.velocity.x || 1);
      if (this.group.position.y < -6.0) return false;
    }

    this.group.position.addScaledVector(this.velocity, delta);

    if (!this.hasHit && this.game.tryProjectileHitItem(this.group.position, this.owner, this.damage())) {
      this.hasHit = true;
      if (this.kind !== 'boomerang') return false;
    }

    if (this.kind === 'boomerang') {
      this.trailTimer -= delta;
      if (this.trailTimer <= 0) {
        this.trailTimer = 0.03;
        this.game.spawnTrail(this.group.position, 0xffd41f, 0.42);
      }
    }

    if (!this.hasHit && this.target) {
      const center = this.target.position.clone().add(new THREE.Vector3(0, 1.05, 0));
      if (this.group.position.distanceTo(center) < (this.kind === 'cider' ? 1.2 : 0.85)) {
        const dir = new THREE.Vector3(this.velocity.x, 0, this.velocity.z);
        if (dir.length() > 0.05) dir.normalize();
        else dir.set(1, 0, 0);
        if (this.target.takeHit(this.damage(), dir, this.knock(), this.owner)) {
          this.hasHit = true;
          if (this.kind !== 'boomerang') return false;
        }
      }
    }

    return true;
  }

  private damage(): number {
    switch (this.kind) {
      case 'boomerang':
        return 9.0;
      case 'jalapeno':
        return 8.0;
      case 'cider':
        return 6.0;
      default:
        return 11.0;
    }
  }

  private knock(): number {
    switch (this.kind) {
      case 'boomerang':
        return 0.8;
      case 'jalapeno':
        return 0.75;
      case 'cider':
        return 1.0;
      default:
        return 1.0;
    }
  }

  private add(
    geo: THREE.BufferGeometry,
    pos: [number, number, number],
    color: number,
    rot: [number, number, number] = [0, 0, 0],
    scl: [number, number, number] = [1, 1, 1],
  ): void {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.scale.set(scl[0], scl[1], scl[2]);
    this.group.add(mesh);
  }

  private buildBoomerang(): void {
    const yellow = 0xffd41f;
    this.add(new THREE.SphereGeometry(0.2, 12, 8), [-0.3, -0.16, 0], yellow, [0, 0, 0], [1.3, 0.75, 0.6]);
    this.add(new THREE.SphereGeometry(0.22, 12, 8), [0, 0.1, 0], yellow, [0, 0, 0], [1.3, 0.75, 0.6]);
    this.add(new THREE.SphereGeometry(0.2, 12, 8), [0.3, -0.16, 0], yellow, [0, 0, 0], [1.3, 0.75, 0.6]);
    this.add(new THREE.SphereGeometry(0.09, 10, 8), [0, 0.1, 0.1], 0x66401a);
  }

  private buildFaba(): void {
    this.add(new THREE.SphereGeometry(0.34, 14, 10), [0, 0, 0], 0xf0dea8, [0, 0, 0], [0.95, 1.25, 0.8]);
    this.add(new THREE.CapsuleGeometry(0.05, 0.32, 6, 8), [0.17, 0, 0.24], 0x6b4524, [0.1, 0, -0.15]);
  }

  private buildJalapeno(): void {
    const green = 0x299e33;
    this.add(new THREE.SphereGeometry(0.2, 12, 8), [-0.22, 0.1, 0], green, [0, 0, 0], [1.25, 0.8, 0.8]);
    this.add(new THREE.SphereGeometry(0.17, 12, 8), [0.08, -0.02, 0], green, [0, 0, 0], [1.25, 0.8, 0.8]);
    this.add(new THREE.SphereGeometry(0.12, 12, 8), [0.34, -0.16, 0], 0xd93324, [0, 0, 0], [1.2, 0.75, 0.75]);
    this.add(new THREE.CapsuleGeometry(0.045, 0.21, 6, 8), [-0.42, 0.24, 0], 0x1a6b24, [0, 0, 0.9]);
  }

  private buildCider(): void {
    const cider = 0xfad973;
    for (let i = 0; i < 5; i++) {
      this.add(
        new THREE.SphereGeometry(0.16 - i * 0.012, 12, 8),
        [-i * 0.24, i * 0.1, 0],
        cider,
        [0, 0, 0],
        [1.3, 0.85, 0.85],
      );
    }
    this.add(new THREE.SphereGeometry(0.12, 10, 8), [0.12, -0.08, 0.08], 0xffffff, [0, 0, 0], [1.2, 0.7, 0.7]);
  }
}
