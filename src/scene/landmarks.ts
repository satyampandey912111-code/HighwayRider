import * as THREE from 'three';
import { ROAD, type HighwayId } from '../types';
import { mergeStaticMeshes } from './mergeStatic';

interface LandmarkTexts {
  stationName: string;
  stationColor: string;
  bridgeSign: string;
  billboardTitle: string;
  billboardSub: string;
  billboardBg: string;
  billboardAccent: string;
}

const BIOME_TEXTS: Record<HighwayId, LandmarkTexts> = {
  city: {
    stationName: 'APEX FUEL',
    stationColor: '#ff9d00',
    bridgeSign: 'CITY CENTER  2 KM  ▲',
    billboardTitle: 'APEX 400',
    billboardSub: 'OWN THE HIGHWAY',
    billboardBg: '#0f172a',
    billboardAccent: '#ff9d00'
  },
  desert: {
    stationName: 'SUNSET GAS',
    stationColor: '#fb923c',
    bridgeSign: 'CANYON PASS  4 KM  ▲',
    billboardTitle: 'DESERT RUN',
    billboardSub: 'NEXT OASIS 12 KM',
    billboardBg: '#431407',
    billboardAccent: '#fb923c'
  },
  snow: {
    stationName: 'ALPINE OIL',
    stationColor: '#38bdf8',
    bridgeSign: 'ALPINE SUMMIT  3 KM  ▲',
    billboardTitle: 'ICE PASS',
    billboardSub: 'WATCH FOR FROST',
    billboardBg: '#0c233a',
    billboardAccent: '#7dd3fc'
  },
  forest: {
    stationName: 'TIMBER STOP',
    stationColor: '#22c55e',
    bridgeSign: 'PINE VALLEY  2 KM  ▲',
    billboardTitle: 'WILD RIDGE',
    billboardSub: 'SCENIC BYWAY 8',
    billboardBg: '#052e16',
    billboardAccent: '#4ade80'
  },
  night_rain: {
    stationName: 'NEON CHARGE',
    stationColor: '#a855f7',
    bridgeSign: 'METRO CORE  1 KM  ▲',
    billboardTitle: 'ZENITH X',
    billboardSub: 'MIDNIGHT EDITION',
    billboardBg: '#1e1036',
    billboardAccent: '#22d3ee'
  },
  delhi: {
    stationName: 'DELHI FUEL',
    stationColor: '#f59e0b',
    bridgeSign: 'इंडिया गेट  INDIA GATE  ▲',
    billboardTitle: 'INDIA GATE',
    billboardSub: 'कर्तव्य पथ · NEW DELHI',
    billboardBg: '#451a03',
    billboardAccent: '#fbbf24'
  },
  mumbai: {
    stationName: 'MUMBAI FUEL',
    stationColor: '#38bdf8',
    bridgeSign: 'सी लिंक  SEA LINK  ▲',
    billboardTitle: 'MARINE DRIVE',
    billboardSub: 'गेटवे ऑफ इंडिया · MUMBAI',
    billboardBg: '#0c233a',
    billboardAccent: '#38bdf8'
  },
  jaipur: {
    stationName: 'PINK FUEL',
    stationColor: '#f472b6',
    bridgeSign: 'आमेर फोर्ट  AMBER FORT  ▲',
    billboardTitle: 'HAWA MAHAL',
    billboardSub: 'हवा महल · PINK CITY',
    billboardBg: '#4c1d24',
    billboardAccent: '#f9a8d4'
  }
};

interface InstanceSlot {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx: number;
  ry: number;
  rz: number;
  color?: THREE.Color;
}

interface InstancedBatch {
  mesh: THREE.InstancedMesh;
  slots: InstanceSlot[];
}

interface BiomeData {
  group: THREE.Group;
  uniqueLandmarks: THREE.Object3D[];
  batches: InstancedBatch[];
}

// Reusable scratch math objects (zero allocations per frame)
const TMP_POS = new THREE.Vector3();
const TMP_QUAT = new THREE.Quaternion();
const TMP_EULER = new THREE.Euler();
const TMP_SCALE = new THREE.Vector3();
const TMP_MAT = new THREE.Matrix4();
const ZERO_SCALE = new THREE.Vector3(0, 0, 0);

/**
 * Instanced roadside landmarks & architecture tailored to each of the 5 highways:
 * overhead bridges, drive-through tunnels, petrol pump stations, billboards,
 * natural multi-part trees, and buildings with real procedural architectural window
 * facades (mullions, sky reflections, lit/dark panes, storefronts & rooftop HVAC units)
 * instead of flat white stripes — keeping draw calls low for 50-60 FPS.
 */
export class HighwayLandmarks {
  private readonly scene: THREE.Scene;
  private readonly biomes = new Map<HighwayId, BiomeData>();
  private readonly emissiveFacadeMats: THREE.MeshStandardMaterial[] = [];
  private readonly propLoopSpan = 300;
  private currentBiome: HighwayId = 'city';
  private cullDistance = 200;

  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly cylGeo = new THREE.CylinderGeometry(0.9, 1, 1, 6);
  private readonly coneGeo = new THREE.ConeGeometry(1, 1, 6);
  private readonly puffGeo = new THREE.DodecahedronGeometry(1, 0);
  private readonly pyramidRoofGeo = new THREE.ConeGeometry(1, 1, 4);

  private readonly concreteMat = new THREE.MeshStandardMaterial({ color: 0x7a828e, roughness: 0.9, metalness: 0.05 });
  private readonly steelMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.42, metalness: 0.72 });
  private readonly darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x262d3a, roughness: 0.5, metalness: 0.65 });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const ids: HighwayId[] = ['city', 'desert', 'snow', 'forest', 'night_rain', 'delhi', 'mumbai', 'jaipur'];
    for (const id of ids) {
      this.buildBiome(id);
    }
    this.setBiome('city');
  }

  public setCullDistance(dist: number): void {
    this.cullDistance = dist;
  }

  /**
   * Generates a crisp procedural building facade with real individual glass window panes,
   * vertical/horizontal mullions, lit interior rooms, sky reflection gradients, and
   * emissive map so windows glow naturally at dusk/night!
   */
  private createBuildingFacadeMaps(
    wallColor: string,
    cols: number,
    rows: number,
    litChance: number,
    warmColor: string,
    style: 'glass' | 'stucco' | 'wood',
    seedOffset: number
  ): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
    const w = 256;
    const h = 512;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;

    const ec = document.createElement('canvas');
    ec.width = w;
    ec.height = h;
    const ectx = ec.getContext('2d')!;

    // Base architectural wall
    ctx.fillStyle = wallColor;
    ctx.fillRect(0, 0, w, h);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, w, h);

    // Subtle horizontal masonry/panel lines or wood planks
    if (style === 'wood') {
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = y % 32 === 0 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.06)';
        ctx.fillRect(0, y, w, 2);
      }
    } else if (style === 'stucco') {
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, h - 56, w, 56);
    } else {
      for (let y = 0; y < h; y += h / rows) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(0, y, w, 5);
      }
    }

    const padX = style === 'glass' ? 6 : 16;
    const padY = style === 'glass' ? 8 : 18;
    const cellW = w / cols;
    const cellH = h / rows;

    let rng = 1337 + seedOffset * 97;
    const nextRand = () => {
      rng = (rng * 16807) % 2147483647;
      return (rng - 1) / 2147483646;
    };

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        // Ground floor taller retail/entry look for glass towers
        const wx = col * cellW + padX;
        const wy = r * cellH + padY;
        const ww = Math.max(6, cellW - padX * 2);
        const wh = Math.max(8, cellH - padY * 2);

        // Dark outer window frame
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

        const isLit = nextRand() < litChance;
        if (isLit) {
          const glowStrength = 0.55 + nextRand() * 0.45;
          const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
          wg.addColorStop(0, warmColor);
          wg.addColorStop(1, '#c98a3b');
          ctx.fillStyle = wg;
          ctx.globalAlpha = glowStrength;
          ctx.fillRect(wx, wy, ww, wh);
          ctx.globalAlpha = 1.0;

          ectx.fillStyle = warmColor;
          ectx.globalAlpha = glowStrength;
          ectx.fillRect(wx, wy, ww, wh);
          ectx.globalAlpha = 1.0;
        } else {
          // Dark reflective blue-slate glass with subtle sky sheen
          const dg = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
          dg.addColorStop(0, '#314b6e');
          dg.addColorStop(0.5, '#1b2b42');
          dg.addColorStop(1, '#0e1726');
          ctx.fillStyle = dg;
          ctx.fillRect(wx, wy, ww, wh);
        }

        // Crisp vertical & horizontal window mullion crossbars
        ctx.fillStyle = 'rgba(15,23,42,0.75)';
        ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
        if (style !== 'glass') {
          ctx.fillRect(wx, wy + wh * 0.5 - 1, ww, 2);
        }
        ectx.fillStyle = '#000000';
        ectx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      }
    }

    // Storefront base band on city towers
    if (style === 'glass') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, h - 38, w, 38);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, h - 42, w, 4);
    }

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 2;

    const emissiveMap = new THREE.CanvasTexture(ec);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.anisotropy = 2;

    return { map, emissiveMap };
  }

  private makeSignTexture(text: string, bg: string, fg: string, accent: string, sub?: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = sub ? 512 : 256;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 14;
    ctx.strokeRect(18, 18, c.width - 36, c.height - 36);

    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxW = c.width - 110;

    // Auto-fit font size so Hindi/English text is crisp and NEVER cut off or overlapping!
    const fitFont = (label: string, startPx: number, weight: string, family: string) => {
      let px = startPx;
      while (px > 22) {
        ctx.font = `${weight} ${px}px ${family}`;
        if (ctx.measureText(label).width <= maxW) break;
        px -= 4;
      }
    };

    if (sub) {
      fitFont(text, 92, 'bold', '"Segoe UI", system-ui, sans-serif');
      ctx.fillText(text, c.width / 2, c.height * 0.38);
      ctx.fillStyle = accent;
      fitFont(sub, 52, 'bold', '"Segoe UI", system-ui, sans-serif');
      ctx.fillText(sub, c.width / 2, c.height * 0.72);
    } else {
      fitFont(text, 64, 'bold', '"Segoe UI", system-ui, sans-serif');
      ctx.fillText(text, c.width / 2, c.height / 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  }

  private addBox(
    parent: THREE.Object3D,
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    castShadow = false
  ): THREE.Mesh {
    const m = new THREE.Mesh(this.boxGeo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private createBatch(
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    slots: InstanceSlot[],
    castShadow = false
  ): InstancedBatch | null {
    if (slots.length === 0) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, slots.length);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = !castShadow && mat instanceof THREE.MeshStandardMaterial;
    mesh.frustumCulled = false;

    const hasColors = slots.some((s) => s.color !== undefined);
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      TMP_EULER.set(s.rx, s.ry, s.rz);
      TMP_QUAT.setFromEuler(TMP_EULER);
      TMP_POS.set(s.x, s.y, s.z);
      TMP_SCALE.set(s.sx, s.sy, s.sz);
      TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
      mesh.setMatrixAt(i, TMP_MAT);
      if (hasColors) {
        mesh.setColorAt(i, s.color ?? new THREE.Color(0xffffff));
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    parent.add(mesh);
    return { mesh, slots };
  }

  private createBridge(texts: LandmarkTexts): THREE.Group {
    const g = new THREE.Group();
    const span = ROAD.totalAsphaltWidth + 3.6;
    const deckY = 7.4;

    // Grounded tapered concrete piers with footings and wide T-caps (outside guardrails)
    for (const side of [-1, 1]) {
      const px = side * (span * 0.5 + 0.9);
      // Footing pad resting firmly on ground
      this.addBox(g, this.concreteMat, 2.4, 0.55, 3.2, px, 0.28, 0, false);
      // Upright pier shaft
      this.addBox(g, this.concreteMat, 1.45, 6.4, 2.1, px, 3.4, 0, false);
      // Pier cap beam supporting girders
      this.addBox(g, this.concreteMat, 2.2, 0.85, 5.2, px, deckY - 0.95, 0, false);
    }

    // Twin box-girder underside beams + main flyover deck slab
    this.addBox(g, this.darkMetalMat, span + 4.4, 0.55, 1.2, 0, deckY - 0.55, -1.5, false);
    this.addBox(g, this.darkMetalMat, span + 4.4, 0.55, 1.2, 0, deckY - 0.55, 1.5, false);
    this.addBox(g, this.concreteMat, span + 5.6, 0.82, 5.4, 0, deckY + 0.05, 0, true);

    // Concrete jersey barriers + steel safety railings along top edges
    for (const fz of [-2.55, 2.55]) {
      this.addBox(g, this.concreteMat, span + 5.6, 0.85, 0.34, 0, deckY + 0.85, fz, false);
      this.addBox(g, this.steelMat, span + 5.6, 0.14, 0.12, 0, deckY + 1.52, fz, false);
    }

    // Overhead flyover streetlamp poles along the bridge
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffebb8 });
    for (const lx of [-span * 0.35, 0, span * 0.35]) {
      this.addBox(g, this.steelMat, 0.14, 2.6, 0.14, lx, deckY + 2.1, -2.55, false);
      this.addBox(g, lampMat, 0.65, 0.1, 0.25, lx, deckY + 3.4, -2.35, false);
    }

    // Clean highway gantry sign with generous Z-offset (zero z-fighting or doubled text!)
    this.addBox(g, this.darkMetalMat, 8.4, 2.05, 0.24, 0, deckY + 0.18, 2.75, false);
    const signTex = this.makeSignTexture(texts.bridgeSign, '#0b3d2e', '#f8fafc', texts.stationColor);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.9, 1.72),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    sign.position.set(0, deckY + 0.18, 3.06);
    g.add(sign);

    return g;
  }

  private createTunnel(id: HighwayId): THREE.Group {
    const g = new THREE.Group();
    const length = 34;
    const halfSpan = ROAD.totalAsphaltWidth * 0.5 + 1.2;
    const wallHeight = 5.6;

    const wallMat = new THREE.MeshStandardMaterial({
      color: id === 'snow' ? 0x6c7a89 : id === 'desert' ? 0x8d6e63 : 0x4b5563,
      roughness: 0.88,
      metalness: 0.08
    });

    for (const side of [-1, 1]) {
      this.addBox(g, wallMat, 1.6, wallHeight, length, side * (halfSpan + 0.8), wallHeight * 0.5, 0, false);
      this.addBox(g, this.concreteMat, 0.65, 0.45, length, side * (halfSpan - 0.25), 0.22, 0, false);
    }

    this.addBox(g, wallMat, (halfSpan + 1.6) * 2, 1.5, length, 0, wallHeight + 0.72, 0, false);

    for (const pz of [-length * 0.5, length * 0.5]) {
      this.addBox(g, this.concreteMat, (halfSpan + 2.4) * 2, 1.9, 1.35, 0, wallHeight + 0.9, pz, false);
      for (const side of [-1, 1]) {
        this.addBox(g, this.concreteMat, 2.1, wallHeight + 1.4, 1.35, side * (halfSpan + 1.05), (wallHeight + 1.4) * 0.5, pz, false);
      }
    }

    const ledMat = new THREE.MeshBasicMaterial({
      color: id === 'night_rain' ? 0x67e8f9 : id === 'desert' ? 0xffd27d : 0xfff5d6
    });
    for (let z = -12; z <= 12; z += 8) {
      this.addBox(g, ledMat, 3.6, 0.14, 1.8, 0, wallHeight - 0.08, z, false);
      for (const side of [-1, 1]) {
        this.addBox(g, ledMat, 0.12, 0.35, 2.2, side * (halfSpan - 0.06), 3.4, z, false);
      }
    }

    return g;
  }

  private createPetrolStation(texts: LandmarkTexts, side: number): THREE.Group {
    const g = new THREE.Group();
    const baseX = side * (ROAD.totalAsphaltWidth * 0.5 + 8.5);

    const fasciaMat = new THREE.MeshStandardMaterial({
      color: texts.stationColor,
      emissive: texts.stationColor,
      emissiveIntensity: 0.35,
      roughness: 0.3
    });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 });
    const storeMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });
    const pumpMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.2 });

    this.addBox(g, this.concreteMat, 11.5, 0.12, 18, baseX, 0.06, 0, false);
    this.addBox(g, canopyMat, 8.2, 0.6, 12.2, baseX - side * 0.8, 4.9, 0, false);
    this.addBox(g, fasciaMat, 8.45, 0.42, 12.45, baseX - side * 0.8, 5.2, 0, false);

    for (const cx of [-2.8, 2.8]) {
      for (const cz of [-4.2, 4.2]) {
        this.addBox(g, this.steelMat, 0.4, 4.8, 0.4, baseX - side * 0.8 + cx, 2.4, cz, false);
      }
    }

    for (const pz of [-2.4, 2.4]) {
      this.addBox(g, this.concreteMat, 1.4, 0.22, 2.2, baseX - side * 0.8, 0.16, pz, false);
      this.addBox(g, pumpMat, 0.75, 1.65, 1.0, baseX - side * 0.8, 1.05, pz, false);
      this.addBox(g, fasciaMat, 0.82, 0.35, 1.06, baseX - side * 0.8, 1.72, pz, false);
    }

    const storeMaps = this.createBuildingFacadeMaps('#334155', 4, 1, 0.85, '#ffe8a3', 'glass', 77);
    const storeFacadeMat = new THREE.MeshStandardMaterial({
      map: storeMaps.map,
      emissive: 0xffffff,
      emissiveMap: storeMaps.emissiveMap,
      emissiveIntensity: 0.65,
      roughness: 0.55
    });
    this.emissiveFacadeMats.push(storeFacadeMat);
    this.addBox(g, storeFacadeMat, 3.8, 3.6, 11.5, baseX + side * 4.2, 1.8, 0, false);
    this.addBox(g, storeMat, 4.0, 0.28, 11.7, baseX + side * 4.2, 3.74, 0, false);

    const signX = side * (ROAD.totalAsphaltWidth * 0.5 + 3.2);
    this.addBox(g, this.darkMetalMat, 0.35, 7.4, 0.35, signX, 3.7, 7.5, false);
    // Solid sign cabinet backing with generous Z-clearance so text never z-fights
    this.addBox(g, this.darkMetalMat, 3.0, 1.38, 0.36, signX, 7.2, 7.5, false);
    const signTex = this.makeSignTexture(texts.stationName, '#0f172a', '#ffffff', texts.stationColor);
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.7, 1.12),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signMesh.position.set(signX, 7.2, 7.9);
    g.add(signMesh);

    return g;
  }

  private createBillboard(texts: LandmarkTexts, side: number): THREE.Group {
    const g = new THREE.Group();
    const x = side * (ROAD.totalAsphaltWidth * 0.5 + 6.1);

    // Concrete footing + twin steel H-beam columns
    this.addBox(g, this.concreteMat, 6.2, 0.35, 1.4, x, 0.18, 0, false);
    for (const px of [-2.3, 2.3]) {
      this.addBox(g, this.steelMat, 0.34, 7.8, 0.34, x + px, 3.9, 0, false);
    }

    // Rotate the ENTIRE sign head (backing + catwalk + lamps + face) together to prevent z-fighting/doubled edges!
    const head = new THREE.Group();
    head.position.set(x, 8.2, 0);
    head.rotation.y = side > 0 ? -0.16 : 0.16;

    this.addBox(head, this.darkMetalMat, 7.8, 3.8, 0.38, 0, 0, -0.16, false);
    // Maintenance catwalk ledge & top lighting arms
    this.addBox(head, this.steelMat, 7.9, 0.12, 0.85, 0, -1.96, 0.28, false);
    for (const lx of [-2.2, 0, 2.2]) {
      this.addBox(head, this.steelMat, 0.1, 0.1, 0.72, lx, 1.98, 0.36, false);
      this.addBox(head, this.darkMetalMat, 0.34, 0.14, 0.24, lx, 1.98, 0.72, false);
    }

    const tex = this.makeSignTexture(
      texts.billboardTitle,
      texts.billboardBg,
      '#ffffff',
      texts.billboardAccent,
      texts.billboardSub
    );
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(7.35, 3.35),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.set(0, 0, 0.22);
    head.add(face);
    g.add(head);

    return g;
  }

  /**
   * Monumental 3D India Gate spanning cleanly over the 4-lane highway!
   * Piers sit safely outside the guardrails on the lush lawns; the vaulted arch
   * soars overhead with coffered underside, stepped sandstone attic, cornice molding,
   * Hindi/English inscription plaque, warm floodlighting, and ceremonial bowl on top.
   */
  /** Smoothly generates carved Bharatpur sandstone block texture + subtle roughness variation */
  private createSandstoneMaps(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
    const w = 256;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;

    const rc = document.createElement('canvas');
    rc.width = w;
    rc.height = h;
    const rctx = rc.getContext('2d')!;

    ctx.fillStyle = '#cf9c6d';
    ctx.fillRect(0, 0, w, h);
    rctx.fillStyle = '#d4d4d4';
    rctx.fillRect(0, 0, w, h);

    const rows = 8;
    const cols = 4;
    const rh = h / rows;
    const cw = w / cols;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const bx = col * cw + offset;
        const by = r * rh;
        const shade = ((r * 7 + col * 13) & 7) - 3;
        ctx.fillStyle = `rgb(${204 + shade * 4}, ${152 + shade * 3}, ${106 + shade * 2})`;
        ctx.fillRect(bx + 1, by + 1, cw - 2, rh - 2);
        // Subtle mortar seam
        ctx.fillStyle = 'rgba(92, 54, 28, 0.28)';
        ctx.fillRect(bx, by, cw, 2);
        ctx.fillRect(bx, by, 2, rh);
        // Subtle roughness variation per block
        const rv = 200 + shade * 6;
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(bx + 1, by + 1, cw - 2, rh - 2);
      }
    }

    // Fine natural sandstone speckle grain
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(90, 50, 24, 0.14)' : 'rgba(245, 224, 195, 0.12)';
      ctx.fillRect(x, y, 2, 2);
    }

    const map = new THREE.CanvasTexture(c);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2, 2);
    map.colorSpace = THREE.SRGBColorSpace;

    const roughnessMap = new THREE.CanvasTexture(rc);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(2, 2);

    return { map, roughnessMap };
  }

  private createIndiaGate(): THREE.Group {
    const g = new THREE.Group();

    const stoneMaps = this.createSandstoneMaps();
    const sandstoneMain = new THREE.MeshStandardMaterial({
      map: stoneMaps.map,
      roughnessMap: stoneMaps.roughnessMap,
      color: 0xf4e3cf,
      roughness: 0.9,
      metalness: 0.03
    });
    const sandstoneDark = new THREE.MeshStandardMaterial({
      map: stoneMaps.map,
      color: 0xc28a5c,
      roughness: 0.92,
      metalness: 0.04
    });
    const sandstoneLight = new THREE.MeshStandardMaterial({
      map: stoneMaps.map,
      color: 0xffe8cb,
      roughness: 0.86,
      metalness: 0.03
    });
    const redBaseMat = new THREE.MeshStandardMaterial({ color: 0x9c4a38, roughness: 0.92 });
    const nicheMat = new THREE.MeshStandardMaterial({ color: 0x7a4c2d, roughness: 0.95 });

    // Clear opening spans wider than the entire asphalt road + guardrails
    const archHalfSpan = ROAD.totalAsphaltWidth * 0.5 + 1.25;
    const pierWidth = 5.6;
    const pierDepth = 7.8;
    const pierCenterX = archHalfSpan + pierWidth * 0.5;
    const archSpringY = 12.2;
    const archInnerRadius = archHalfSpan;

    for (const side of [-1, 1]) {
      const px = side * pierCenterX;
      // Red Bharatpur stepped plinth bases
      this.addBox(g, redBaseMat, pierWidth + 1.9, 1.8, pierDepth + 1.9, px, 0.9, 0, false);
      this.addBox(g, redBaseMat, pierWidth + 1.0, 1.0, pierDepth + 1.0, px, 2.3, 0, false);

      // Main upright carved sandstone pier
      this.addBox(g, sandstoneMain, pierWidth, archSpringY + 3.2, pierDepth, px, (archSpringY + 3.2) * 0.5 + 2.6, 0, true);

      for (const fz of [-1, 1]) {
        // Flanking pilasters framing each face
        this.addBox(g, sandstoneDark, 0.95, archSpringY + 0.6, 0.48, px - 1.65, archSpringY * 0.5 + 2.4, fz * (pierDepth * 0.5 + 0.16), false);
        this.addBox(g, sandstoneDark, 0.95, archSpringY + 0.6, 0.48, px + 1.65, archSpringY * 0.5 + 2.4, fz * (pierDepth * 0.5 + 0.16), false);
        // Classic recessed side arch niche panel
        this.addBox(g, nicheMat, 1.5, 4.2, 0.25, px, 7.6, fz * (pierDepth * 0.5 + 0.08), false);
        this.addBox(g, sandstoneLight, 1.8, 0.45, 0.4, px, 9.9, fz * (pierDepth * 0.5 + 0.16), false);
        // Sculpted sunburst medallion above niche
        const med = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.25, 16), sandstoneLight);
        med.rotation.x = Math.PI / 2;
        med.position.set(px, 12.2, fz * (pierDepth * 0.5 + 0.16));
        g.add(med);
      }

      // Soft warm stone molding band inside archway base (no harsh emissive strip)
      this.addBox(g, sandstoneLight, 0.28, 0.45, pierDepth + 0.2, side * (archHalfSpan + 0.06), archSpringY, 0, false);
    }

    // Main vaulted arch with smooth cutout over all 4 highway lanes
    const outerHalfW = archHalfSpan + pierWidth;
    const spandrelTopY = archSpringY + archInnerRadius + 2.2;
    const archShape = new THREE.Shape();
    archShape.moveTo(-outerHalfW, archSpringY);
    archShape.lineTo(-outerHalfW, spandrelTopY);
    archShape.lineTo(outerHalfW, spandrelTopY);
    archShape.lineTo(outerHalfW, archSpringY);
    archShape.absarc(0, archSpringY, archInnerRadius, 0, Math.PI, false);
    archShape.lineTo(-outerHalfW, archSpringY);

    const archGeo = new THREE.ExtrudeGeometry(archShape, {
      depth: pierDepth,
      bevelEnabled: true,
      bevelThickness: 0.25,
      bevelSize: 0.22,
      bevelSegments: 2,
      curveSegments: 24
    });
    archGeo.translate(0, 0, -pierDepth * 0.5);
    const archMesh = new THREE.Mesh(archGeo, sandstoneMain);
    archMesh.castShadow = true;
    archMesh.receiveShadow = true;
    g.add(archMesh);

    // Molded inner arch trim ring + keystone + carved radial voussoir accents
    const trimGeo = new THREE.TorusGeometry(archInnerRadius + 0.3, 0.46, 8, 28, Math.PI);
    for (const fz of [-1, 1]) {
      const trim = new THREE.Mesh(trimGeo, sandstoneLight);
      trim.position.set(0, archSpringY, fz * (pierDepth * 0.5 + 0.14));
      g.add(trim);

      // Raised arch keystone at exact top of arch
      this.addBox(g, sandstoneDark, 1.45, 2.0, 0.68, 0, archSpringY + archInnerRadius + 0.65, fz * (pierDepth * 0.5 + 0.24), false);

      // Radial voussoir stone ribs around the arch ring
      for (let vi = 1; vi <= 7; vi++) {
        if (vi === 4) continue;
        const ang = (vi / 8) * Math.PI;
        const vx = Math.cos(ang) * (archInnerRadius + 0.38);
        const vy = archSpringY + Math.sin(ang) * (archInnerRadius + 0.38);
        const block = this.addBox(g, sandstoneDark, 0.9, 0.42, 0.45, vx, vy, fz * (pierDepth * 0.5 + 0.18), false);
        block.rotation.z = ang;
      }
    }

    // Projecting cornice molding with classic dentil tooth strip
    const corniceY = spandrelTopY + 0.55;
    this.addBox(g, sandstoneDark, outerHalfW * 2 + 1.8, 1.35, pierDepth + 1.8, 0, corniceY, 0, false);
    for (let dx = -outerHalfW + 1; dx <= outerHalfW - 1; dx += 1.6) {
      this.addBox(g, sandstoneLight, 0.72, 0.55, 0.55, dx, corniceY - 0.88, pierDepth * 0.5 + 0.55, false);
      this.addBox(g, sandstoneLight, 0.72, 0.55, 0.55, dx, corniceY - 0.88, -(pierDepth * 0.5 + 0.55), false);
    }

    // Carved inscription frieze band
    this.addBox(g, sandstoneLight, outerHalfW * 2 + 0.45, 2.55, pierDepth + 0.45, 0, corniceY + 1.9, 0, false);

    // Crisp high-res inscription plaques pushed cleanly clear of sandstone frieze (zero z-fighting!)
    const plaqueTex = this.makeSignTexture('INDIA GATE', '#e8caa3', '#4a2511', '#9c683d', 'इंडिया गेट · NEW DELHI · 1914–1919');
    const plaqueMat = new THREE.MeshBasicMaterial({ map: plaqueTex });
    const plaqueGeo = new THREE.PlaneGeometry(outerHalfW * 1.45, 2.25);
    const pFront = new THREE.Mesh(plaqueGeo, plaqueMat);
    pFront.position.set(0, corniceY + 1.9, pierDepth * 0.5 + 0.42);
    g.add(pFront);
    const pBack = new THREE.Mesh(plaqueGeo, plaqueMat);
    pBack.position.set(0, corniceY + 1.9, -(pierDepth * 0.5 + 0.42));
    pBack.rotation.y = Math.PI;
    g.add(pBack);

    // Iconic stepped attic crown + ceremonial top fire bowl
    this.addBox(g, sandstoneMain, outerHalfW * 1.82, 2.2, pierDepth * 0.9, 0, corniceY + 4.2, 0, false);
    this.addBox(g, sandstoneDark, outerHalfW * 1.64, 1.3, pierDepth * 0.82, 0, corniceY + 5.85, 0, false);
    this.addBox(g, sandstoneLight, 6.2, 1.4, 5.2, 0, corniceY + 7.05, 0, false);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.35, 1.2, 14), sandstoneDark);
    bowl.position.set(0, corniceY + 8.2, 0);
    g.add(bowl);

    return g;
  }

  /**
   * Iconic Indo-Saracenic Gateway of India positioned BESIDE the road on the Mumbai seafront
   * promenade (never blocking traffic!). Features basalt/ochre sandstone arch, central dome,
   * 4 corner octagonal turrets with domes & finials, side arches, and Hindi/English plaque.
   */
  private createGatewayOfIndia(): THREE.Group {
    const g = new THREE.Group();
    const stoneMaps = this.createSandstoneMaps();
    const basaltMain = new THREE.MeshStandardMaterial({
      map: stoneMaps.map,
      roughnessMap: stoneMaps.roughnessMap,
      color: 0xd9b48a,
      roughness: 0.88,
      metalness: 0.04
    });
    const basaltDark = new THREE.MeshStandardMaterial({
      map: stoneMaps.map,
      color: 0xa67e58,
      roughness: 0.9
    });
    const domeMat = new THREE.MeshStandardMaterial({ color: 0xe8c9a0, roughness: 0.84 });

    // Grounded broad plaza plinth beside the left sea wall
    const plinthX = -(ROAD.totalAsphaltWidth * 0.5 + 14.5);
    g.position.set(plinthX, 0, 0);
    g.rotation.y = Math.PI * 0.34; // Angled toward approaching riders for dramatic 3/4 view!

    this.addBox(g, basaltDark, 15.6, 1.4, 8.8, 0, 0.7, 0, false);

    // Main vaulted facade built with ExtrudeGeometry arch opening
    const shape = new THREE.Shape();
    shape.moveTo(-6.8, 1.4);
    shape.lineTo(-6.8, 13.8);
    shape.lineTo(6.8, 13.8);
    shape.lineTo(6.8, 1.4);
    shape.lineTo(3.2, 1.4);
    shape.lineTo(3.2, 6.2);
    shape.absarc(0, 6.2, 3.2, 0, Math.PI, false);
    shape.lineTo(-3.2, 1.4);
    shape.lineTo(-6.8, 1.4);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 5.6, bevelEnabled: true, bevelThickness: 0.18, bevelSize: 0.15, bevelSegments: 2, curveSegments: 18 });
    geo.translate(0, 0, -2.8);
    const main = new THREE.Mesh(geo, basaltMain);
    main.castShadow = true;
    main.receiveShadow = true;
    g.add(main);

    // Upper cornice & ornate central parapet
    this.addBox(g, basaltDark, 14.6, 1.1, 6.4, 0, 14.3, 0, false);
    this.addBox(g, basaltMain, 8.4, 1.4, 5.4, 0, 15.5, 0, false);

    // Iconic central dome + finial
    const centralDome = new THREE.Mesh(new THREE.SphereGeometry(2.8, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), domeMat);
    centralDome.position.set(0, 16.0, 0);
    g.add(centralDome);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.6, 8), basaltDark);
    finial.position.set(0, 19.3, 0);
    g.add(finial);

    // 4 Corner octagonal turrets crowned with small domes
    for (const sx of [-6.4, 6.4]) {
      for (const sz of [-2.8, 2.8]) {
        const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 16.2, 8), basaltDark);
        turret.position.set(sx, 9.2, sz);
        g.add(turret);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1.22, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), domeMat);
        cap.position.set(sx, 17.3, sz);
        g.add(cap);
      }
    }

    // Crisp Hindi/English plaque pushed well clear of extrude bevel (zero z-fighting!)
    const pTex = this.makeSignTexture('GATEWAY OF INDIA', '#d9b48a', '#3d220f', '#8a5d34', 'गेटवे ऑफ इंडिया · MUMBAI');
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.9), new THREE.MeshBasicMaterial({ map: pTex }));
    plaque.position.set(0, 12.2, 3.28);
    g.add(plaque);

    return g;
  }

  /**
   * Bandra-Worli style cable-stayed Sea-Link bridge spanning high across the highway.
   * Twin white A-frame pylons sit cleanly outside the guardrails with taut steel stay cables.
   */
  private createSeaLinkBridge(texts: LandmarkTexts): THREE.Group {
    const g = new THREE.Group();
    const span = ROAD.totalAsphaltWidth + 5.0;
    const pylonX = span * 0.5 + 1.8;
    const deckY = 8.4;

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xecf2f8, roughness: 0.42, metalness: 0.16 });
    const cableMat = new THREE.LineBasicMaterial({ color: 0xdce6f0, transparent: true, opacity: 0.85 });

    // Concrete deck slab & barriers
    this.addBox(g, this.concreteMat, span + 6.4, 0.95, 5.2, 0, deckY, 0, true);
    for (const fz of [-2.45, 2.45]) {
      this.addBox(g, whiteMat, span + 6.4, 0.72, 0.32, 0, deckY + 0.75, fz, false);
    }

    // Twin sleek towering white A-frame pylons outside the road + diagonal stay cables
    const cablePts: number[] = [];
    for (const side of [-1, 1]) {
      const px = side * pylonX;
      // Footing base
      this.addBox(g, this.concreteMat, 3.2, 1.2, 4.4, px, 0.6, 0, false);
      // Two leaning A-frame legs rising to 27m
      for (const lz of [-1.45, 1.45]) {
        const leg = this.addBox(g, whiteMat, 1.15, 28, 1.1, px, 14, lz * 0.65, false);
        leg.rotation.x = lz > 0 ? -0.055 : 0.055;
      }
      // Cross-beam tie at peak
      this.addBox(g, whiteMat, 1.4, 1.3, 2.8, px, 26.2, 0, false);
      this.addBox(g, whiteMat, 1.3, 0.9, 3.2, px, 19.5, 0, false);

      // Diagonal fan of steel stay cables anchored to bridge deck
      for (let ci = 1; ci <= 6; ci++) {
        const anchorY = 17.5 + ci * 1.45;
        const deckOffset = ci * 1.85 * -side;
        cablePts.push(px, anchorY, -1.6, px + deckOffset, deckY + 0.5, -2.35);
        cablePts.push(px, anchorY, 1.6, px + deckOffset, deckY + 0.5, 2.35);
      }
    }
    const cableGeo = new THREE.BufferGeometry();
    cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3));
    g.add(new THREE.LineSegments(cableGeo, cableMat));

    // Clean bilingual Sea Link signboard pushed cleanly clear of backing cabinet
    this.addBox(g, this.darkMetalMat, 8.4, 2.05, 0.24, 0, deckY + 0.1, 2.75, false);
    const sTex = this.makeSignTexture(texts.bridgeSign, '#0b3d2e', '#f8fafc', texts.stationColor);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.9, 1.72), new THREE.MeshBasicMaterial({ map: sTex }));
    sign.position.set(0, deckY + 0.1, 3.06);
    g.add(sign);

    return g;
  }

  /**
   * Procedural Hawa Mahal honeycomb jharokha window facade texture (5 stories of curved pink bays).
   */
  private createHawaMahalTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#cf6d62';
    ctx.fillRect(0, 0, 512, 512);

    const rows = 5;
    const cols = 7;
    const rh = 512 / rows;
    const cw = 512 / cols;

    for (let r = 0; r < rows; r++) {
      // Cream horizontal cornice trim separating each story
      ctx.fillStyle = '#f9e7d8';
      ctx.fillRect(0, r * rh, 512, 6);
      ctx.fillRect(0, r * rh + rh - 5, 512, 4);

      for (let col = 0; col < cols; col++) {
        const cx = col * cw + cw * 0.5;
        const cy = r * rh + rh * 0.55;
        // Scalloped cream jharokha bay outline
        ctx.fillStyle = '#f8e5d4';
        ctx.beginPath();
        ctx.arc(cx, cy - 12, cw * 0.34, Math.PI, 0, false);
        ctx.lineTo(cx + cw * 0.34, cy + 28);
        ctx.lineTo(cx - cw * 0.34, cy + 28);
        ctx.closePath();
        ctx.fill();

        // Dark recessed lattice opening
        ctx.fillStyle = '#4a2320';
        ctx.beginPath();
        ctx.arc(cx, cy - 10, cw * 0.22, Math.PI, 0, false);
        ctx.lineTo(cx + cw * 0.22, cy + 22);
        ctx.lineTo(cx - cw * 0.22, cy + 22);
        ctx.closePath();
        ctx.fill();

        // Crisp jali lattice crossbar
        ctx.fillStyle = '#e8c4b4';
        ctx.fillRect(cx - 1.5, cy - 26, 3, 48);
        ctx.fillRect(cx - cw * 0.22, cy + 2, cw * 0.44, 3);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * Iconic 5-story pink sandstone Hawa Mahal standing beside the road (never blocking traffic!).
   */
  private createHawaMahal(): THREE.Group {
    const g = new THREE.Group();
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xcf6d62, roughness: 0.86, metalness: 0.03 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf7e3d2, roughness: 0.82 });
    const jharokhaMat = new THREE.MeshStandardMaterial({
      map: this.createHawaMahalTexture(),
      roughness: 0.84,
      metalness: 0.02
    });

    // Placed on left roadside plaza angled slightly toward approaching riders
    g.position.set(-(ROAD.totalAsphaltWidth * 0.5 + 13.8), 0, 0);
    g.rotation.y = Math.PI * 0.36;

    // Grounded broad base plinth
    this.addBox(g, trimMat, 16.4, 0.9, 6.2, 0, 0.45, 0, false);

    // 5 stepped pyramidal stories with real jharokha lattice texture
    const tiers: Array<[number, number, number, number]> = [
      [15.4, 4.2, 4.8, 3.0],
      [13.4, 3.8, 4.4, 7.0],
      [11.0, 3.4, 4.0, 10.6],
      [8.2, 3.0, 3.6, 13.8],
      [5.2, 2.4, 3.2, 16.5]
    ];
    for (const [w, h, d, y] of tiers) {
      this.addBox(g, jharokhaMat, w, h, d, 0, y, 0, true);
      this.addBox(g, trimMat, w + 0.5, 0.28, d + 0.5, 0, y + h * 0.5 + 0.14, 0, false);
    }

    // Iconic scalloped rooftop curved domes & corner chhatri pavilions
    const domeGeo = new THREE.SphereGeometry(1.05, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
    for (const dx of [-5.2, -1.75, 1.75, 5.2]) {
      const domeY = Math.abs(dx) > 4 ? 12.6 : 18.0;
      const d = new THREE.Mesh(domeGeo, pinkMat);
      d.position.set(dx, domeY, 0);
      d.scale.set(Math.abs(dx) > 4 ? 0.85 : 1.0, 1.15, 0.85);
      g.add(d);
    }
    const topFinial = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.4, 8), trimMat);
    topFinial.position.set(0, 19.6, 0);
    g.add(topFinial);

    // Crisp Hindi/English plaque pushed safely clear of base wall (zero z-fighting)
    const pTex = this.makeSignTexture('HAWA MAHAL', '#cf6d62', '#ffffff', '#f7e3d2', 'हवा महल · JAIPUR');
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.6), new THREE.MeshBasicMaterial({ map: pTex }));
    plaque.position.set(0, 2.1, 2.88);
    g.add(plaque);

    return g;
  }

  /**
   * Pink sandstone Jaipur City Gate spanning cleanly over all 4 lanes (piers safely outside guardrails).
   */
  private createJaipurCityGate(): THREE.Group {
    const g = new THREE.Group();
    const pinkMain = new THREE.MeshStandardMaterial({ color: 0xcf6d62, roughness: 0.88, metalness: 0.03 });
    const pinkDark = new THREE.MeshStandardMaterial({ color: 0xa85249, roughness: 0.9 });
    const creamTrim = new THREE.MeshStandardMaterial({ color: 0xf7e3d2, roughness: 0.84 });

    const archHalfSpan = ROAD.totalAsphaltWidth * 0.5 + 1.25;
    const pierW = 4.6;
    const depth = 6.2;
    const springY = 9.4;
    const outerW = archHalfSpan + pierW;
    const topY = springY + archHalfSpan + 0.8;

    // Grounded corner piers with cream bases & rooftop chhatri dome kiosks perched atop parapet
    for (const side of [-1, 1]) {
      const px = side * (archHalfSpan + pierW * 0.5);
      this.addBox(g, creamTrim, pierW + 1.0, 1.2, depth + 1.0, px, 0.6, 0, false);
      this.addBox(g, pinkMain, pierW, springY + 1.4, depth, px, (springY + 1.4) * 0.5 + 1.0, 0, true);
      // Corner octagonal chhatri dome kiosks seated cleanly into the gate cornice
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 2.2, 8), pinkDark);
      base.position.set(px, topY + 1.72, 0);
      g.add(base);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.45, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), creamTrim);
      dome.position.set(px, topY + 2.82, 0);
      g.add(dome);
    }

    // Pointed/rounded Rajput archway cut cleanly over all 4 highway lanes
    const shape = new THREE.Shape();
    shape.moveTo(-outerW, springY);
    shape.lineTo(-outerW, topY);
    shape.lineTo(outerW, topY);
    shape.lineTo(outerW, springY);
    shape.absarc(0, springY, archHalfSpan, 0, Math.PI, false);
    shape.lineTo(-outerW, springY);
    const archGeo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.18, bevelSegments: 2, curveSegments: 22 });
    archGeo.translate(0, 0, -depth * 0.5);
    const archMesh = new THREE.Mesh(archGeo, pinkMain);
    archMesh.castShadow = true;
    archMesh.receiveShadow = true;
    g.add(archMesh);

    // Cream molded arch rim & battlement crenellations across top
    const rimGeo = new THREE.TorusGeometry(archHalfSpan + 0.25, 0.36, 8, 28, Math.PI);
    for (const fz of [-1, 1]) {
      const rim = new THREE.Mesh(rimGeo, creamTrim);
      rim.position.set(0, springY, fz * (depth * 0.5 + 0.14));
      g.add(rim);
    }
    this.addBox(g, creamTrim, outerW * 2 + 1.0, 0.75, depth + 0.9, 0, topY + 0.35, 0, false);
    for (let mx = -outerW + 1.2; mx <= outerW - 1.2; mx += 2.1) {
      this.addBox(g, pinkDark, 1.0, 0.85, depth * 0.92, mx, topY + 1.15, 0, false);
    }

    // Crisp high-res bilingual plaque pushed well clear of wall (zero z-fighting)
    const signTex = this.makeSignTexture('PINK CITY GATE', '#b55449', '#ffffff', '#f7e3d2', 'जयपुर · JAIPUR');
    const signGeo = new THREE.PlaneGeometry(outerW * 1.15, 1.95);
    const sMat = new THREE.MeshBasicMaterial({ map: signTex });
    const sf = new THREE.Mesh(signGeo, sMat);
    sf.position.set(0, topY - 1.05, depth * 0.5 + 0.44);
    g.add(sf);
    const sb = new THREE.Mesh(signGeo, sMat);
    sb.position.set(0, topY - 1.05, -(depth * 0.5 + 0.44));
    sb.rotation.y = Math.PI;
    g.add(sb);

    return g;
  }

  /**
   * Distant Rajput hill fort perched firmly on a sculpted rocky Aravalli hill mound.
   */
  private createHillFort(side: number): THREE.Group {
    const g = new THREE.Group();
    const hillMat = new THREE.MeshStandardMaterial({ color: 0xa67953, roughness: 0.96 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xc89d70, roughness: 0.9 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x9c724c, roughness: 0.92 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4dec4, roughness: 0.85 });

    // Solid rocky Aravalli hill plinth rising from ground level so the fort never floats
    g.position.set(side * 48, 0, 0);
    const hillBase = new THREE.Mesh(new THREE.CylinderGeometry(13, 24, 9.2, 9), hillMat);
    hillBase.position.set(0, 4.4, 0);
    g.add(hillBase);

    const fort = new THREE.Group();
    fort.position.y = 8.6;
    // Fortified outer rampart wall
    this.addBox(fort, stoneMat, 14, 5.2, 22, 0, 2.6, 0, false);
    // 4 Corner round watchtower bastions
    for (const bx of [-7, 7]) {
      for (const bz of [-10, 10]) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.35, 7.6, 8), darkMat);
        tower.position.set(bx, 3.8, bz);
        fort.add(tower);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), creamMat);
        cap.position.set(bx, 7.6, bz);
        fort.add(cap);
      }
    }
    // Inner palace courtyard block + dome
    this.addBox(fort, creamMat, 7.8, 5.8, 10.2, 0, 7.8, 0, false);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), stoneMat);
    dome.position.set(0, 10.6, 0);
    fort.add(dome);
    g.add(fort);
    return g;
  }

  private buildBiome(id: HighwayId): void {
    const group = new THREE.Group();
    const uniqueLandmarks: THREE.Object3D[] = [];
    const texts = BIOME_TEXTS[id];

    if (id === 'jaipur') {
      // Hawa Mahal beside the left avenue
      const hawaMahal = this.createHawaMahal();
      hawaMahal.position.z = -92;
      group.add(hawaMahal);
      uniqueLandmarks.push(hawaMahal);

      // Pink sandstone Jaipur City Gate spanning cleanly over the road
      const cityGate = this.createJaipurCityGate();
      cityGate.position.z = -196;
      group.add(cityGate);
      uniqueLandmarks.push(cityGate);

      // Amber-style hill forts perched on Aravalli hilltops
      const fortR = this.createHillFort(1);
      fortR.position.z = -148;
      group.add(fortR);
      uniqueLandmarks.push(fortR);

      const fortL = this.createHillFort(-1);
      fortL.position.z = -246;
      group.add(fortL);
      uniqueLandmarks.push(fortL);

      const station = this.createPetrolStation(texts, 1);
      station.position.z = -46;
      group.add(station);
      uniqueLandmarks.push(station);

      const bb1 = this.createBillboard(texts, 1);
      bb1.position.z = -255;
      group.add(bb1);
      uniqueLandmarks.push(bb1);
    } else if (id === 'mumbai') {
      // Gateway of India standing majestically beside the road on the seafront promenade
      const gateway = this.createGatewayOfIndia();
      gateway.position.z = -96;
      group.add(gateway);
      uniqueLandmarks.push(gateway);

      // Iconic Bandra-Worli cable-stayed Sea-Link bridge soaring above the avenue
      const seaLink = this.createSeaLinkBridge(texts);
      seaLink.position.z = -206;
      group.add(seaLink);
      uniqueLandmarks.push(seaLink);

      const station = this.createPetrolStation(texts, 1);
      station.position.z = -48;
      group.add(station);
      uniqueLandmarks.push(station);

      const bb1 = this.createBillboard(texts, 1);
      bb1.position.z = -148;
      group.add(bb1);
      uniqueLandmarks.push(bb1);

      const bb2 = this.createBillboard(texts, 1);
      bb2.position.z = -266;
      group.add(bb2);
      uniqueLandmarks.push(bb2);
    } else if (id === 'delhi') {
      // Heroic 3D India Gate spanning high above the avenue!
      const gate = this.createIndiaGate();
      gate.position.z = -108;
      group.add(gate);
      uniqueLandmarks.push(gate);

      // Bilingual Kartavya Path overhead gantry sign
      const bridge = this.createBridge(texts);
      bridge.position.z = -205;
      group.add(bridge);
      uniqueLandmarks.push(bridge);

      const station = this.createPetrolStation(texts, 1);
      station.position.z = -46;
      group.add(station);
      uniqueLandmarks.push(station);

      const bb1 = this.createBillboard(texts, -1);
      bb1.position.z = -156;
      group.add(bb1);
      uniqueLandmarks.push(bb1);

      const bb2 = this.createBillboard(texts, 1);
      bb2.position.z = -265;
      group.add(bb2);
      uniqueLandmarks.push(bb2);
    } else {
      const bridge = this.createBridge(texts);
      bridge.position.z = -95;
      group.add(bridge);
      uniqueLandmarks.push(bridge);

      const tunnel = this.createTunnel(id);
      tunnel.position.z = -215;
      group.add(tunnel);
      uniqueLandmarks.push(tunnel);

      const station = this.createPetrolStation(texts, 1);
      station.position.z = -48;
      group.add(station);
      uniqueLandmarks.push(station);

      const bb1 = this.createBillboard(texts, -1);
      bb1.position.z = -142;
      group.add(bb1);
      uniqueLandmarks.push(bb1);

      const bb2 = this.createBillboard(texts, 1);
      bb2.position.z = -268;
      group.add(bb2);
      uniqueLandmarks.push(bb2);
    }

    // Merge static sub-meshes inside every unique landmark (e.g. India Gate dentils/voussoirs) for massive draw-call reduction!
    for (const obj of uniqueLandmarks) {
      mergeStaticMeshes(obj);
    }

    // Instance slot accumulators
    const trunkSlots: InstanceSlot[] = [];
    const pineSlots: InstanceSlot[] = [];
    const snowCapSlots: InstanceSlot[] = [];
    const puffSlots: InstanceSlot[] = [];
    const cactusSlots: InstanceSlot[] = [];
    const bldgSlotsA: InstanceSlot[] = [];
    const bldgSlotsB: InstanceSlot[] = [];
    const roofSlots: InstanceSlot[] = [];
    const rooftopPropSlots: InstanceSlot[] = [];
    const neonSlots: InstanceSlot[] = [];

    const rowCount = 15;
    const step = this.propLoopSpan / rowCount;
    const pinePalette = [new THREE.Color(0x1d5b33), new THREE.Color(0x2c7a43)];
    const leafPalette =
      id === 'night_rain'
        ? [new THREE.Color(0x1e3830), new THREE.Color(0x254238)]
        : [new THREE.Color(0x2d6a4f), new THREE.Color(0x40916c)];
    const neonPalette = [new THREE.Color(0x38bdf8), new THREE.Color(0xe879f9)];

    for (let i = 0; i < rowCount; i++) {
      const z = 20 - i * step;
      if (id !== 'delhi' && id !== 'mumbai' && id !== 'jaipur' && z < -194 && z > -236) continue;
      if (id === 'delhi' && z < -94 && z > -122) continue;
      if (id === 'mumbai' && z < -192 && z > -220) continue;
      if (id === 'jaipur' && z < -182 && z > -210) continue;

      for (const side of [-1, 1]) {
        if (side === 1 && z < -34 && z > -64) continue;
        // Keep left side open for Gateway of India plaza & unobstructed Arabian Sea view
        if (id === 'mumbai' && side === -1 && z < -82 && z > -112) continue;
        // Keep left side open for Hawa Mahal plaza in Jaipur
        if (id === 'jaipur' && side === -1 && z < -76 && z > -108) continue;

        const seed = i + (side > 0 ? 5 : 1);
        const tx = side * (id === 'delhi' ? 12.6 + (i % 2) * 1.4 : id === 'mumbai' ? (side === -1 ? 11.4 : 11.6) : 11.2 + (i % 3) * 1.4);
        const tz = z + (i % 2) * 2.0;

        // Trees (instanced)
        if (id === 'mumbai') {
          // Coastal palm trees along Marine Drive promenade & city sidewalk
          trunkSlots.push({ x: tx, y: 2.8, z: tz, sx: 0.16, sy: 5.6, sz: 0.16, rx: 0, ry: 0, rz: side * 0.06 });
          const palmCol = new THREE.Color(seed % 2 === 0 ? 0x2d6a4f : 0x3b7d4c);
          for (let f = 0; f < 4; f++) {
            const ang = (f / 4) * Math.PI * 2 + seed;
            puffSlots.push({
              x: tx + Math.cos(ang) * 0.95,
              y: 5.45,
              z: tz + Math.sin(ang) * 0.95,
              sx: 1.15,
              sy: 0.28,
              sz: 0.55,
              rx: 0,
              ry: ang,
              rz: -0.25,
              color: palmCol
            });
          }
        } else if (id === 'desert') {
          const h = 2.8 + (seed % 3) * 0.7;
          cactusSlots.push({ x: tx, y: h * 0.5, z: tz, sx: 0.24, sy: h, sz: 0.24, rx: 0, ry: 0, rz: 0 });
          cactusSlots.push({ x: tx - 0.48, y: h * 0.62, z: tz, sx: 0.16, sy: 1.2, sz: 0.16, rx: 0, ry: 0, rz: Math.PI * 0.35 });
          cactusSlots.push({ x: tx + 0.45, y: h * 0.48, z: tz, sx: 0.16, sy: 1.0, sz: 0.16, rx: 0, ry: 0, rz: -Math.PI * 0.35 });
        } else if (id === 'snow' || id === 'forest') {
          trunkSlots.push({ x: tx, y: 1.25, z: tz, sx: 0.22, sy: 2.5, sz: 0.22, rx: 0, ry: 0, rz: 0 });
          const pCol = id === 'snow' ? new THREE.Color(0x254b44) : pinePalette[seed % pinePalette.length];
          for (let t = 0; t < 3; t++) {
            const radius = 1.95 - t * 0.48;
            const height = 2.6 - t * 0.35;
            const py = 2.6 + t * 1.35;
            pineSlots.push({ x: tx, y: py, z: tz, sx: radius, sy: height, sz: radius, rx: 0, ry: 0, rz: 0, color: pCol });
            if (id === 'snow') {
              snowCapSlots.push({
                x: tx,
                y: py + height * 0.32,
                z: tz,
                sx: radius * 0.72,
                sy: height * 0.45,
                sz: radius * 0.72,
                rx: 0,
                ry: 0,
                rz: 0
              });
            }
          }
        } else {
          trunkSlots.push({ x: tx, y: 1.25, z: tz, sx: 0.22, sy: 2.5, sz: 0.22, rx: 0, ry: 0, rz: 0 });
          const lCol = leafPalette[seed % leafPalette.length];
          const puffs: Array<[number, number, number, number]> = [
            [0, 3.2, 0, 1.35],
            [-0.75, 2.85, 0.4, 0.95],
            [0.8, 2.95, -0.35, 1.0]
          ];
          for (const [px, py, pz, r] of puffs) {
            puffSlots.push({ x: tx + px, y: py, z: tz + pz, sx: r, sy: r, sz: r, rx: 0, ry: seed, rz: 0, color: lCol });
          }
        }

        // Buildings with real architectural window textures (zero separate white stripe boxes!)
        // Mumbai: keep left side open for Arabian Sea & place tall skyline towers on the right!
        if ((id !== 'mumbai' || side === 1) && (i % 2 === 0 || id === 'city' || id === 'night_rain' || id === 'mumbai')) {
          const bx = side * (id === 'delhi' ? 31 + (i % 2) * 4.5 : id === 'mumbai' ? 23.5 + (i % 3) * 3.8 : 21.5 + (i % 3) * 4.5);
          const bz = z - 2;
          if (id === 'city' || id === 'night_rain' || id === 'mumbai') {
            const w = 7.4 + (seed % 4) * 1.4;
            const h = 15 + (seed % 5) * 5.2;
            const d = 8.4 + (seed % 3) * 1.6;
            const targetList = seed % 2 === 0 ? bldgSlotsA : bldgSlotsB;

            // Grounded broad podium retail base (prevents plain box look!)
            rooftopPropSlots.push({ x: bx, y: 1.8, z: bz, sx: w + 1.4, sy: 3.6, sz: d + 1.4, rx: 0, ry: 0, rz: 0 });
            // Main glass curtain-wall shaft
            targetList.push({ x: bx, y: h * 0.5 + 1.6, z: bz, sx: w, sy: h, sz: d, rx: 0, ry: 0, rz: 0 });
            // Stepped upper setback tier
            targetList.push({ x: bx, y: h + 3.4, z: bz, sx: w * 0.68, sy: 4.0, sz: d * 0.68, rx: 0, ry: 0, rz: 0 });
            // Architectural crown / parapet & slim antenna spire on alternate towers
            rooftopPropSlots.push({ x: bx, y: h + 5.75, z: bz, sx: w * 0.38, sy: 1.1, sz: d * 0.38, rx: 0, ry: 0, rz: 0 });
            if (seed % 3 === 0) {
              rooftopPropSlots.push({ x: bx, y: h + 8.6, z: bz, sx: 0.24, sy: 5.2, sz: 0.24, rx: 0, ry: 0, rz: 0 });
            }
            if (id === 'city' && seed % 2 === 0) {
              // Subtle steel architectural roof fin for authentic modern skyline silhouette
              rooftopPropSlots.push({ x: bx, y: h + 6.4, z: bz, sx: w * 0.72, sy: 1.8, sz: 0.45, rx: 0, ry: 0, rz: 0 });
            }
            if (id === 'night_rain' && seed % 2 === 0) {
              neonSlots.push({
                x: bx,
                y: h + 5.45,
                z: bz,
                sx: w * 0.72,
                sy: 0.3,
                sz: d * 0.72,
                rx: 0,
                ry: 0,
                rz: 0,
                color: neonPalette[seed % neonPalette.length]
              });
            }
          } else if (id === 'jaipur') {
            // Pink sandstone heritage shops & havelis with cream cornice bands
            const w = 9.4;
            const h = 6.8 + (seed % 2) * 2.4;
            const d = 9.2;
            const targetList = seed % 2 === 0 ? bldgSlotsA : bldgSlotsB;
            targetList.push({ x: bx, y: h * 0.5, z: bz, sx: w, sy: h, sz: d, rx: 0, ry: 0, rz: 0 });
            roofSlots.push({ x: bx, y: h + 0.32, z: bz, sx: w + 0.55, sy: 0.64, sz: d + 0.55, rx: 0, ry: 0, rz: 0 });
          } else if (id === 'delhi') {
            // Grand Lutyens' sandstone heritage buildings behind the green lawns
            const w = 10.5;
            const h = 7.4 + (seed % 2) * 2.2;
            const d = 10.0;
            const targetList = seed % 2 === 0 ? bldgSlotsA : bldgSlotsB;
            targetList.push({ x: bx, y: h * 0.5, z: bz, sx: w, sy: h, sz: d, rx: 0, ry: 0, rz: 0 });
            roofSlots.push({ x: bx, y: h + 0.35, z: bz, sx: w + 0.6, sy: 0.7, sz: d + 0.6, rx: 0, ry: 0, rz: 0 });
          } else if (id === 'desert') {
            const targetList = seed % 2 === 0 ? bldgSlotsA : bldgSlotsB;
            targetList.push({ x: bx, y: 2.1, z: bz, sx: 7.5, sy: 4.2, sz: 6.2, rx: 0, ry: 0, rz: 0 });
            roofSlots.push({ x: bx, y: 4.4, z: bz, sx: 7.9, sy: 0.5, sz: 6.6, rx: 0, ry: 0, rz: 0 });
          } else if (id === 'snow') {
            bldgSlotsA.push({ x: bx, y: 1.9, z: bz, sx: 6.2, sy: 3.8, sz: 6.6, rx: 0, ry: 0, rz: 0 });
            roofSlots.push({ x: bx, y: 5.4, z: bz, sx: 5.6, sy: 3.2, sz: 5.6, rx: 0, ry: Math.PI / 4, rz: 0 });
          } else {
            bldgSlotsA.push({ x: bx, y: 1.7, z: bz, sx: 5.8, sy: 3.4, sz: 6.0, rx: 0, ry: 0, rz: 0 });
            roofSlots.push({ x: bx, y: 4.7, z: bz, sx: 5.0, sy: 2.8, sz: 5.0, rx: 0, ry: Math.PI / 4, rz: 0 });
          }
        }
      }
    }

    const batches: InstancedBatch[] = [];
    const pushBatch = (b: InstancedBatch | null) => {
      if (b) batches.push(b);
    };

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x563d2d, roughness: 0.96 });
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x3b7a44, roughness: 0.85 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf0f7ff, roughness: 0.8 });

    // Create real architectural facade materials per biome (2 variants for skyscrapers/desert)
    let matA: THREE.MeshStandardMaterial;
    let matB: THREE.MeshStandardMaterial | null = null;
    if (id === 'city') {
      // Natural reflective dusk glass towers (restrained warm interior glow — zero white wash!)
      const fA = this.createBuildingFacadeMaps('#2c3f56', 6, 12, 0.28, '#ffdca3', 'glass', 11);
      const fB = this.createBuildingFacadeMaps('#4d4b59', 5, 10, 0.32, '#ffd08a', 'glass', 23);
      matA = new THREE.MeshStandardMaterial({
        map: fA.map,
        emissive: 0xffffff,
        emissiveMap: fA.emissiveMap,
        emissiveIntensity: 0.38,
        roughness: 0.34,
        metalness: 0.58,
        envMapIntensity: 0.9
      });
      matB = new THREE.MeshStandardMaterial({
        map: fB.map,
        emissive: 0xffffff,
        emissiveMap: fB.emissiveMap,
        emissiveIntensity: 0.36,
        roughness: 0.48,
        metalness: 0.36,
        envMapIntensity: 0.7
      });
      this.emissiveFacadeMats.push(matA, matB);
    } else if (id === 'night_rain') {
      const fA = this.createBuildingFacadeMaps('#131b2e', 6, 12, 0.48, '#ffd984', 'glass', 31);
      const fB = this.createBuildingFacadeMaps('#1b243b', 5, 10, 0.4, '#99f6e4', 'glass', 41);
      matA = new THREE.MeshStandardMaterial({
        map: fA.map,
        emissive: 0xffffff,
        emissiveMap: fA.emissiveMap,
        emissiveIntensity: 1.0,
        roughness: 0.32,
        metalness: 0.58
      });
      matB = new THREE.MeshStandardMaterial({
        map: fB.map,
        emissive: 0xffffff,
        emissiveMap: fB.emissiveMap,
        emissiveIntensity: 0.9,
        roughness: 0.35,
        metalness: 0.52
      });
      this.emissiveFacadeMats.push(matA, matB);
    } else if (id === 'desert') {
      const fA = this.createBuildingFacadeMaps('#c98e5e', 3, 2, 0.35, '#ffe0a3', 'stucco', 51);
      const fB = this.createBuildingFacadeMaps('#b36f48', 2, 2, 0.4, '#ffd485', 'stucco', 61);
      matA = new THREE.MeshStandardMaterial({
        map: fA.map,
        emissive: 0xffffff,
        emissiveMap: fA.emissiveMap,
        emissiveIntensity: 0.35,
        roughness: 0.92
      });
      matB = new THREE.MeshStandardMaterial({
        map: fB.map,
        emissive: 0xffffff,
        emissiveMap: fB.emissiveMap,
        emissiveIntensity: 0.35,
        roughness: 0.92
      });
      this.emissiveFacadeMats.push(matA, matB);
    } else if (id === 'mumbai') {
      // South Mumbai Art Deco & coastal glass towers (soft evening warm lights)
      const fA = this.createBuildingFacadeMaps('#364d66', 6, 12, 0.34, '#ffdda1', 'glass', 101);
      const fB = this.createBuildingFacadeMaps('#9c8672', 5, 9, 0.4, '#ffd796', 'stucco', 109);
      matA = new THREE.MeshStandardMaterial({
        map: fA.map,
        emissive: 0xffffff,
        emissiveMap: fA.emissiveMap,
        emissiveIntensity: 0.42,
        roughness: 0.38,
        metalness: 0.48
      });
      matB = new THREE.MeshStandardMaterial({
        map: fB.map,
        emissive: 0xffffff,
        emissiveMap: fB.emissiveMap,
        emissiveIntensity: 0.38,
        roughness: 0.82
      });
      this.emissiveFacadeMats.push(matA, matB);
    } else if (id === 'jaipur') {
      // Jaipur Pink City sandstone facades with warm morning windows
      const fA = this.createBuildingFacadeMaps('#cf7366', 4, 3, 0.36, '#ffe6ad', 'stucco', 121);
      const fB = this.createBuildingFacadeMaps('#bd6055', 3, 3, 0.4, '#ffd994', 'stucco', 131);
      matA = new THREE.MeshStandardMaterial({
        map: fA.map,
        emissive: 0xffffff,
        emissiveMap: fA.emissiveMap,
        emissiveIntensity: 0.32,
        roughness: 0.88
      });
      matB = new THREE.MeshStandardMaterial({
        map: fB.map,
        emissive: 0xffffff,
        emissiveMap: fB.emissiveMap,
        emissiveIntensity: 0.3,
        roughness: 0.88
      });
      this.emissiveFacadeMats.push(matA, matB);
    } else if (id === 'delhi') {
      // Lutyens' New Delhi warm cream & red sandstone government heritage facades
      const fA = this.createBuildingFacadeMaps('#d9b282', 5, 3, 0.52, '#ffe4a8', 'stucco', 91);
      const fB = this.createBuildingFacadeMaps('#b87452', 4, 3, 0.45, '#ffd891', 'stucco', 97);
      matA = new THREE.MeshStandardMaterial({
        map: fA.map,
        emissive: 0xffffff,
        emissiveMap: fA.emissiveMap,
        emissiveIntensity: 0.58,
        roughness: 0.86
      });
      matB = new THREE.MeshStandardMaterial({
        map: fB.map,
        emissive: 0xffffff,
        emissiveMap: fB.emissiveMap,
        emissiveIntensity: 0.52,
        roughness: 0.88
      });
      this.emissiveFacadeMats.push(matA, matB);
    } else if (id === 'snow') {
      const fA = this.createBuildingFacadeMaps('#6b442a', 3, 2, 0.65, '#ffcf70', 'wood', 71);
      matA = new THREE.MeshStandardMaterial({
        map: fA.map,
        emissive: 0xffffff,
        emissiveMap: fA.emissiveMap,
        emissiveIntensity: 0.72,
        roughness: 0.88
      });
      this.emissiveFacadeMats.push(matA);
    } else {
      const fA = this.createBuildingFacadeMaps('#5c3c27', 2, 2, 0.5, '#ffd782', 'wood', 81);
      matA = new THREE.MeshStandardMaterial({
        map: fA.map,
        emissive: 0xffffff,
        emissiveMap: fA.emissiveMap,
        emissiveIntensity: 0.52,
        roughness: 0.9
      });
      this.emissiveFacadeMats.push(matA);
    }

    const roofMat = new THREE.MeshStandardMaterial({
      color: id === 'snow' ? 0xf1f7ff : id === 'forest' ? 0x2d4a3a : id === 'delhi' ? 0x9c4a38 : id === 'jaipur' ? 0xf5e0cc : 0x7a828e,
      roughness: 0.84
    });
    const neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    pushBatch(this.createBatch(group, this.cylGeo, trunkMat, trunkSlots));
    pushBatch(this.createBatch(group, this.cylGeo, cactusMat, cactusSlots));
    pushBatch(this.createBatch(group, this.coneGeo, pineMat, pineSlots));
    pushBatch(this.createBatch(group, this.puffGeo, leafMat, puffSlots));
    pushBatch(this.createBatch(group, this.coneGeo, snowMat, snowCapSlots));
    pushBatch(this.createBatch(group, this.boxGeo, matA, bldgSlotsA));
    if (matB) pushBatch(this.createBatch(group, this.boxGeo, matB, bldgSlotsB));
    pushBatch(
      this.createBatch(group, id === 'desert' || id === 'delhi' || id === 'jaipur' ? this.boxGeo : this.pyramidRoofGeo, roofMat, roofSlots)
    );
    pushBatch(this.createBatch(group, this.boxGeo, this.darkMetalMat, rooftopPropSlots));
    pushBatch(this.createBatch(group, this.boxGeo, neonMat, neonSlots));

    group.visible = false;
    this.biomes.set(id, { group, uniqueLandmarks, batches });
    this.scene.add(group);
  }

  public setBiome(id: HighwayId): void {
    this.currentBiome = id;
    for (const [bId, data] of this.biomes.entries()) {
      data.group.visible = bId === id;
    }
  }

  /** Smoothly brightens lit architectural window panes at dusk and night (kept natural, less glow!) */
  public setNightFactor(nightFactor: number): void {
    const intensity = 0.22 + nightFactor * 0.58;
    for (const fm of this.emissiveFacadeMats) {
      fm.emissiveIntensity = intensity;
    }
  }

  public update(deltaMeters: number): void {
    const data = this.biomes.get(this.currentBiome);
    if (!data) return;

    const cullZ = -this.cullDistance;

    for (const obj of data.uniqueLandmarks) {
      obj.position.z += deltaMeters;
      if (obj.position.z > 42) {
        obj.position.z -= this.propLoopSpan;
      }
      obj.visible = obj.position.z > cullZ - 18 && obj.position.z < 34;
    }

    for (const batch of data.batches) {
      const { mesh, slots } = batch;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        s.z += deltaMeters;
        if (s.z > 42) {
          s.z -= this.propLoopSpan;
        }
        const inView = s.z > cullZ && s.z < 30;
        if (inView) {
          TMP_EULER.set(s.rx, s.ry, s.rz);
          TMP_QUAT.setFromEuler(TMP_EULER);
          TMP_POS.set(s.x, s.y, s.z);
          TMP_SCALE.set(s.sx, s.sy, s.sz);
        } else {
          TMP_QUAT.identity();
          TMP_POS.set(0, -50, 0);
          TMP_SCALE.copy(ZERO_SCALE);
        }
        TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
        mesh.setMatrixAt(i, TMP_MAT);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
