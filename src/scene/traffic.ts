import * as THREE from 'three';
import { ROAD, type HighwayId } from '../types';
import { mergeStaticMeshes } from './mergeStatic';

export type VehicleKind = 'car' | 'suv' | 'truck' | 'bus' | 'auto' | 'taxi';

export interface TrafficVehicle {
  mesh: THREE.Group;
  kind: VehicleKind;
  active: boolean;
  lane: number;
  targetLane: number;
  x: number;
  z: number;
  speedKmh: number;
  halfW: number;
  halfL: number;
  height: number;
  passed: boolean;
  nearMissAwarded: boolean;
  laneChangeCooldown: number;
  laneChangeProgress: number;
  laneChangeFromX: number;
  laneChangeDir: -1 | 0 | 1;
  leftBlinker: THREE.Mesh;
  rightBlinker: THREE.Mesh;
  brakeLights: THREE.Mesh[];
  wheels: THREE.Object3D[];
  bodyMeshes: THREE.Mesh[];
  shadowCaster: THREE.Mesh | null;
}

export interface TrafficUpdateResult {
  collidedVehicle: TrafficVehicle | null;
  nearMisses: Array<{
    gap: number;
    vehicleKind: VehicleKind;
    worldX: number;
    worldZ: number;
  }>;
}

const LANE_CENTERS = [-4.65, -1.55, 1.55, 4.65];
const CAR_COLORS = [0x2563eb, 0xf1f5f9, 0xd97706, 0x059669, 0x6d28d9, 0xdc2626, 0x0891b2, 0x475569];
const TRUCK_COLORS = [0xe2e8f0, 0x1d4ed8, 0xc2410c, 0x0f766e, 0x64748b];
const BUS_COLORS = [0x0284c7, 0x15803d, 0xca8a04, 0xea580c, 0xb91c1c];

const POOL_COUNTS: Record<VehicleKind, number> = {
  car: 8,
  suv: 6,
  truck: 4,
  bus: 4,
  auto: 6,
  taxi: 7
};

/**
 * High-FPS pooled traffic manager with realistic sculpted cars, SUVs, cargo trucks,
 * and highway coach buses featuring procedural window/cargo textures, mirrors,
 * license plates, DOT bars, and dynamic LED brake lights + high-mount stop bars.
 */
export class TrafficManager {
  private readonly group = new THREE.Group();
  private readonly pool: TrafficVehicle[] = [];
  private readonly activeVehicles: TrafficVehicle[] = [];
  private readonly updateResult: TrafficUpdateResult = { collidedVehicle: null, nearMisses: [] };
  private spawnTimer = 0.6;
  private maxVehicles = 12;
  private qualityCap = 13;
  private cullDistance = 195;
  private shadowsEnabled = true;
  private currentBiome: HighwayId = 'city';

  // Shared geometries & materials
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
  private readonly shadowPlaneGeo = new THREE.PlaneGeometry(1, 1);
  private readonly contactShadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.44,
    depthWrite: false
  });

  private readonly tireMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.9, metalness: 0.05 });
  private readonly rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d8e3, roughness: 0.24, metalness: 0.85 });
  private readonly glassMat = new THREE.MeshStandardMaterial({ color: 0x0c192b, roughness: 0.08, metalness: 0.92 });
  private readonly darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x1f2530, roughness: 0.58, metalness: 0.3 });
  private readonly chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 });
  private readonly plateMat = new THREE.MeshBasicMaterial({ color: 0xeef2f6 });
  private readonly headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff8d6 });
  private readonly tailDimMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c });
  private readonly brakeBrightMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  private readonly busDestMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
  private readonly blinkerOffMat = new THREE.MeshBasicMaterial({ color: 0x5c3a00 });
  private readonly blinkerOnMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });

  private readonly trailerSideMat: THREE.MeshStandardMaterial;
  private readonly trailerRearMat: THREE.MeshStandardMaterial;
  private readonly busSideGlassMat: THREE.MeshStandardMaterial;
  private readonly bodyMats = new Map<number, THREE.MeshStandardMaterial>();

  constructor(scene: THREE.Scene) {
    this.wheelGeo.rotateZ(Math.PI / 2);
    this.shadowPlaneGeo.rotateX(-Math.PI / 2);
    scene.add(this.group);

    this.trailerSideMat = new THREE.MeshStandardMaterial({
      map: this.createTrailerSideTexture(),
      roughness: 0.52,
      metalness: 0.25
    });
    this.trailerRearMat = new THREE.MeshStandardMaterial({
      map: this.createTrailerRearTexture(),
      roughness: 0.58,
      metalness: 0.22
    });
    this.busSideGlassMat = new THREE.MeshStandardMaterial({
      map: this.createBusWindowTexture(),
      roughness: 0.12,
      metalness: 0.78
    });

    for (const kind of Object.keys(POOL_COUNTS) as VehicleKind[]) {
      for (let i = 0; i < POOL_COUNTS[kind]; i++) {
        const v = this.createPooledVehicle(kind);
        v.mesh.visible = false;
        this.group.add(v.mesh);
        this.pool.push(v);
      }
    }
  }

  private createTrailerSideTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#dde3ec';
    ctx.fillRect(0, 0, 512, 256);

    // Corrugated vertical aluminum ribs
    for (let x = 0; x < 512; x += 12) {
      ctx.fillStyle = x % 24 === 0 ? 'rgba(100,116,139,0.22)' : 'rgba(255,255,255,0.38)';
      ctx.fillRect(x, 12, 5, 224);
    }

    // Subtle logistics stripe
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 118, 512, 20);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 140, 512, 7);

    // DOT reflective red/white strip at bottom edge
    for (let x = 0; x < 512; x += 32) {
      ctx.fillStyle = (x / 32) % 2 === 0 ? '#ef4444' : '#f8fafc';
      ctx.fillRect(x, 238, 32, 10);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createTrailerRearTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, 256, 256);

    // Aluminum frame border
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 242);

    // Center double-door seam + vertical lock bars
    ctx.fillStyle = '#334155';
    ctx.fillRect(126, 14, 4, 228);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(92, 18, 8, 220);
    ctx.fillRect(156, 18, 8, 220);

    // Horizontal hinges
    ctx.fillStyle = '#475569';
    for (const y of [48, 124, 198]) {
      ctx.fillRect(14, y, 22, 8);
      ctx.fillRect(220, y, 22, 8);
    }

    // Bottom reflective DOT tape
    for (let x = 14; x < 242; x += 28) {
      ctx.fillStyle = ((x - 14) / 28) % 2 === 0 ? '#ef4444' : '#f8fafc';
      ctx.fillRect(x, 232, 28, 10);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBusWindowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0c192b';
    ctx.fillRect(0, 0, 512, 128);

    // Subtle sky sheen across tinted windows
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(125,211,252,0.32)');
    grad.addColorStop(0.5, 'rgba(15,23,42,0.1)');
    grad.addColorStop(1, 'rgba(255,210,130,0.18)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 128);

    // Window mullions separating individual passenger panes
    ctx.fillStyle = '#1f2937';
    for (let x = 0; x <= 512; x += 64) {
      ctx.fillRect(x - 4, 0, 8, 128);
    }
    // Slight warm interior silhouettes in a couple windows
    ctx.fillStyle = 'rgba(255, 220, 150, 0.25)';
    ctx.fillRect(72, 24, 48, 42);
    ctx.fillRect(264, 24, 48, 42);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public setBiome(id: HighwayId): void {
    this.currentBiome = id;
  }

  public setQuality(maxCap: number, cullDistance: number, shadowsEnabled: boolean): void {
    this.qualityCap = maxCap;
    this.cullDistance = cullDistance;
    this.shadowsEnabled = shadowsEnabled;
    for (const v of this.pool) {
      if (v.shadowCaster) v.shadowCaster.castShadow = shadowsEnabled;
    }
  }

  public reset(): void {
    for (const v of this.activeVehicles) {
      v.active = false;
      v.mesh.visible = false;
      v.mesh.rotation.y = 0;
    }
    this.activeVehicles.length = 0;
    this.spawnTimer = 0.5;
  }

  public seedInitialTraffic(): void {
    this.reset();
    const presets: Array<{ lane: number; z: number; kind: VehicleKind }> =
      this.currentBiome === 'delhi'
        ? [
            { lane: 0, z: -46, kind: 'auto' },
            { lane: 2, z: -72, kind: 'bus' },
            { lane: 3, z: -98, kind: 'auto' },
            { lane: 1, z: -128, kind: 'car' },
            { lane: 0, z: -158, kind: 'bus' },
            { lane: 2, z: -184, kind: 'auto' }
          ]
        : this.currentBiome === 'mumbai'
          ? [
              { lane: 0, z: -44, kind: 'taxi' },
              { lane: 2, z: -70, kind: 'bus' },
              { lane: 1, z: -98, kind: 'taxi' },
              { lane: 3, z: -130, kind: 'car' },
              { lane: 0, z: -160, kind: 'taxi' },
              { lane: 2, z: -186, kind: 'suv' }
            ]
          : this.currentBiome === 'jaipur'
            ? [
                { lane: 0, z: -44, kind: 'auto' },
                { lane: 2, z: -72, kind: 'car' },
                { lane: 1, z: -102, kind: 'auto' },
                { lane: 3, z: -134, kind: 'bus' },
                { lane: 0, z: -162, kind: 'auto' },
                { lane: 2, z: -188, kind: 'suv' }
              ]
            : [
              { lane: 0, z: -48, kind: 'car' },
              { lane: 2, z: -76, kind: 'suv' },
              { lane: 3, z: -108, kind: 'truck' },
              { lane: 1, z: -138, kind: 'bus' },
              { lane: 0, z: -168, kind: 'car' },
              { lane: 3, z: -188, kind: 'car' }
            ];
    for (const p of presets) {
      this.spawnVehicle(p.lane, p.z, p.kind);
    }
  }

  private getBodyMat(color: number): THREE.MeshStandardMaterial {
    let mat = this.bodyMats.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        metalness: 0.56,
        roughness: 0.24
      });
      this.bodyMats.set(color, mat);
    }
    return mat;
  }

  private addBox(
    parent: THREE.Object3D,
    mat: THREE.Material,
    w: number,
    h: number,
    l: number,
    x: number,
    y: number,
    z: number,
    castShadow = false
  ): THREE.Mesh {
    const m = new THREE.Mesh(this.boxGeo, mat);
    m.scale.set(w, h, l);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  }

  private buildWheel(x: number, y: number, z: number, scale = 1): THREE.Group {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    const tire = new THREE.Mesh(this.wheelGeo, this.tireMat);
    tire.scale.set(scale, scale, scale);
    wg.add(tire);
    const hub = new THREE.Mesh(this.wheelGeo, this.rimMat);
    hub.scale.set(scale * 1.05, scale * 0.54, scale * 0.54);
    wg.add(hub);
    return wg;
  }

  private createPooledVehicle(kind: VehicleKind): TrafficVehicle {
    const mesh = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    const bodyMeshes: THREE.Mesh[] = [];
    const brakeLights: THREE.Mesh[] = [];
    let shadowCaster: THREE.Mesh | null = null;

    let halfW = 0.94;
    let halfL = 2.2;
    let height = 1.45;
    let rearZ = 2.2;
    let blinkerY = 0.72;
    const defaultMat = this.getBodyMat(CAR_COLORS[0]);

    if (kind === 'car') {
      halfW = 0.94;
      halfL = 2.15;
      height = 1.42;
      rearZ = 2.15;
      blinkerY = 0.74;

      // Sculpted lower sedan body
      const lower = this.addBox(mesh, defaultMat, 1.86, 0.48, 4.26, 0, 0.58, 0, this.shadowsEnabled);
      // Tapered greenhouse cabin
      const upper = this.addBox(mesh, defaultMat, 1.62, 0.42, 2.05, 0, 1.12, 0.16, false);
      bodyMeshes.push(lower, upper);
      shadowCaster = lower;

      // Angled front windshield & rear fastback glass
      const fGlass = this.addBox(mesh, this.glassMat, 1.54, 0.42, 0.08, 0, 1.05, -0.92, false);
      fGlass.rotation.x = -0.58;
      const rGlass = this.addBox(mesh, this.glassMat, 1.52, 0.42, 0.08, 0, 1.05, 1.24, false);
      rGlass.rotation.x = 0.54;
      // Side window band
      this.addBox(mesh, this.glassMat, 1.65, 0.32, 1.9, 0, 1.08, 0.16, false);

      // Front/rear bumpers, diffuser, side mirrors & license plate
      this.addBox(mesh, this.darkTrimMat, 1.9, 0.18, 0.22, 0, 0.36, 2.08, false);
      this.addBox(mesh, this.darkTrimMat, 1.9, 0.18, 0.22, 0, 0.36, -2.08, false);
      this.addBox(mesh, this.chromeMat, 0.95, 0.14, 0.06, 0, 0.56, -2.14, false);
      this.addBox(mesh, this.plateMat, 0.46, 0.16, 0.04, 0, 0.56, 2.15, false);
      for (const sx of [-1, 1]) {
        this.addBox(mesh, defaultMat, 0.16, 0.1, 0.16, sx * 0.98, 0.9, -0.62, false);
        wheels.push(this.buildWheel(sx * 0.9, 0.35, -1.32, 0.96));
        wheels.push(this.buildWheel(sx * 0.9, 0.35, 1.32, 0.96));
      }

      // High-mount third LED brake light bar inside rear window
      const thirdStop = this.addBox(mesh, this.tailDimMat, 0.58, 0.05, 0.04, 0, 1.24, 1.15, false);
      brakeLights.push(thirdStop);
    } else if (kind === 'auto') {
      // Iconic green-and-yellow Delhi CNG auto-rickshaw!
      halfW = 0.72;
      halfL = 1.38;
      height = 1.72;
      rearZ = 1.38;
      blinkerY = 0.62;

      const greenMat = this.getBodyMat(0x16803c);
      const yellowMat = this.getBodyMat(0xfacc15);
      const canopyMat = this.darkTrimMat;

      // Green lower tub + rear engine hood
      const lower = this.addBox(mesh, greenMat, 1.38, 0.62, 2.58, 0, 0.58, 0.05, this.shadowsEnabled);
      shadowCaster = lower;
      // Yellow upper belt / passenger frame + front cowl
      this.addBox(mesh, yellowMat, 1.34, 0.34, 1.88, 0, 1.02, 0.25, false);
      this.addBox(mesh, yellowMat, 0.88, 0.72, 0.58, 0, 0.92, -1.02, false);
      // Angled front windshield
      const fGlass = this.addBox(mesh, this.glassMat, 1.18, 0.42, 0.06, 0, 1.26, -0.82, false);
      fGlass.rotation.x = -0.25;
      // Classic curved dark canvas roof canopy
      this.addBox(mesh, canopyMat, 1.38, 0.28, 2.18, 0, 1.56, 0.16, false);
      // Rear yellow plate & twin side pillars
      this.addBox(mesh, this.plateMat, 0.42, 0.14, 0.04, 0, 0.48, 1.37, false);
      for (const sx of [-0.62, 0.62]) {
        this.addBox(mesh, yellowMat, 0.08, 0.52, 0.08, sx, 1.24, -0.68, false);
        this.addBox(mesh, yellowMat, 0.08, 0.52, 0.08, sx, 1.24, 1.08, false);
        wheels.push(this.buildWheel(sx, 0.25, 0.85, 0.7));
      }
      // Single front wheel
      wheels.push(this.buildWheel(0, 0.25, -1.16, 0.7));
      // Center brake indicator strip
      brakeLights.push(this.addBox(mesh, this.tailDimMat, 0.36, 0.09, 0.05, 0, 0.88, 1.36, false));
    } else if (kind === 'taxi') {
      // Iconic Mumbai Kaali-Peeli (black & yellow) taxi sedan!
      halfW = 0.92;
      halfL = 2.08;
      height = 1.48;
      rearZ = 2.08;
      blinkerY = 0.72;

      const blackMat = this.getBodyMat(0x181b22);
      const yellowMat = this.getBodyMat(0xfacc15);

      // Black lower body
      const lower = this.addBox(mesh, blackMat, 1.82, 0.48, 4.12, 0, 0.56, 0, this.shadowsEnabled);
      shadowCaster = lower;
      // Bright yellow cabin/roof & hood top
      this.addBox(mesh, yellowMat, 1.6, 0.44, 2.02, 0, 1.1, 0.14, false);
      this.addBox(mesh, yellowMat, 1.72, 0.08, 1.05, 0, 0.82, -1.35, false);
      this.addBox(mesh, yellowMat, 1.72, 0.08, 0.82, 0, 0.82, 1.55, false);

      // Angled front/rear glass + side window band
      const fGlass = this.addBox(mesh, this.glassMat, 1.52, 0.4, 0.08, 0, 1.04, -0.88, false);
      fGlass.rotation.x = -0.52;
      const rGlass = this.addBox(mesh, this.glassMat, 1.5, 0.4, 0.08, 0, 1.04, 1.16, false);
      rGlass.rotation.x = 0.48;
      this.addBox(mesh, this.glassMat, 1.64, 0.3, 1.86, 0, 1.06, 0.14, false);

      // Glowing TAXI roof topper sign
      this.addBox(mesh, this.darkTrimMat, 0.56, 0.14, 0.22, 0, 1.38, -0.02, false);
      this.addBox(mesh, this.busDestMat, 0.48, 0.09, 0.24, 0, 1.38, -0.02, false);

      // Chrome bumpers, yellow plate & wheels
      this.addBox(mesh, this.chromeMat, 1.86, 0.14, 0.18, 0, 0.36, 2.04, false);
      this.addBox(mesh, this.chromeMat, 1.86, 0.14, 0.18, 0, 0.36, -2.04, false);
      this.addBox(mesh, yellowMat, 0.44, 0.15, 0.04, 0, 0.56, 2.08, false);
      for (const sx of [-1, 1]) {
        this.addBox(mesh, blackMat, 0.15, 0.1, 0.15, sx * 0.96, 0.88, -0.6, false);
        wheels.push(this.buildWheel(sx * 0.88, 0.34, -1.26, 0.94));
        wheels.push(this.buildWheel(sx * 0.88, 0.34, 1.26, 0.94));
      }
      brakeLights.push(this.addBox(mesh, this.tailDimMat, 0.54, 0.05, 0.04, 0, 1.22, 1.08, false));
    } else if (kind === 'suv') {
      halfW = 1.02;
      halfL = 2.35;
      height = 1.82;
      rearZ = 2.35;
      blinkerY = 0.92;

      const lower = this.addBox(mesh, defaultMat, 2.02, 0.64, 4.66, 0, 0.72, 0, this.shadowsEnabled);
      const upper = this.addBox(mesh, defaultMat, 1.86, 0.58, 2.95, 0, 1.38, 0.35, false);
      bodyMeshes.push(lower, upper);
      shadowCaster = lower;

      const fGlass = this.addBox(mesh, this.glassMat, 1.76, 0.52, 0.08, 0, 1.32, -1.18, false);
      fGlass.rotation.x = -0.38;
      this.addBox(mesh, this.glassMat, 1.89, 0.44, 2.75, 0, 1.36, 0.35, false);
      this.addBox(mesh, this.glassMat, 1.66, 0.4, 0.08, 0, 1.36, 1.85, false);

      // Roof rails + rear spoiler + license plate + bumpers
      for (const sx of [-0.72, 0.72]) {
        this.addBox(mesh, this.chromeMat, 0.07, 0.06, 2.4, sx, 1.72, 0.42, false);
      }
      this.addBox(mesh, this.darkTrimMat, 1.78, 0.08, 0.24, 0, 1.68, 1.86, false);
      this.addBox(mesh, this.darkTrimMat, 2.06, 0.22, 0.22, 0, 0.42, 2.28, false);
      this.addBox(mesh, this.plateMat, 0.48, 0.16, 0.04, 0, 0.78, 2.35, false);
      for (const sx of [-1, 1]) {
        this.addBox(mesh, defaultMat, 0.18, 0.12, 0.16, sx * 1.06, 1.05, -0.78, false);
        wheels.push(this.buildWheel(sx * 0.96, 0.41, -1.48, 1.12));
        wheels.push(this.buildWheel(sx * 0.96, 0.41, 1.48, 1.12));
      }

      const thirdStop = this.addBox(mesh, this.tailDimMat, 0.72, 0.055, 0.05, 0, 1.65, 1.97, false);
      brakeLights.push(thirdStop);
    } else if (kind === 'truck') {
      halfW = 1.24;
      halfL = 4.15;
      height = 3.25;
      rearZ = 4.15;
      blinkerY = 0.62;

      const cabMat = this.getBodyMat(TRUCK_COLORS[0]);
      const cab = this.addBox(mesh, cabMat, 2.22, 1.88, 2.05, 0, 1.38, -2.95, false);
      // Aerodynamic roof wind deflector fairing
      const fairing = this.addBox(mesh, cabMat, 2.18, 0.65, 1.45, 0, 2.55, -2.65, false);
      fairing.rotation.x = 0.34;
      bodyMeshes.push(cab, fairing);

      // Cab wraparound windshield, chrome grille, mirrors & fuel tanks
      this.addBox(mesh, this.glassMat, 2.06, 0.72, 0.1, 0, 1.72, -3.98, false);
      this.addBox(mesh, this.chromeMat, 1.45, 0.68, 0.08, 0, 1.02, -4.0, false);
      this.addBox(mesh, this.darkTrimMat, 2.32, 0.24, 0.24, 0, 0.56, -3.98, false);
      for (const sx of [-1, 1]) {
        this.addBox(mesh, this.darkTrimMat, 0.12, 0.44, 0.2, sx * 1.24, 1.72, -3.55, false);
        this.addBox(mesh, this.chromeMat, 0.38, 0.36, 1.35, sx * 0.98, 0.68, -1.1, false);
      }

      // Cargo trailer with real corrugated side & rear double-door textures
      const sideMat = this.trailerSideMat;
      const rearMat = this.trailerRearMat;
      const roofMat = this.darkTrimMat;
      const cargoMaterials = [sideMat, sideMat, roofMat, roofMat, rearMat, roofMat];
      const cargo = new THREE.Mesh(this.boxGeo, cargoMaterials);
      cargo.scale.set(2.46, 2.48, 5.9);
      cargo.position.set(0, 1.98, 1.15);
      cargo.castShadow = this.shadowsEnabled;
      mesh.add(cargo);
      shadowCaster = cargo;

      // Chassis, rear bumper, mudflaps & upper clearance lights
      this.addBox(mesh, this.darkTrimMat, 1.8, 0.36, 7.6, 0, 0.56, 0, false);
      this.addBox(mesh, this.chromeMat, 2.44, 0.24, 0.16, 0, 0.48, 4.1, false);
      this.addBox(mesh, this.plateMat, 0.48, 0.18, 0.04, 0, 0.52, 4.18, false);
      for (const sx of [-1, 1]) {
        this.addBox(mesh, this.darkTrimMat, 0.48, 0.46, 0.06, sx * 0.96, 0.38, 3.85, false);
        wheels.push(this.buildWheel(sx * 1.08, 0.45, -2.95, 1.25));
        wheels.push(this.buildWheel(sx * 1.08, 0.45, 1.75, 1.25));
        wheels.push(this.buildWheel(sx * 1.08, 0.45, 2.85, 1.25));
        // Upper corner red clearance marker lights
        brakeLights.push(this.addBox(mesh, this.tailDimMat, 0.18, 0.12, 0.06, sx * 1.06, 3.08, 4.12, false));
      }
    } else {
      halfW = 1.28;
      halfL = 5.35;
      height = 3.15;
      rearZ = 5.35;
      blinkerY = 0.88;

      const bodyMat = this.getBodyMat(BUS_COLORS[0]);
      const body = this.addBox(mesh, bodyMat, 2.52, 2.56, 10.6, 0, 1.72, 0, this.shadowsEnabled);
      bodyMeshes.push(body);
      shadowCaster = body;

      // Textured passenger window band with real mullions & sky reflection
      const winMaterials = [
        this.busSideGlassMat,
        this.busSideGlassMat,
        this.darkTrimMat,
        this.darkTrimMat,
        this.darkTrimMat,
        this.glassMat
      ];
      const winBand = new THREE.Mesh(this.boxGeo, winMaterials);
      winBand.scale.set(2.55, 0.86, 9.65);
      winBand.position.set(0, 2.16, -0.15);
      mesh.add(winBand);

      // Rear engine bay grille, destination sign, roof AC units, mirrors, luggage seam
      this.addBox(mesh, this.darkTrimMat, 1.7, 0.68, 0.08, 0, 1.05, 5.32, false);
      this.addBox(mesh, this.plateMat, 0.52, 0.18, 0.04, 0, 0.62, 5.35, false);
      this.addBox(mesh, this.busDestMat, 1.5, 0.22, 0.08, 0, 2.74, -5.3, false);
      this.addBox(mesh, this.chromeMat, 1.35, 0.28, 1.85, 0, 3.12, -1.6, false);
      this.addBox(mesh, this.chromeMat, 1.35, 0.28, 1.85, 0, 3.12, 1.9, false);
      this.addBox(mesh, this.darkTrimMat, 2.56, 0.06, 6.2, 0, 1.18, 0.0, false); // luggage seam
      for (const sx of [-1, 1]) {
        this.addBox(mesh, this.darkTrimMat, 0.14, 0.36, 0.22, sx * 1.36, 2.05, -4.85, false);
        wheels.push(this.buildWheel(sx * 1.18, 0.46, -3.3, 1.28));
        wheels.push(this.buildWheel(sx * 1.18, 0.46, 3.1, 1.28));
        // High-mount vertical LED brake lights
        brakeLights.push(this.addBox(mesh, this.tailDimMat, 0.14, 0.52, 0.06, sx * 1.12, 2.35, 5.33, false));
      }
      brakeLights.push(this.addBox(mesh, this.tailDimMat, 0.9, 0.08, 0.06, 0, 2.86, 5.33, false));
    }

    for (const w of wheels) mesh.add(w);

    // Baked contact shadow pad underneath (always grounds vehicles, even on Low graphics)
    const pad = new THREE.Mesh(this.shadowPlaneGeo, this.contactShadowMat);
    pad.scale.set(halfW * 2.15, 1, halfL * 2.08);
    pad.position.set(0, 0.025, 0);
    mesh.add(pad);

    // Primary tail/brake LEDs & headlights
    const lightX = halfW - 0.28;
    for (const side of [-1, 1]) {
      const tail = this.addBox(mesh, this.tailDimMat, 0.42, 0.14, 0.06, side * lightX, blinkerY, rearZ, false);
      brakeLights.push(tail);
      this.addBox(mesh, this.headLightMat, 0.38, 0.14, 0.06, side * lightX, blinkerY, -rearZ, false);
    }

    const leftBlinker = this.addBox(mesh, this.blinkerOffMat, 0.18, 0.13, 0.07, -(halfW - 0.62), blinkerY, rearZ + 0.01, false);
    const rightBlinker = this.addBox(mesh, this.blinkerOffMat, 0.18, 0.13, 0.07, halfW - 0.62, blinkerY, rearZ + 0.01, false);

    // Merge all static vehicle sub-meshes by material into 1 draw call per material (massive FPS boost!)
    const dynamicSet = new Set<THREE.Object3D>([
      ...wheels,
      ...bodyMeshes,
      ...brakeLights,
      leftBlinker,
      rightBlinker,
      pad
    ]);
    if (shadowCaster) dynamicSet.add(shadowCaster);
    mergeStaticMeshes(mesh, dynamicSet);

    return {
      mesh,
      kind,
      active: false,
      lane: 0,
      targetLane: 0,
      x: 0,
      z: -300,
      speedKmh: 80,
      halfW,
      halfL,
      height,
      passed: false,
      nearMissAwarded: false,
      laneChangeCooldown: 4,
      laneChangeProgress: 0,
      laneChangeFromX: 0,
      laneChangeDir: 0,
      leftBlinker,
      rightBlinker,
      brakeLights,
      wheels,
      bodyMeshes,
      shadowCaster
    };
  }

  private acquireFromPool(kind: VehicleKind): TrafficVehicle | null {
    for (const v of this.pool) {
      if (!v.active && v.kind === kind) return v;
    }
    return null;
  }

  private spawnVehicle(forcedLane?: number, forcedZ?: number, forcedKind?: VehicleKind): boolean {
    const lane = forcedLane ?? Math.floor(Math.random() * ROAD.laneCount);
    const z = forcedZ ?? -Math.min(205, this.cullDistance + 8);

    for (const v of this.activeVehicles) {
      if ((v.lane === lane || v.targetLane === lane) && Math.abs(v.z - z) < 28) {
        return false;
      }
    }

    if (forcedLane === undefined) {
      let blockedCount = 0;
      let laneMask = 0;
      for (const v of this.activeVehicles) {
        if (Math.abs(v.z - z) < 20) {
          const bit = 1 << v.lane;
          if ((laneMask & bit) === 0) {
            laneMask |= bit;
            blockedCount++;
          }
        }
      }
      if (blockedCount >= ROAD.laneCount - 1) return false;
    }

    const roll = Math.random();
    let kind: VehicleKind;
    if (forcedKind) {
      kind = forcedKind;
    } else if (this.currentBiome === 'delhi') {
      // Delhi traffic mix: green-yellow autos, DTC buses, cars & SUVs
      kind = roll < 0.36 ? 'auto' : roll < 0.6 ? 'bus' : roll < 0.82 ? 'car' : roll < 0.94 ? 'suv' : 'truck';
    } else if (this.currentBiome === 'mumbai') {
      // Mumbai traffic mix: iconic black-yellow taxis, BEST red buses, cars & SUVs
      kind = roll < 0.4 ? 'taxi' : roll < 0.6 ? 'bus' : roll < 0.82 ? 'car' : roll < 0.94 ? 'suv' : 'truck';
    } else if (this.currentBiome === 'jaipur') {
      // Jaipur traffic mix: green-yellow autos, cars, SUVs & heritage buses
      kind = roll < 0.38 ? 'auto' : roll < 0.56 ? 'bus' : roll < 0.8 ? 'car' : roll < 0.94 ? 'suv' : 'truck';
    } else {
      kind = roll < 0.42 ? 'car' : roll < 0.68 ? 'suv' : roll < 0.85 ? 'truck' : 'bus';
    }

    const v = this.acquireFromPool(kind);
    if (!v) return false;

    if (kind !== 'auto' && kind !== 'taxi') {
      const palette =
        kind === 'truck'
          ? TRUCK_COLORS
          : kind === 'bus' && this.currentBiome === 'delhi'
            ? [0x15803d, 0xdc2626, 0xea580c]
            : kind === 'bus' && this.currentBiome === 'mumbai'
              ? [0xb91c1c, 0xdc2626] // Iconic red BEST buses
              : kind === 'bus'
                ? BUS_COLORS
                : CAR_COLORS;
      const mat = this.getBodyMat(palette[Math.floor(Math.random() * palette.length)]);
      for (const bm of v.bodyMeshes) {
        bm.material = mat;
      }
    }

    const x = LANE_CENTERS[lane];
    v.active = true;
    v.lane = lane;
    v.targetLane = lane;
    v.x = x;
    v.z = z;
    v.passed = false;
    v.nearMissAwarded = false;
    v.laneChangeCooldown = 2.4 + Math.random() * 4.5;
    v.laneChangeProgress = 0;
    v.laneChangeFromX = x;
    v.laneChangeDir = 0;
    v.leftBlinker.material = this.blinkerOffMat;
    v.rightBlinker.material = this.blinkerOffMat;
    for (const bl of v.brakeLights) bl.material = this.tailDimMat;

    if (kind === 'car') v.speedKmh = 82 + Math.random() * 34 + lane * 4;
    else if (kind === 'auto') v.speedKmh = 54 + Math.random() * 18;
    else if (kind === 'taxi') v.speedKmh = 72 + Math.random() * 24 + lane * 3;
    else if (kind === 'suv') v.speedKmh = 78 + Math.random() * 28 + lane * 3;
    else if (kind === 'truck') v.speedKmh = 62 + Math.random() * 20;
    else v.speedKmh = 66 + Math.random() * 20;

    v.mesh.position.set(x, 0, z);
    v.mesh.rotation.y = 0;
    v.mesh.visible = z > -this.cullDistance - 12 && z < 26;
    this.activeVehicles.push(v);
    return true;
  }

  private canSafelyChangeLane(vehicle: TrafficVehicle, newLane: number): boolean {
    if (newLane < 0 || newLane >= ROAD.laneCount) return false;
    if (vehicle.z > -28) return false;

    for (const other of this.activeVehicles) {
      if (other === vehicle) continue;
      if (other.lane === newLane || other.targetLane === newLane) {
        const minGap = vehicle.halfL + other.halfL + 11;
        if (Math.abs(other.z - vehicle.z) < minGap) return false;
      }
    }
    return true;
  }

  public update(
    dt: number,
    playerSpeedKmh: number,
    playerX: number,
    playerY: number,
    distanceMeters: number,
    timeSec: number,
    checkCollisions: boolean
  ): TrafficUpdateResult {
    const result = this.updateResult;
    result.collidedVehicle = null;
    result.nearMisses.length = 0;

    this.maxVehicles = Math.min(this.qualityCap, 10 + Math.floor(distanceMeters / 500));
    const spawnInterval = Math.max(0.48, 1.05 - distanceMeters / 5200);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.activeVehicles.length < this.maxVehicles) {
      const ok = this.spawnVehicle();
      this.spawnTimer = ok ? spawnInterval * (0.75 + Math.random() * 0.5) : 0.25;
    }

    const blinkOn = Math.floor(timeSec * 6) % 2 === 0;
    const bikeHalfW = 0.36;
    const bikeHalfL = 0.92;
    const bikeHeight = 1.45;
    const cullZ = -this.cullDistance;

    for (let i = this.activeVehicles.length - 1; i >= 0; i--) {
      const v = this.activeVehicles[i];
      const relSpeedMps = (playerSpeedKmh - v.speedKmh) / 3.6;
      v.z += relSpeedMps * dt;

      if (v.z > 24 || v.z < -250) {
        v.active = false;
        v.mesh.visible = false;
        this.activeVehicles.splice(i, 1);
        continue;
      }

      const visible = v.z > cullZ - 12 && v.z < 22;
      v.mesh.visible = visible;
      if (visible) {
        const wheelSpin = ((v.speedKmh / 3.6) * dt) / 0.4;
        for (const w of v.wheels) {
          w.rotation.x -= wheelSpin;
        }
      }

      if (v.shadowCaster && this.shadowsEnabled) {
        v.shadowCaster.castShadow = v.z > -22 && v.z < 8;
      }

      // Dynamic brake light feedback: brighten during lane changes or when close to a slower car ahead
      let isBraking = v.laneChangeProgress > 0;
      if (!isBraking && visible) {
        for (let j = 0; j < this.activeVehicles.length; j++) {
          const ahead = this.activeVehicles[j];
          if (ahead === v || ahead.lane !== v.lane) continue;
          const gap = v.z - ahead.z;
          if (gap > 0 && gap < 20 && v.speedKmh > ahead.speedKmh + 6) {
            isBraking = true;
            break;
          }
        }
      }
      const targetBrakeMat = isBraking ? this.brakeBrightMat : this.tailDimMat;
      if (v.brakeLights[0].material !== targetBrakeMat) {
        for (const bl of v.brakeLights) bl.material = targetBrakeMat;
      }

      if (v.laneChangeProgress > 0) {
        v.laneChangeProgress += dt * 0.72;
        const t = Math.min(1, v.laneChangeProgress);
        const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const targetX = LANE_CENTERS[v.targetLane];
        v.x = v.laneChangeFromX + (targetX - v.laneChangeFromX) * eased;
        v.mesh.rotation.y = Math.sin(t * Math.PI) * 0.1 * -v.laneChangeDir;

        if (v.laneChangeDir === -1) {
          v.leftBlinker.material = blinkOn ? this.blinkerOnMat : this.blinkerOffMat;
          v.rightBlinker.material = this.blinkerOffMat;
        } else {
          v.rightBlinker.material = blinkOn ? this.blinkerOnMat : this.blinkerOffMat;
          v.leftBlinker.material = this.blinkerOffMat;
        }

        if (t >= 1) {
          v.lane = v.targetLane;
          v.laneChangeProgress = 0;
          v.laneChangeDir = 0;
          v.laneChangeCooldown = 3.5 + Math.random() * 5.0;
          v.mesh.rotation.y = 0;
          v.leftBlinker.material = this.blinkerOffMat;
          v.rightBlinker.material = this.blinkerOffMat;
        }
      } else if (checkCollisions) {
        v.laneChangeCooldown -= dt;
        if (v.laneChangeCooldown <= 0) {
          const dir: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
          const tryLane = v.lane + dir;
          if (this.canSafelyChangeLane(v, tryLane)) {
            v.targetLane = tryLane;
            v.laneChangeFromX = v.x;
            v.laneChangeProgress = 0.001;
            v.laneChangeDir = dir;
          } else {
            const altDir: -1 | 1 = (dir * -1) as -1 | 1;
            const altLane = v.lane + altDir;
            if (this.canSafelyChangeLane(v, altLane)) {
              v.targetLane = altLane;
              v.laneChangeFromX = v.x;
              v.laneChangeProgress = 0.001;
              v.laneChangeDir = altDir;
            } else {
              v.laneChangeCooldown = 2.0 + Math.random() * 3.0;
            }
          }
        }
      }

      v.mesh.position.set(v.x, 0, v.z);

      if (checkCollisions && v.z > -12 && v.z < 10) {
        const dx = Math.abs(v.x - playerX);
        const dz = Math.abs(v.z);

        const hitX = dx < v.halfW + bikeHalfW;
        const hitZ = dz < v.halfL + bikeHalfL;
        const hitY = playerY < v.height - 0.12 && playerY + bikeHeight > 0.1;

        if (hitX && hitZ && hitY) {
          result.collidedVehicle = v;
        } else if (!v.nearMissAwarded && v.z > 0.4 && playerSpeedKmh > 65) {
          v.passed = true;
          const sideGap = dx - (v.halfW + bikeHalfW);
          if (sideGap >= -0.05 && sideGap <= 1.25 && playerY < v.height + 0.8) {
            v.nearMissAwarded = true;
            result.nearMisses.push({
              gap: Math.max(0, sideGap),
              vehicleKind: v.kind,
              worldX: playerX,
              worldZ: 0
            });
          } else {
            v.nearMissAwarded = true;
          }
        }
      }
    }

    return result;
  }

  public get activeCount(): number {
    return this.activeVehicles.length;
  }
}
