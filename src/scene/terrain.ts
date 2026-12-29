import * as THREE from 'three';
import { ROAD, type HighwayId } from '../types';

/** Deterministic pseudo-noise height function for natural hills, mesas & ridges */
function fbm(x: number, z: number): number {
  const s1 = Math.sin(x * 0.045 + z * 0.031) * Math.cos(z * 0.037 - x * 0.022);
  const s2 = Math.sin(x * 0.11 - z * 0.083) * 0.45;
  const s3 = Math.cos(x * 0.21 + z * 0.19) * 0.22;
  const s4 = Math.sin(x * 0.027 + z * 0.052 + 1.7) * 0.7;
  return s1 * 0.55 + s2 + s3 + s4 * 0.35;
}

interface TerrainPalette {
  low: THREE.Color;
  mid: THREE.Color;
  high: THREE.Color;
  peak: THREE.Color;
  amp: number;
  mesaStepping: boolean;
  roughness: number;
}

const PALETTES: Record<HighwayId, TerrainPalette> = {
  city: {
    low: new THREE.Color('#3b424d'),
    mid: new THREE.Color('#46515e'),
    high: new THREE.Color('#364152'),
    peak: new THREE.Color('#526278'),
    amp: 8,
    mesaStepping: false,
    roughness: 0.94
  },
  desert: {
    low: new THREE.Color('#c9955e'),
    mid: new THREE.Color('#b56c42'),
    high: new THREE.Color('#9c4a2d'),
    peak: new THREE.Color('#d88958'),
    amp: 21,
    mesaStepping: true,
    roughness: 0.96
  },
  snow: {
    low: new THREE.Color('#dbe8f5'),
    mid: new THREE.Color('#b7cadb'),
    high: new THREE.Color('#6a7e91'),
    peak: new THREE.Color('#f5fbff'),
    amp: 26,
    mesaStepping: false,
    roughness: 0.84
  },
  forest: {
    low: new THREE.Color('#2f5d38'),
    mid: new THREE.Color('#3d7344'),
    high: new THREE.Color('#264c34'),
    peak: new THREE.Color('#527a52'),
    amp: 18,
    mesaStepping: false,
    roughness: 0.92
  },
  night_rain: {
    low: new THREE.Color('#141c2b'),
    mid: new THREE.Color('#1c263b'),
    high: new THREE.Color('#24304a'),
    peak: new THREE.Color('#2c3c5c'),
    amp: 10,
    mesaStepping: false,
    roughness: 0.72
  },
  delhi: {
    low: new THREE.Color('#3b7a38'),
    mid: new THREE.Color('#316a30'),
    high: new THREE.Color('#4d6b3b'),
    peak: new THREE.Color('#5c7b48'),
    amp: 5.5,
    mesaStepping: false,
    roughness: 0.95
  },
  mumbai: {
    low: new THREE.Color('#3e4652'),
    mid: new THREE.Color('#4a5462'),
    high: new THREE.Color('#394754'),
    peak: new THREE.Color('#4c5c6b'),
    amp: 6.5,
    mesaStepping: false,
    roughness: 0.92
  },
  jaipur: {
    low: new THREE.Color('#c99a74'),
    mid: new THREE.Color('#b8835c'),
    high: new THREE.Color('#9c6e4b'),
    peak: new THREE.Color('#cca076'),
    amp: 16,
    mesaStepping: false,
    roughness: 0.95
  }
};

/**
 * Replaces plain pyramid mountains with reusable natural heightfield terrain strips
 * flanking both sides of the highway. Uses vertex colors & smooth normals so every
 * highway biome feels organic, sunlit, and stays fast (50–60 FPS).
 */
export class NaturalTerrain {
  private readonly group = new THREE.Group();
  private readonly chunks: THREE.Mesh[] = [];
  private readonly chunkLength = 100;
  private readonly chunkCount = 3;
  private readonly spanWidth = 115;
  private readonly roadEdgeOffset = ROAD.totalAsphaltWidth * 0.5 - 0.1;
  private readonly baseGroundMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    roughness: 0.95,
    metalness: 0.02
  });
  private readonly leftBaseGround: THREE.Mesh;
  private readonly rightBaseGround: THREE.Mesh;
  private readonly material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02
  });
  private readonly geometries: THREE.PlaneGeometry[] = [];
  private currentBiome: HighwayId = 'city';
  private cullDistance = 200;

  constructor(scene: THREE.Scene) {
    // Solid continuous base ground split into left/right planes so Mumbai can hide the left side to reveal the Arabian Sea!
    const roadEdge = ROAD.totalAsphaltWidth * 0.5 + 0.35;
    const leftWidth = 190 - roadEdge;
    const rightWidth = 190 + roadEdge;

    const leftGeo = new THREE.PlaneGeometry(leftWidth, 340);
    leftGeo.rotateX(-Math.PI / 2);
    this.leftBaseGround = new THREE.Mesh(leftGeo, this.baseGroundMat);
    this.leftBaseGround.position.set(-roadEdge - leftWidth * 0.5, -0.04, -130);
    this.leftBaseGround.receiveShadow = true;
    this.group.add(this.leftBaseGround);

    const rightGeo = new THREE.PlaneGeometry(rightWidth, 340);
    rightGeo.rotateX(-Math.PI / 2);
    this.rightBaseGround = new THREE.Mesh(rightGeo, this.baseGroundMat);
    this.rightBaseGround.position.set(-roadEdge + rightWidth * 0.5, -0.04, -130);
    this.rightBaseGround.receiveShadow = true;
    this.group.add(this.rightBaseGround);

    // Pre-allocate 3 looping terrain chunks per side (6 meshes total, zero runtime GC)
    for (const side of [-1, 1]) {
      for (let c = 0; c < this.chunkCount; c++) {
        const geo = new THREE.PlaneGeometry(this.spanWidth, this.chunkLength, 14, 10);
        geo.rotateX(-Math.PI / 2);
        this.geometries.push(geo);

        const mesh = new THREE.Mesh(geo, this.material);
        mesh.userData.side = side;
        mesh.userData.chunkIndex = c;
        const centerX = side * (this.roadEdgeOffset + this.spanWidth * 0.5);
        mesh.position.set(centerX, -0.06, 30 - c * this.chunkLength - this.chunkLength * 0.5);
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.chunks.push(mesh);
      }
    }

    scene.add(this.group);
    this.setBiome('city');
  }

  public setBiome(id: HighwayId): void {
    this.currentBiome = id;
    const p = PALETTES[id];
    this.material.roughness = p.roughness;
    this.baseGroundMat.color.copy(p.low);
    this.leftBaseGround.visible = id !== 'mumbai';
    const isFlatCorridor = id === 'city' || id === 'night_rain' || id === 'delhi' || id === 'mumbai' || id === 'jaipur';

    for (const mesh of this.chunks) {
      const side = mesh.userData.side as number;
      const chunkIdx = mesh.userData.chunkIndex as number;
      const geo = mesh.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;

      let colorAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colorAttr) {
        colorAttr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
        geo.setAttribute('color', colorAttr);
      }

      // Tile cleanly along Z using periodic phase so chunk seams match seamlessly
      const periodZ = this.chunkLength * this.chunkCount;

      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i); // -spanWidth/2 .. +spanWidth/2
        const lz = pos.getZ(i); // -chunkLength/2 .. +chunkLength/2

        // Distance outward from highway shoulder
        const distOut = side > 0 ? lx + this.spanWidth * 0.5 : this.spanWidth * 0.5 - lx;
        const t = Math.min(1, Math.max(0, distOut / this.spanWidth));

        // Wrap Z smoothly over the 300m loop for seamless tiling between chunks
        const worldZ = lz + chunkIdx * this.chunkLength;
        const zAngle = (worldZ / periodZ) * Math.PI * 2;
        const seamSafeZ = Math.sin(zAngle) * 42 + Math.cos(zAngle * 2) * 18;

        // Keep road embankment & building corridor completely flat on City/Night Rain/Delhi
        const flatEdge = isFlatCorridor ? 0.34 : 0.14;
        const riseMask = Math.pow(Math.max(0, (t - flatEdge) / (1 - flatEdge)), 1.45);
        const ridgeNoise = fbm(distOut * 0.65 * side, seamSafeZ * 0.72) * 0.5 + 0.5;
        let h = riseMask * (0.28 + ridgeNoise * 0.95) * p.amp;

        // Stepped plateau mesas for Desert canyon vibe
        if (p.mesaStepping && h > 4.5) {
          h = Math.min(p.amp * 0.92, Math.floor(h / 4.2) * 4.2 + Math.min(1, (h % 4.2) * 2.2) * 1.1);
        }

        // Flush with base ground right beside guardrails (zero gap or sky bleed!)
        if (distOut < (isFlatCorridor ? 22 : 3.5)) {
          h = -0.02;
        }

        pos.setY(i, h);

        // Natural height-based vertex coloring
        const hNorm = Math.min(1, Math.max(0, h / Math.max(1, p.amp)));
        const col = new THREE.Color();
        if (hNorm < 0.25) {
          col.lerpColors(p.low, p.mid, hNorm / 0.25);
        } else if (hNorm < 0.68) {
          col.lerpColors(p.mid, p.high, (hNorm - 0.25) / 0.43);
        } else {
          col.lerpColors(p.high, p.peak, (hNorm - 0.68) / 0.32);
        }

        // Slight shade variation along noise
        col.multiplyScalar(0.92 + ridgeNoise * 0.16);
        colorAttr.setXYZ(i, col.r, col.g, col.b);
      }

      // Hide left-side land terrain on Mumbai so the Arabian Sea renders cleanly!
      if (id === 'mumbai' && side === -1) {
        mesh.position.y = -4.0;
      } else {
        mesh.position.y = -0.06;
      }

      pos.needsUpdate = true;
      colorAttr.needsUpdate = true;
      geo.computeVertexNormals();
    }
  }

  public setCullDistance(dist: number): void {
    this.cullDistance = dist;
  }

  public update(deltaMeters: number): void {
    const totalLen = this.chunkLength * this.chunkCount;
    for (const mesh of this.chunks) {
      mesh.position.z += deltaMeters;
      if (mesh.position.z > 30 + this.chunkLength * 0.5) {
        mesh.position.z -= totalLen;
      }
      // Hide chunks completely past the fog/draw distance
      mesh.visible = mesh.position.z - this.chunkLength * 0.5 < 32 && mesh.position.z + this.chunkLength * 0.5 > -this.cullDistance - 20;
    }
  }

  public get biome(): HighwayId {
    return this.currentBiome;
  }
}
