import * as THREE from 'three';
import { GRAPHICS_PRESETS, type GraphicsPreset } from '../graphics';
import { ROAD, type GraphicsQuality, type HighwayId, type TimeOfDayMode } from '../types';
import { HighwayLandmarks } from './landmarks';
import { NaturalTerrain } from './terrain';
import { mergeStaticMeshes } from './mergeStatic';

interface BiomeTheme {
  skyTop: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  fogNear: number;
  fogFar: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  roadRoughness: number;
  roadMetalness: number;
  lampEmissive: THREE.Color;
  lampBaseIntensity: number;
}

const makeTheme = (
  skyTop: string,
  skyMid: string,
  skyHorizon: string,
  fogColor: string,
  fogNear: number,
  fogFar: number,
  hemiSky: string,
  hemiGround: string,
  hemiIntensity: number,
  sunColor: string,
  sunIntensity: number,
  rimColor: string,
  rimIntensity: number,
  roadRoughness: number,
  roadMetalness: number,
  lampEmissive: string,
  lampBaseIntensity: number
): BiomeTheme => ({
  skyTop: new THREE.Color(skyTop),
  skyMid: new THREE.Color(skyMid),
  skyHorizon: new THREE.Color(skyHorizon),
  fogColor: new THREE.Color(fogColor),
  fogNear,
  fogFar,
  hemiSky: new THREE.Color(hemiSky),
  hemiGround: new THREE.Color(hemiGround),
  hemiIntensity,
  sunColor: new THREE.Color(sunColor),
  sunIntensity,
  rimColor: new THREE.Color(rimColor),
  rimIntensity,
  roadRoughness,
  roadMetalness,
  lampEmissive: new THREE.Color(lampEmissive),
  lampBaseIntensity
});

const BIOME_THEMES: Record<HighwayId, BiomeTheme> = {
  city: makeTheme('#1e3658', '#527aa6', '#e6a56e', '#d99e70', 74, 220, '#dbe9f8', '#424752', 1.05, '#ffdbb0', 1.85, '#b8d4f0', 0.72, 0.82, 0.08, '#ffd27d', 1.15),
  desert: makeTheme('#245478', '#cf8c5d', '#f7ca77', '#e5b176', 74, 225, '#fff0d4', '#8b5e3c', 1.15, '#ffe0a3', 2.25, '#ffd6a5', 0.65, 0.9, 0.04, '#ffcf80', 0.8),
  snow: makeTheme('#496d8f', '#9cb7cf', '#e4eef7', '#d7e5f2', 64, 200, '#eef7ff', '#9fb4c7', 1.25, '#f5fbff', 1.7, '#d8eeff', 0.9, 0.58, 0.16, '#fff3d6', 1.2),
  forest: makeTheme('#1d4f78', '#68a1ba', '#cde6dd', '#b7d4c9', 66, 208, '#e8fff5', '#2f4d36', 1.1, '#fff5d6', 2.05, '#c9f2dc', 0.75, 0.86, 0.05, '#ffe9a8', 0.9),
  night_rain: makeTheme('#050814', '#0e1a36', '#233159', '#141e38', 48, 172, '#6380c4', '#1a2238', 0.95, '#9dbbff', 0.95, '#72efdd', 1.15, 0.24, 0.56, '#ffe099', 3.4),
  delhi: makeTheme('#1f2f5c', '#c8774e', '#f7b267', '#e8a86b', 74, 222, '#ffe8c2', '#3d5e3a', 1.12, '#ffcf87', 2.2, '#ffd8a8', 0.75, 0.82, 0.08, '#ffcf70', 2.2),
  mumbai: makeTheme('#142a4f', '#3d638c', '#cfa18b', '#879cb3', 68, 212, '#c8ddef', '#2f3d4c', 1.08, '#ffd9b3', 1.9, '#9fd0f0', 0.85, 0.72, 0.14, '#ffd98a', 2.0),
  jaipur: makeTheme('#356699', '#e3a172', '#fce0a2', '#e8be8e', 76, 224, '#fff2d6', '#b8825a', 1.18, '#ffe6b0', 2.15, '#ffd4a3', 0.68, 0.88, 0.04, '#ffcf70', 1.0)
};

// Reusable scratch colors & math objects (zero allocations per frame)
const NIGHT_SKY_TOP = new THREE.Color('#050914');
const NIGHT_SKY_MID = new THREE.Color('#0f1d3b');
const NIGHT_SKY_HORIZON = new THREE.Color('#1f2f54');
const NIGHT_FOG = new THREE.Color('#121c33');
const SUNSET_HORIZON = new THREE.Color('#ff8c42');
const DAY_SKY_TOP = new THREE.Color('#2161a8');
const DAY_SKY_MID = new THREE.Color('#6db4e8');
const DAY_SKY_HORIZON = new THREE.Color('#dceeff');
const TMP_TOP = new THREE.Color();
const TMP_MID = new THREE.Color();
const TMP_HOR = new THREE.Color();
const TMP_FOG = new THREE.Color();
const TMP_SUN = new THREE.Color();
const TMP_POS = new THREE.Vector3();
const TMP_QUAT = new THREE.Quaternion();
const TMP_SCALE = new THREE.Vector3();
const TMP_MAT = new THREE.Matrix4();
const ZERO_SCALE = new THREE.Vector3(0, 0, 0);

interface ScrollingSlot {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

interface InstancedTrack {
  mesh: THREE.InstancedMesh;
  slots: ScrollingSlot[];
  loopSpan: number;
}

/**
 * High-FPS highway environment:
 * - Natural fBM terrain (no pyramid mountains)
 * - Instanced landmarks (bridges, tunnels, petrol pumps, billboards, trees, buildings)
 * - Instanced guardrail posts, reflectors, street light poles, arms, and lamps
 * - Instanced lane dashes & rumble ticks (zero full-screen transparent alpha overdraw!)
 * - Real CC0 Poly Haven `asphalt_02` PBR textures
 * - PMREM sky reflections baked once per biome switch (no per-frame bake hitches!)
 * - Dynamic Low / Medium / High graphics quality presets
 */
export class HighwayEnvironment {
  private readonly scene: THREE.Scene;
  private readonly pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private readonly skyScene = new THREE.Scene();

  private readonly roadDiffMap: THREE.Texture;
  private readonly roadNorMap: THREE.Texture;
  private readonly roadRoughMap: THREE.Texture;
  private readonly roadMat: THREE.MeshStandardMaterial;

  private readonly skyMesh: THREE.Mesh;
  private readonly skyUniforms: {
    topColor: { value: THREE.Color };
    midColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
    sunDir: { value: THREE.Vector3 };
    time: { value: number };
    nightFactor: { value: number };
    cloudAmount: { value: number };
  };

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly lampMat: THREE.MeshBasicMaterial;

  private readonly terrain: NaturalTerrain;
  private readonly landmarks: HighwayLandmarks;
  private readonly tracks: InstancedTrack[] = [];
  private readonly urbanFootpaths = new THREE.Group();
  private readonly delhiLawns = new THREE.Group();
  private readonly jaipurFootpaths = new THREE.Group();
  private readonly delhiFountainGroups: THREE.Group[] = [];
  private readonly delhiFountainJets: THREE.Mesh[] = [];
  private readonly delhiCurbSlots: ScrollingSlot[] = [];
  private readonly delhiCurbMesh: THREE.InstancedMesh[] = [];
  private readonly mumbaiWaterfront = new THREE.Group();
  private seaTexture: THREE.CanvasTexture | null = null;
  private mumbaiLampSlots: ScrollingSlot[] = [];
  private mumbaiLampPosts: THREE.InstancedMesh | null = null;
  private mumbaiLampBulbs: THREE.InstancedMesh | null = null;
  private mumbaiTetraSlots: ScrollingSlot[] = [];
  private mumbaiTetraMesh: THREE.InstancedMesh | null = null;

  private readonly snowPoints: THREE.Points;
  private readonly rainLines: THREE.LineSegments;
  private currentBiome: HighwayId = 'city';
  private preset: GraphicsPreset = GRAPHICS_PRESETS.Medium;
  private cyclePhase = 0.28;
  private lastDayNightTick = 0;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    // Smooth gradient sky dome with soft wispy clouds & twinkling stars.
    // depthTest/depthWrite false + renderOrder -10 ensures it NEVER clips against camera.far!
    const skyGeo = new THREE.SphereGeometry(120, 32, 18);
    this.skyUniforms = {
      topColor: { value: new THREE.Color('#183661') },
      midColor: { value: new THREE.Color('#5a8ab8') },
      horizonColor: { value: new THREE.Color('#f5b06c') },
      sunDir: { value: new THREE.Vector3(0.32, 0.2, -0.92).normalize() },
      time: { value: 0 },
      nightFactor: { value: 0 },
      cloudAmount: { value: 0.55 }
    };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform float time;
        uniform float nightFactor;
        uniform float cloudAmount;
        varying vec3 vDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * noise2(p);
            p *= 2.03;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
          col = mix(col, topColor, smoothstep(0.24, 0.88, h));

          // Soft atmospheric sun glow (gentle, no harsh white blow-out)
          float sunDot = max(dot(dir, sunDir), 0.0);
          col += horizonColor * pow(sunDot, 10.0) * 0.28 * (1.0 - nightFactor * 0.8);
          col += vec3(1.0, 0.9, 0.72) * pow(sunDot, 160.0) * 0.55 * (1.0 - nightFactor * 0.9);

          // Smooth wispy procedural clouds above the horizon
          if (h > 0.03 && cloudAmount > 0.01) {
            vec2 uv = dir.xz / (h + 0.18) * 1.4 + vec2(time * 0.008, time * 0.003);
            float c = fbm(uv);
            float density = smoothstep(0.52 - cloudAmount * 0.14, 0.82, c) * smoothstep(0.03, 0.18, h) * (1.0 - smoothstep(0.62, 0.96, h));
            vec3 cloudLit = mix(vec3(0.95, 0.96, 1.0), horizonColor * 1.18 + vec3(0.25, 0.15, 0.06), 0.65);
            vec3 cloudShade = mix(midColor * 0.82, vec3(0.14, 0.18, 0.28), nightFactor * 0.8);
            vec3 cloudCol = mix(cloudShade, cloudLit, clamp(0.35 + pow(sunDot, 3.0) * 0.75, 0.0, 1.0));
            col = mix(col, cloudCol, density * (0.62 - nightFactor * 0.25));
          }

          // Subtle twinkling stars at dusk/night
          if (nightFactor > 0.15 && h > 0.08) {
            vec2 starUv = floor(dir.xz / max(0.08, h) * 85.0);
            float s = hash21(starUv);
            if (s > 0.992) {
              float tw = 0.6 + 0.4 * sin(time * 2.4 + s * 90.0);
              col += vec3(0.92, 0.95, 1.0) * tw * nightFactor * smoothstep(0.08, 0.35, h) * 0.85;
            }
          }

          // Below horizon softly matches fog horizon so zero dark seams ever appear
          if (dir.y < 0.0) {
            col = mix(horizonColor, horizonColor * 0.78, clamp(-dir.y * 4.0, 0.0, 1.0));
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.renderOrder = -10;
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);
    this.skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 12, 8), skyMat));

    scene.fog = new THREE.Fog('#e6a575', 65, 195);

    // Lighting rig
    this.hemiLight = new THREE.HemisphereLight('#e6f2ff', '#454a5e', 1.1);
    scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight('#b8dcff', 0.85);
    this.rimLight.position.set(-10, 9, 14);
    scene.add(this.rimLight);

    this.sunLight = new THREE.DirectionalLight('#ffddb0', 2.0);
    this.sunLight.position.set(22, 30, -18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(512, 512);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 75;
    const shadowBound = 12;
    this.sunLight.shadow.camera.left = -shadowBound;
    this.sunLight.shadow.camera.right = shadowBound;
    this.sunLight.shadow.camera.top = shadowBound;
    this.sunLight.shadow.camera.bottom = -shadowBound;
    this.sunLight.shadow.bias = -0.0008;
    scene.add(this.sunLight);

    // Genuine CC0 Poly Haven `asphalt_02` PBR textures
    const loader = new THREE.TextureLoader();
    const prepTex = (tex: THREE.Texture, isColor: boolean) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(3, 28);
      tex.anisotropy = 2;
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const texBase = `${import.meta.env.BASE_URL}assets/textures/`;
    const diff = loader.load(`${texBase}asphalt_diff.jpg`, () => {
      this.roadMat.needsUpdate = true;
    });
    const nor = loader.load(`${texBase}asphalt_nor.jpg`, () => {
      this.roadMat.needsUpdate = true;
    });
    const rough = loader.load(`${texBase}asphalt_rough.jpg`, () => {
      this.roadMat.needsUpdate = true;
    });
    this.roadDiffMap = prepTex(diff, true);
    this.roadNorMap = prepTex(nor, false);
    this.roadRoughMap = prepTex(rough, false);

    // Road plane
    const roadLen = ROAD.segmentLength + 40;
    const roadGeo = new THREE.PlaneGeometry(ROAD.totalAsphaltWidth, roadLen);
    roadGeo.rotateX(-Math.PI / 2);
    this.roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.roadDiffMap,
      normalMap: this.roadNorMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: this.roadRoughMap,
      roughness: 0.84,
      metalness: 0.08,
      envMapIntensity: 0.7
    });
    const roadMesh = new THREE.Mesh(roadGeo, this.roadMat);
    roadMesh.position.set(0, 0, -roadLen * 0.5 + 24);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    // Solid yellow outer road lines (2 cheap opaque strips — zero alpha overdraw!)
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xf4b400 });
    const edgeGeo = new THREE.PlaneGeometry(0.18, roadLen);
    edgeGeo.rotateX(-Math.PI / 2);
    const edgeOffset = ROAD.roadWidth * 0.5;
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(edgeGeo, yellowLineMat);
      edge.position.set(side * edgeOffset, 0.015, -roadLen * 0.5 + 24);
      scene.add(edge);
    }

    // Instanced white dashed lane dividers (1 draw call for all lanes!)
    const dashGeo = new THREE.PlaneGeometry(0.16, 3.2);
    dashGeo.rotateX(-Math.PI / 2);
    const whiteMarkMat = new THREE.MeshBasicMaterial({ color: 0xeef2f6 });
    const dashLoop = 240;
    const dashStep = 10;
    const dashRows = Math.floor(dashLoop / dashStep);
    const dashSlots: ScrollingSlot[] = [];
    for (let i = 0; i < dashRows; i++) {
      const z = 24 - i * dashStep;
      for (let lane = 1; lane < ROAD.laneCount; lane++) {
        const lx = -ROAD.roadWidth * 0.5 + lane * ROAD.laneWidth;
        dashSlots.push({ x: lx, y: 0.016, z, sx: 1, sy: 1, sz: 1 });
      }
    }
    this.createTrack(dashGeo, whiteMarkMat, dashSlots, dashLoop);

    // Instanced shoulder rumble strip ticks (1 draw call!)
    const tickGeo = new THREE.PlaneGeometry(0.32, 1.1);
    tickGeo.rotateX(-Math.PI / 2);
    const tickSlots: ScrollingSlot[] = [];
    const tickStep = 6;
    const tickRows = Math.floor(dashLoop / tickStep);
    for (let i = 0; i < tickRows; i++) {
      const z = 24 - i * tickStep;
      for (const side of [-1, 1]) {
        tickSlots.push({ x: side * (edgeOffset + 0.45), y: 0.014, z, sx: 1, sy: 1, sz: 1 });
      }
    }
    this.createTrack(tickGeo, whiteMarkMat, tickSlots, dashLoop);

    // Continuous metallic guard rails (no shadow casting for speed)
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xc2c9d4,
      metalness: 0.65,
      roughness: 0.36
    });
    const railEdgeX = ROAD.totalAsphaltWidth * 0.5 + 0.35;
    const beamGeo = new THREE.BoxGeometry(0.16, 0.32, roadLen);
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(beamGeo, railMat);
      beam.position.set(side * railEdgeX, 0.62, -roadLen * 0.5 + 24);
      beam.castShadow = false;
      beam.receiveShadow = false;
      scene.add(beam);
    }

    // Instanced guardrail posts, reflectors, street light poles, arms, and lamps (5 draw calls total!)
    const propLoop = 240;
    const postStep = 12;
    const postRows = Math.floor(propLoop / postStep);
    const postSlots: ScrollingSlot[] = [];
    const reflectorSlots: ScrollingSlot[] = [];
    const poleSlots: ScrollingSlot[] = [];
    const armSlots: ScrollingSlot[] = [];
    const lampSlots: ScrollingSlot[] = [];

    for (let i = 0; i < postRows; i++) {
      const z = 28 - i * postStep;
      for (const side of [-1, 1]) {
        postSlots.push({ x: side * (railEdgeX + 0.08), y: 0.37, z, sx: 0.14, sy: 0.75, sz: 0.14 });
        if (i % 2 === 0) {
          reflectorSlots.push({ x: side * (railEdgeX - 0.05), y: 0.66, z, sx: 0.09, sy: 0.22, sz: 0.16 });
          poleSlots.push({ x: side * (railEdgeX + 0.95), y: 3.2, z, sx: 0.1, sy: 6.4, sz: 0.1 });
          armSlots.push({ x: side * (railEdgeX + 0.05), y: 6.3, z, sx: 1.9, sy: 0.12, sz: 0.14 });
          lampSlots.push({ x: side * (railEdgeX - 0.65), y: 6.22, z, sx: 0.8, sy: 0.12, sz: 0.28 });
        }
      }
    }

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const markerMat = new THREE.MeshBasicMaterial({ color: 0xff9d00 });
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0xffe6a3 });

    this.createTrack(boxGeo, railMat, postSlots, propLoop);
    this.createTrack(boxGeo, markerMat, reflectorSlots, propLoop);
    this.createTrack(boxGeo, railMat, poleSlots, propLoop);
    this.createTrack(boxGeo, railMat, armSlots, propLoop);
    this.createTrack(boxGeo, this.lampMat, lampSlots, propLoop);

    // Solid raised concrete footpaths & curbs along both sides (grounds City/Night Rain/Delhi buildings!)
    const walkMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92, metalness: 0.04 });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88, metalness: 0.05 });
    const walkWidth = 24;
    const walkGeo = new THREE.BoxGeometry(walkWidth, 0.18, roadLen);
    const curbGeo = new THREE.BoxGeometry(0.45, 0.24, roadLen);
    for (const side of [-1, 1]) {
      const walk = new THREE.Mesh(walkGeo, walkMat);
      walk.position.set(side * (railEdgeX + walkWidth * 0.5 + 0.1), 0.06, -roadLen * 0.5 + 24);
      walk.receiveShadow = true;
      this.urbanFootpaths.add(walk);

      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(side * (railEdgeX + 0.18), 0.1, -roadLen * 0.5 + 24);
      this.urbanFootpaths.add(curb);
    }
    mergeStaticMeshes(this.urbanFootpaths);
    scene.add(this.urbanFootpaths);

    // Wide lush Kartavya Path green lawns, reflective canals, stone walkways & sandstone curbs for Delhi
    const lawnCanvas = document.createElement('canvas');
    lawnCanvas.width = 256;
    lawnCanvas.height = 256;
    const lctx = lawnCanvas.getContext('2d')!;
    lctx.fillStyle = '#2d6a34';
    lctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      lctx.fillStyle = (y / 32) % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
      lctx.fillRect(0, y, 256, 16);
    }
    const lawnTex = new THREE.CanvasTexture(lawnCanvas);
    lawnTex.wrapS = THREE.RepeatWrapping;
    lawnTex.wrapT = THREE.RepeatWrapping;
    lawnTex.repeat.set(6, 24);
    lawnTex.colorSpace = THREE.SRGBColorSpace;
    const lawnMat = new THREE.MeshStandardMaterial({ map: lawnTex, roughness: 0.94, metalness: 0.0 });
    const sandstonePathMat = new THREE.MeshStandardMaterial({ color: 0xc29368, roughness: 0.88 });
    const sandstoneRimMat = new THREE.MeshStandardMaterial({ color: 0xab7a50, roughness: 0.86 });
    const canalWaterMat = new THREE.MeshStandardMaterial({
      color: 0x2f6d80,
      roughness: 0.16,
      metalness: 0.65,
      envMapIntensity: 1.1
    });
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x215729, roughness: 0.92 });
    const lawnWidth = 38;
    const lawnGeo = new THREE.BoxGeometry(lawnWidth, 0.16, roadLen);
    const sPathGeo = new THREE.BoxGeometry(2.6, 0.2, roadLen);
    const canalGeo = new THREE.BoxGeometry(3.4, 0.08, roadLen);
    const canalRimGeo = new THREE.BoxGeometry(0.32, 0.24, roadLen);
    const hedgeGeo = new THREE.BoxGeometry(0.7, 0.72, roadLen);

    for (const side of [-1, 1]) {
      const lawn = new THREE.Mesh(lawnGeo, lawnMat);
      lawn.position.set(side * (railEdgeX + 2.8 + lawnWidth * 0.5), 0.04, -roadLen * 0.5 + 24);
      lawn.receiveShadow = true;
      this.delhiLawns.add(lawn);

      // Red sandstone Kartavya Path walkway bordering the avenue
      const sp = new THREE.Mesh(sPathGeo, sandstonePathMat);
      sp.position.set(side * (railEdgeX + 1.5), 0.07, -roadLen * 0.5 + 24);
      sp.receiveShadow = true;
      this.delhiLawns.add(sp);

      // Clipped ornamental lawn hedge
      const hedge = new THREE.Mesh(hedgeGeo, hedgeMat);
      hedge.position.set(side * (railEdgeX + 3.2), 0.44, -roadLen * 0.5 + 24);
      this.delhiLawns.add(hedge);

      // Classic Kartavya Path reflective water canal flanked by sandstone coping rims
      const canalX = side * (railEdgeX + 8.6);
      const canal = new THREE.Mesh(canalGeo, canalWaterMat);
      canal.position.set(canalX, 0.13, -roadLen * 0.5 + 24);
      this.delhiLawns.add(canal);
      for (const rSide of [-1, 1]) {
        const rim = new THREE.Mesh(canalRimGeo, sandstoneRimMat);
        rim.position.set(canalX + rSide * 1.82, 0.2, -roadLen * 0.5 + 24);
        this.delhiLawns.add(rim);
      }

      // Red/cream heritage alternating curb edge blocks along the Delhi road shoulder (scrolls smoothly!)
      const curbCount = 34;
      const curbBlockGeo = new THREE.BoxGeometry(0.42, 0.2, 3.2);
      const creamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
      const creamColor = new THREE.Color(0xebd7bc);
      const redColor = new THREE.Color(0xa64e38);
      const inst = new THREE.InstancedMesh(curbBlockGeo, creamMat, curbCount);
      inst.frustumCulled = false;
      TMP_QUAT.identity();
      TMP_SCALE.set(1, 1, 1);
      for (let ci = 0; ci < curbCount; ci++) {
        const cx = side * (railEdgeX + 0.18);
        const cz = 24 - ci * 7.2;
        this.delhiCurbSlots.push({ x: cx, y: 0.11, z: cz, sx: 1, sy: 1, sz: 1 });
        TMP_POS.set(cx, 0.11, cz);
        TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
        inst.setMatrixAt(ci, TMP_MAT);
        inst.setColorAt(ci, ci % 2 === 0 ? redColor : creamColor);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      this.delhiCurbMesh.push(inst);
      this.delhiLawns.add(inst);
    }

    // Tiered sandstone fountains inside the Kartavya Path canals with soft water-jet plumes
    const fountainMat = new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: 0.8 });
    const jetMat = new THREE.MeshBasicMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.6 });
    const bowlGeo = new THREE.CylinderGeometry(1.15, 0.72, 0.42, 12);
    const jetGeo = new THREE.ConeGeometry(0.48, 2.2, 8, 1, true);
    for (let fi = 0; fi < 5; fi++) {
      const fGroup = new THREE.Group();
      fGroup.position.z = -24 - fi * 52;
      for (const side of [-1, 1]) {
        const fx = side * (railEdgeX + 8.6);
        const bowl = new THREE.Mesh(bowlGeo, fountainMat);
        bowl.position.set(fx, 0.34, 0);
        fGroup.add(bowl);

        const jet = new THREE.Mesh(jetGeo, jetMat);
        jet.position.set(fx, 1.5, 0);
        jet.rotation.x = Math.PI;
        fGroup.add(jet);
        this.delhiFountainJets.push(jet);
      }
      this.delhiFountainGroups.push(fGroup);
      this.delhiLawns.add(fGroup);
    }

    this.delhiLawns.visible = false;
    mergeStaticMeshes(
      this.delhiLawns,
      new Set<THREE.Object3D>([...this.delhiFountainGroups, ...this.delhiCurbMesh])
    );
    scene.add(this.delhiLawns);

    // Mumbai Marine Drive waterfront: Arabian Sea (left), tetrapod sea wall, curved Queen's Necklace promenade & city footpath (right)
    const promMat = new THREE.MeshStandardMaterial({ color: 0x9c958b, roughness: 0.88 });
    const seaWallMat = new THREE.MeshStandardMaterial({ color: 0x737982, roughness: 0.9 });
    const promWidth = 6.4;
    const prom = new THREE.Mesh(new THREE.BoxGeometry(promWidth, 0.22, roadLen), promMat);
    prom.position.set(-(railEdgeX + promWidth * 0.5 + 0.1), 0.09, -roadLen * 0.5 + 24);
    prom.receiveShadow = true;
    this.mumbaiWaterfront.add(prom);

    // Low concrete Marine Drive parapet wall facing the sea
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.92, roadLen), seaWallMat);
    wall.position.set(-(railEdgeX + promWidth + 0.35), 0.48, -roadLen * 0.5 + 24);
    this.mumbaiWaterfront.add(wall);

    // Right-side paved South Mumbai city footpath under tall skyline towers
    const rightWalk = new THREE.Mesh(new THREE.BoxGeometry(28, 0.2, roadLen), walkMat);
    rightWalk.position.set(railEdgeX + 14.1, 0.06, -roadLen * 0.5 + 24);
    rightWalk.receiveShadow = true;
    this.mumbaiWaterfront.add(rightWalk);

    // Shimmering animated Arabian Sea texture extending far to the left horizon
    const seaCanvas = document.createElement('canvas');
    seaCanvas.width = 256;
    seaCanvas.height = 256;
    const sctx = seaCanvas.getContext('2d')!;
    sctx.fillStyle = '#1b4965';
    sctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 10) {
      sctx.fillStyle = y % 20 === 0 ? 'rgba(120,185,215,0.18)' : 'rgba(10,30,48,0.2)';
      sctx.fillRect(0, y, 256, 4);
    }
    this.seaTexture = new THREE.CanvasTexture(seaCanvas);
    this.seaTexture.wrapS = THREE.RepeatWrapping;
    this.seaTexture.wrapT = THREE.RepeatWrapping;
    this.seaTexture.repeat.set(14, 18);
    this.seaTexture.colorSpace = THREE.SRGBColorSpace;
    const seaMat = new THREE.MeshStandardMaterial({
      map: this.seaTexture,
      color: 0x387091,
      roughness: 0.22,
      metalness: 0.58,
      envMapIntensity: 1.15
    });
    const seaGeo = new THREE.PlaneGeometry(180, roadLen);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMesh = new THREE.Mesh(seaGeo, seaMat);
    seaMesh.position.set(-(railEdgeX + promWidth + 90.4), -0.32, -roadLen * 0.5 + 24);
    this.mumbaiWaterfront.add(seaMesh);

    // Instanced concrete tetrapod breakwaters along the sea wall edge
    const tetraCount = 44;
    const tetraGeo = new THREE.OctahedronGeometry(0.65, 0);
    const tetraMat = new THREE.MeshStandardMaterial({ color: 0x626973, roughness: 0.94 });
    this.mumbaiTetraMesh = new THREE.InstancedMesh(tetraGeo, tetraMat, tetraCount);
    this.mumbaiTetraMesh.frustumCulled = false;
    TMP_QUAT.identity();
    for (let ti = 0; ti < tetraCount; ti++) {
      const tz = 24 - ti * 5.6;
      const tx = -(railEdgeX + promWidth + 1.5 + (ti % 3) * 0.65);
      this.mumbaiTetraSlots.push({ x: tx, y: -0.05, z: tz, sx: 1.1, sy: 0.9, sz: 1.1 });
      TMP_POS.set(tx, -0.05, tz);
      TMP_SCALE.set(1.1, 0.9, 1.1);
      TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
      this.mumbaiTetraMesh.setMatrixAt(ti, TMP_MAT);
    }
    this.mumbaiTetraMesh.instanceMatrix.needsUpdate = true;
    this.mumbaiWaterfront.add(this.mumbaiTetraMesh);

    // Queen's Necklace promenade lamps with gentle sweeping Marine Drive visual offset
    const lampCount = 20;
    const pGeo = new THREE.BoxGeometry(0.14, 4.4, 0.14);
    const bGeo = new THREE.SphereGeometry(0.28, 8, 6);
    const pMat = new THREE.MeshStandardMaterial({ color: 0x262f3d, metalness: 0.6, roughness: 0.4 });
    const bMat = new THREE.MeshBasicMaterial({ color: 0xffe09c });
    this.mumbaiLampPosts = new THREE.InstancedMesh(pGeo, pMat, lampCount);
    this.mumbaiLampBulbs = new THREE.InstancedMesh(bGeo, bMat, lampCount);
    this.mumbaiLampPosts.frustumCulled = false;
    this.mumbaiLampBulbs.frustumCulled = false;
    for (let li = 0; li < lampCount; li++) {
      const lz = 24 - li * 12;
      const lx = -(railEdgeX + promWidth - 0.5);
      this.mumbaiLampSlots.push({ x: lx, y: 2.3, z: lz, sx: 1, sy: 1, sz: 1 });
      TMP_POS.set(lx, 2.3, lz);
      TMP_SCALE.set(1, 1, 1);
      TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
      this.mumbaiLampPosts.setMatrixAt(li, TMP_MAT);
      TMP_POS.set(lx, 4.6, lz);
      TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
      this.mumbaiLampBulbs.setMatrixAt(li, TMP_MAT);
    }
    this.mumbaiLampPosts.instanceMatrix.needsUpdate = true;
    this.mumbaiLampBulbs.instanceMatrix.needsUpdate = true;
    this.mumbaiWaterfront.add(this.mumbaiLampPosts, this.mumbaiLampBulbs);

    this.mumbaiWaterfront.visible = false;
    scene.add(this.mumbaiWaterfront);

    // Jaipur Pink City sandstone footpaths & cream-trimmed borders
    const jWalkMat = new THREE.MeshStandardMaterial({ color: 0xc97b6d, roughness: 0.9, metalness: 0.02 });
    const jCurbMat = new THREE.MeshStandardMaterial({ color: 0xf7e6d5, roughness: 0.85 });
    const jWalkGeo = new THREE.BoxGeometry(28, 0.18, roadLen);
    const jCurbGeo = new THREE.BoxGeometry(0.45, 0.24, roadLen);
    for (const side of [-1, 1]) {
      const jw = new THREE.Mesh(jWalkGeo, jWalkMat);
      jw.position.set(side * (railEdgeX + 14.1), 0.06, -roadLen * 0.5 + 24);
      jw.receiveShadow = true;
      this.jaipurFootpaths.add(jw);
      const jc = new THREE.Mesh(jCurbGeo, jCurbMat);
      jc.position.set(side * (railEdgeX + 0.18), 0.1, -roadLen * 0.5 + 24);
      this.jaipurFootpaths.add(jc);
    }
    this.jaipurFootpaths.visible = false;
    mergeStaticMeshes(this.jaipurFootpaths);
    scene.add(this.jaipurFootpaths);

    // Natural heightfield terrain & instanced biome landmarks
    this.terrain = new NaturalTerrain(scene);
    this.landmarks = new HighwayLandmarks(scene);

    // Lightweight weather particles: Snow (pooled)
    const snowCount = 220;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 42;
      snowPos[i * 3 + 1] = Math.random() * 16;
      snowPos[i * 3 + 2] = 10 - Math.random() * 82;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.24, transparent: true, opacity: 0.82, depthWrite: false })
    );
    this.snowPoints.visible = false;
    scene.add(this.snowPoints);

    // Lightweight weather particles: Rain streaks (pooled)
    const rainCount = 200;
    const rainPos = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 36;
      const ry = Math.random() * 16;
      const rz = 8 - Math.random() * 76;
      rainPos[i * 6] = rx;
      rainPos[i * 6 + 1] = ry;
      rainPos[i * 6 + 2] = rz;
      rainPos[i * 6 + 3] = rx;
      rainPos[i * 6 + 4] = ry - 1.35;
      rainPos[i * 6 + 5] = rz + 0.35;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    this.rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({ color: 0x99ccff, transparent: true, opacity: 0.48 })
    );
    this.rainLines.visible = false;
    scene.add(this.rainLines);

    this.setHighway('city');
  }

  private createTrack(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    slots: ScrollingSlot[],
    loopSpan: number
  ): void {
    const mesh = new THREE.InstancedMesh(geo, mat, slots.length);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    TMP_QUAT.identity();
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      TMP_POS.set(s.x, s.y, s.z);
      TMP_SCALE.set(s.sx, s.sy, s.sz);
      TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
      mesh.setMatrixAt(i, TMP_MAT);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.scene.add(mesh);
    this.tracks.push({ mesh, slots, loopSpan });
  }

  public applyGraphicsQuality(quality: GraphicsQuality, timeOfDay: TimeOfDayMode = 'Auto'): void {
    const preset = GRAPHICS_PRESETS[quality];
    this.preset = preset;

    // Update road texture anisotropy
    this.roadDiffMap.anisotropy = preset.anisotropy;
    this.roadNorMap.anisotropy = preset.anisotropy;
    this.roadRoughMap.anisotropy = preset.anisotropy;
    this.roadDiffMap.needsUpdate = true;
    this.roadNorMap.needsUpdate = true;
    this.roadRoughMap.needsUpdate = true;

    // Update shadow camera tightness & resolution
    this.sunLight.castShadow = preset.shadowsEnabled;
    if (preset.shadowsEnabled) {
      this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      const b = preset.shadowBound;
      this.sunLight.shadow.camera.left = -b;
      this.sunLight.shadow.camera.right = b;
      this.sunLight.shadow.camera.top = b;
      this.sunLight.shadow.camera.bottom = -b;
      this.sunLight.shadow.camera.updateProjectionMatrix();
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    // Update far culling distances
    this.landmarks.setCullDistance(preset.cullDistance);
    this.terrain.setCullDistance(preset.cullDistance);

    // Toggle reflections cleanly
    if (preset.reflectionsEnabled) {
      this.bakeEnvironmentReflections();
    } else {
      this.scene.environment = null;
    }

    this.snowPoints.visible = preset.weatherEnabled && this.currentBiome === 'snow';
    this.rainLines.visible = preset.weatherEnabled && this.currentBiome === 'night_rain';
    this.roadMat.envMapIntensity =
      (this.currentBiome === 'night_rain' ? 1.35 : this.currentBiome === 'snow' ? 0.9 : 0.65) *
      preset.envMapIntensityScale;

    this.applyDayNight(timeOfDay, 0, true);
  }

  private bakeEnvironmentReflections(): void {
    if (!this.preset.reflectionsEnabled) {
      this.scene.environment = null;
      return;
    }
    const nextRT = this.pmrem.fromScene(this.skyScene, 0.02);
    if (this.envRT) {
      this.envRT.dispose();
    }
    this.envRT = nextRT;
    this.scene.environment = nextRT.texture;
  }

  public setHighway(id: HighwayId, timeOfDay: TimeOfDayMode = 'Auto', skipEnvBake = false): void {
    this.currentBiome = id;
    const theme = BIOME_THEMES[id];

    this.roadMat.roughness = theme.roadRoughness;
    this.roadMat.metalness = theme.roadMetalness;
    this.roadMat.envMapIntensity =
      (id === 'night_rain' ? 1.35 : id === 'snow' ? 0.9 : 0.65) * this.preset.envMapIntensityScale;
    this.lampMat.color.copy(theme.lampEmissive);

    this.terrain.setBiome(id);
    this.landmarks.setBiome(id);

    this.urbanFootpaths.visible = id === 'city' || id === 'night_rain';
    this.delhiLawns.visible = id === 'delhi';
    this.mumbaiWaterfront.visible = id === 'mumbai';
    this.jaipurFootpaths.visible = id === 'jaipur';

    this.snowPoints.visible = this.preset.weatherEnabled && id === 'snow';
    this.rainLines.visible = this.preset.weatherEnabled && id === 'night_rain';

    const effectiveMode =
      timeOfDay === 'Auto' ? (id === 'night_rain' ? 'Night' : 'Sunset') : timeOfDay;
    this.applyDayNight(effectiveMode, 0, true);
    if (!skipEnvBake) {
      this.bakeEnvironmentReflections();
    }
  }

  private applyDayNight(mode: TimeOfDayMode, dt: number, force = false): void {
    if (this.currentBiome === 'night_rain' && mode === 'Auto') {
      this.cyclePhase = 0.85;
    } else if (mode === 'Auto') {
      this.cyclePhase = (this.cyclePhase + dt / 95) % 1;
    } else if (mode === 'Day') {
      this.cyclePhase = 0.25;
    } else if (mode === 'Sunset') {
      this.cyclePhase = 0.5;
    } else {
      this.cyclePhase = 0.82;
    }

    // Throttle light/fog/sky color recalculation slightly when running continuously (~10 Hz is silky smooth)
    this.lastDayNightTick += dt;
    if (!force && this.lastDayNightTick < 0.1) return;
    this.lastDayNightTick = 0;

    const theme = BIOME_THEMES[this.currentBiome];
    const phase = this.cyclePhase;
    const sunAngle = phase * Math.PI * 2;
    const sunHeight = Math.sin(sunAngle);
    const dayFactor = Math.min(1, Math.max(0, (sunHeight + 0.15) / 0.9));
    const sunsetFactor = Math.max(0, 1 - Math.abs(sunHeight - 0.08) * 3.2);
    const nightFactor = 1 - dayFactor;

    if (this.currentBiome === 'night_rain') {
      TMP_TOP.copy(theme.skyTop);
      TMP_MID.copy(theme.skyMid);
      TMP_HOR.copy(theme.skyHorizon);
      TMP_FOG.copy(theme.fogColor);
    } else if (this.currentBiome === 'jaipur' && (mode === 'Auto' || mode === 'Sunset' || mode === 'Day')) {
      // Golden morning light for Jaipur Pink City
      TMP_TOP.copy(theme.skyTop);
      TMP_MID.copy(theme.skyMid);
      TMP_HOR.copy(theme.skyHorizon);
      TMP_FOG.copy(theme.fogColor);
    } else if (this.currentBiome === 'mumbai' && (mode === 'Auto' || mode === 'Sunset')) {
      // Humid coastal blue evening sky for Mumbai Marine Drive
      TMP_TOP.copy(theme.skyTop);
      TMP_MID.copy(theme.skyMid);
      TMP_HOR.copy(theme.skyHorizon);
      TMP_FOG.copy(theme.fogColor);
    } else if (this.currentBiome === 'delhi' && (mode === 'Auto' || mode === 'Sunset')) {
      // Rich warm golden evening sky for Delhi / India Gate
      TMP_TOP.copy(theme.skyTop);
      TMP_MID.copy(theme.skyMid);
      TMP_HOR.copy(theme.skyHorizon);
      TMP_FOG.copy(theme.fogColor);
    } else {
      TMP_TOP.lerpColors(NIGHT_SKY_TOP, DAY_SKY_TOP, dayFactor).lerp(theme.skyTop, 0.35);
      TMP_MID.lerpColors(NIGHT_SKY_MID, DAY_SKY_MID, dayFactor).lerp(theme.skyMid, 0.35);
      TMP_HOR.lerpColors(NIGHT_SKY_HORIZON, DAY_SKY_HORIZON, dayFactor)
        .lerp(SUNSET_HORIZON, sunsetFactor * 0.72)
        .lerp(theme.skyHorizon, 0.3);
      TMP_FOG.lerpColors(NIGHT_FOG, theme.fogColor, Math.max(0.28, dayFactor));
    }

    this.skyUniforms.topColor.value.copy(TMP_TOP);
    this.skyUniforms.midColor.value.copy(TMP_MID);
    this.skyUniforms.horizonColor.value.copy(TMP_HOR);
    this.skyUniforms.nightFactor.value = this.currentBiome === 'night_rain' ? 1.0 : nightFactor;
    this.skyUniforms.cloudAmount.value = this.currentBiome === 'desert' ? 0.22 : this.currentBiome === 'snow' ? 0.68 : 0.55;

    const elev = Math.max(0.08, Math.abs(sunHeight) * 0.75);
    this.skyUniforms.sunDir.value.set(Math.cos(sunAngle) * 0.65, elev, -0.82).normalize();

    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(TMP_FOG);
      this.scene.fog.near = theme.fogNear * this.preset.fogScale;
      this.scene.fog.far = theme.fogFar * this.preset.fogScale;
    }

    this.hemiLight.color.copy(theme.hemiSky).lerp(NIGHT_SKY_MID, nightFactor * 0.5);
    this.hemiLight.groundColor.copy(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity * (0.58 + dayFactor * 0.52);

    TMP_SUN.copy(theme.sunColor).lerp(SUNSET_HORIZON, sunsetFactor * 0.45);
    this.sunLight.color.copy(TMP_SUN);
    this.sunLight.intensity = Math.max(0.65, theme.sunIntensity * (0.38 + dayFactor * 0.75));
    this.sunLight.position.y = 14 + Math.max(0, sunHeight) * 24;

    this.rimLight.color.copy(theme.rimColor);
    this.rimLight.intensity = theme.rimIntensity * (0.85 + nightFactor * 0.45);

    this.landmarks.setNightFactor(this.currentBiome === 'night_rain' ? 1 : nightFactor);
  }

  public update(deltaMeters: number, bikeX: number, dt = 0.016, timeOfDay: TimeOfDayMode = 'Auto'): void {
    const roadLen = ROAD.segmentLength + 40;
    const uvShift = deltaMeters / (roadLen / 28);
    this.roadDiffMap.offset.y += uvShift;
    this.roadNorMap.offset.y += uvShift;
    this.roadRoughMap.offset.y += uvShift;

    const cullZ = -this.preset.cullDistance;
    TMP_QUAT.identity();
    for (const track of this.tracks) {
      const { mesh, slots, loopSpan } = track;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        s.z += deltaMeters;
        if (s.z > 28) s.z -= loopSpan;
        if (s.z > cullZ && s.z < 26) {
          TMP_POS.set(s.x, s.y, s.z);
          TMP_SCALE.set(s.sx, s.sy, s.sz);
        } else {
          TMP_POS.set(0, -50, 0);
          TMP_SCALE.copy(ZERO_SCALE);
        }
        TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
        mesh.setMatrixAt(i, TMP_MAT);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    this.terrain.update(deltaMeters);
    this.landmarks.update(deltaMeters);
    this.applyDayNight(timeOfDay, dt);
    this.skyUniforms.time.value += dt;
    this.skyMesh.position.set(bikeX, 0, 0);

    // Animate & scroll Delhi Kartavya Path fountains and alternating sandstone curbs
    if (this.delhiLawns.visible) {
      const pulse = 0.92 + Math.sin(this.skyUniforms.time.value * 5.2) * 0.14;
      for (const jet of this.delhiFountainJets) {
        jet.scale.set(1, pulse, 1);
      }
      for (const fg of this.delhiFountainGroups) {
        fg.position.z += deltaMeters;
        if (fg.position.z > 28) fg.position.z -= 260;
      }
      const curbSpan = 34 * 7.2;
      TMP_QUAT.identity();
      TMP_SCALE.set(1, 1, 1);
      let slotIdx = 0;
      for (const inst of this.delhiCurbMesh) {
        for (let ci = 0; ci < 34; ci++) {
          const s = this.delhiCurbSlots[slotIdx++];
          s.z += deltaMeters;
          if (s.z > 28) s.z -= curbSpan;
          TMP_POS.set(s.x, s.y, s.z);
          TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
          inst.setMatrixAt(ci, TMP_MAT);
        }
        inst.instanceMatrix.needsUpdate = true;
      }
    }

    // Animate Arabian Sea ripples & scroll Marine Drive tetrapods + Queen's Necklace lamps
    if (this.mumbaiWaterfront.visible) {
      if (this.seaTexture) {
        this.seaTexture.offset.y += deltaMeters * 0.045;
        this.seaTexture.offset.x += dt * 0.025;
      }
      TMP_QUAT.identity();
      if (this.mumbaiTetraMesh) {
        const span = this.mumbaiTetraSlots.length * 5.6;
        for (let i = 0; i < this.mumbaiTetraSlots.length; i++) {
          const s = this.mumbaiTetraSlots[i];
          s.z += deltaMeters;
          if (s.z > 28) s.z -= span;
          TMP_POS.set(s.x, s.y, s.z);
          TMP_SCALE.set(s.sx, s.sy, s.sz);
          TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
          this.mumbaiTetraMesh.setMatrixAt(i, TMP_MAT);
        }
        this.mumbaiTetraMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.mumbaiLampPosts && this.mumbaiLampBulbs) {
        const span = this.mumbaiLampSlots.length * 12;
        for (let i = 0; i < this.mumbaiLampSlots.length; i++) {
          const s = this.mumbaiLampSlots[i];
          s.z += deltaMeters;
          if (s.z > 28) s.z -= span;
          // Subtle iconic Queen's Necklace arc sway along distance
          const curveX = s.x - Math.sin((s.z + 120) * 0.015) * 0.55;
          TMP_SCALE.set(1, 1, 1);
          TMP_POS.set(curveX, 2.3, s.z);
          TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
          this.mumbaiLampPosts.setMatrixAt(i, TMP_MAT);
          TMP_POS.set(curveX, 4.6, s.z);
          TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
          this.mumbaiLampBulbs.setMatrixAt(i, TMP_MAT);
        }
        this.mumbaiLampPosts.instanceMatrix.needsUpdate = true;
        this.mumbaiLampBulbs.instanceMatrix.needsUpdate = true;
      }
    }

    if (this.snowPoints.visible) {
      const attr = this.snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) - 3.6 * dt;
        let z = attr.getZ(i) + deltaMeters * 0.45;
        if (y < 0) y = 16;
        if (z > 12) z -= 82;
        attr.setY(i, y);
        attr.setZ(i, z);
      }
      attr.needsUpdate = true;
    }

    if (this.rainLines.visible) {
      const attr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i += 2) {
        let y = attr.getY(i) - 28 * dt;
        let z = attr.getZ(i) + deltaMeters * 0.65;
        if (y < 0) y += 16;
        if (z > 12) z -= 76;
        attr.setY(i, y);
        attr.setZ(i, z);
        attr.setY(i + 1, y - 1.35);
        attr.setZ(i + 1, z + 0.35);
      }
      attr.needsUpdate = true;
    }

    if (this.preset.shadowsEnabled) {
      this.sunLight.position.x = bikeX + 18;
      this.sunLight.target.position.set(bikeX, 0, -4);
      this.sunLight.target.updateMatrixWorld();
    }
  }
}
