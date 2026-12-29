import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
  kind: 'spark' | 'smoke' | 'debris';
}

const SPARK_COUNT = 24;
const SMOKE_COUNT = 10;
const DEBRIS_COUNT = 10;

/**
 * Pre-allocated pooled particle FX for crashes (zero runtime mesh/material allocations or GC spikes).
 */
export class CrashEffects {
  private readonly group = new THREE.Group();
  private readonly pool: Particle[] = [];

  private readonly sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.34);
  private readonly smokeGeo = new THREE.IcosahedronGeometry(0.32, 0);
  private readonly debrisGeo = new THREE.BoxGeometry(0.22, 0.08, 0.28);

  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc83d });
  private readonly hotSparkMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
  private readonly smokeMatBase = new THREE.MeshBasicMaterial({
    color: 0x3b404c,
    transparent: true,
    opacity: 0.55,
    depthWrite: false
  });
  private readonly debrisMat = new THREE.MeshStandardMaterial({
    color: 0xef233c,
    metalness: 0.5,
    roughness: 0.35
  });

  constructor(scene: THREE.Scene) {
    scene.add(this.group);

    for (let i = 0; i < SPARK_COUNT; i++) {
      const m = new THREE.Mesh(this.sparkGeo, i % 2 === 0 ? this.sparkMat : this.hotSparkMat);
      m.visible = false;
      this.group.add(m);
      this.pool.push({
        mesh: m,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        active: false,
        kind: 'spark'
      });
    }

    for (let i = 0; i < SMOKE_COUNT; i++) {
      const m = new THREE.Mesh(this.smokeGeo, this.smokeMatBase.clone());
      m.visible = false;
      this.group.add(m);
      this.pool.push({
        mesh: m,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        active: false,
        kind: 'smoke'
      });
    }

    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const m = new THREE.Mesh(this.debrisGeo, this.debrisMat);
      m.visible = false;
      this.group.add(m);
      this.pool.push({
        mesh: m,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        active: false,
        kind: 'debris'
      });
    }
  }

  public triggerCrash(x: number, y: number, z: number): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      p.active = true;
      p.life = 0;
      p.mesh.visible = true;
      p.mesh.rotation.set(0, 0, 0);

      if (p.kind === 'spark') {
        const angle = Math.random() * Math.PI * 2;
        const spd = 4 + Math.random() * 11;
        p.mesh.position.set(x, y + 0.6, z);
        p.mesh.scale.set(1, 1, 1);
        p.vel.set(Math.cos(angle) * spd, 2.5 + Math.random() * 8, Math.sin(angle) * spd + 3);
        p.rotVel.set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
        p.maxLife = 0.55 + Math.random() * 0.45;
      } else if (p.kind === 'smoke') {
        p.mesh.position.set(x + (Math.random() - 0.5) * 0.8, y + 0.4 + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.8);
        p.mesh.scale.set(0.8, 0.8, 0.8);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55;
        p.vel.set((Math.random() - 0.5) * 3.5, 1.5 + Math.random() * 3.2, 2 + Math.random() * 3);
        p.rotVel.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
        p.maxLife = 0.9 + Math.random() * 0.6;
      } else {
        p.mesh.position.set(x + (Math.random() - 0.5) * 0.5, y + 0.7, z);
        p.mesh.scale.set(1, 1, 1);
        p.vel.set((Math.random() - 0.5) * 9, 4 + Math.random() * 7, -1 + Math.random() * 9);
        p.rotVel.set(Math.random() * 16, Math.random() * 16, Math.random() * 16);
        p.maxLife = 1.3 + Math.random() * 0.5;
      }
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      const progress = p.life / p.maxLife;
      if (p.kind === 'smoke') {
        p.mesh.position.addScaledVector(p.vel, dt);
        const s = 0.8 + progress * 2.6;
        p.mesh.scale.set(s, s, s);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - progress);
      } else {
        p.vel.y -= 19 * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        if (p.mesh.position.y < 0.06) {
          p.mesh.position.y = 0.06;
          p.vel.y = Math.abs(p.vel.y) * 0.35;
          p.vel.x *= 0.72;
          p.vel.z *= 0.72;
        }
        p.mesh.rotation.x += p.rotVel.x * dt;
        p.mesh.rotation.y += p.rotVel.y * dt;
        p.mesh.rotation.z += p.rotVel.z * dt;
        if (p.kind === 'spark') {
          const s = 1 - progress * 0.8;
          p.mesh.scale.set(s, s, s * 1.4);
        }
      }
    }
  }

  public clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      p.active = false;
      p.mesh.visible = false;
    }
  }
}
