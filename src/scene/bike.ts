import * as THREE from 'three';
import type { BikeSpec } from '../data/catalog';
import type { BikePhysicsState } from '../types';
import { mergeStaticMeshes } from './mergeStatic';

/**
 * Detailed, lightweight PBR superbike & rider model.
 * Uses sculpted primitives + smooth extrusions + shared materials for realistic silhouette
 * while keeping draw calls low (50-60 FPS).
 * Preserves the exact same transform & public API contract as before so controls/gameplay are unchanged.
 */
export class BikeRig {
  public readonly root = new THREE.Group();
  private readonly suspensionPivot = new THREE.Group();
  private readonly bodyTilt = new THREE.Group();
  private readonly frontFork = new THREE.Group();
  private readonly frontWheel = new THREE.Group();
  private readonly rearWheel = new THREE.Group();
  private readonly riderHip = new THREE.Group();
  private readonly riderTorso = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightKnee = new THREE.Group();
  private readonly riderHead = new THREE.Group();

  private readonly nitroFlames: THREE.Mesh[] = [];
  private readonly paintMat: THREE.MeshStandardMaterial;
  private readonly accentSuitMat: THREE.MeshStandardMaterial;
  private readonly brakeLightMat: THREE.MeshStandardMaterial;
  private readonly headlightBeam: THREE.SpotLight;
  private readonly exhaustGlowLight: THREE.PointLight;
  private readonly fairings: THREE.Object3D[] = [];
  private readonly screenMesh: THREE.Mesh;
  private readonly noseMesh: THREE.Object3D;
  private readonly tailMesh: THREE.Object3D;
  private readonly hyperWing: THREE.Group;
  private readonly sidePanniers: THREE.Group;
  private readonly bellyPan: THREE.Mesh;
  private readonly centerExhausts: THREE.Mesh[] = [];
  private readonly contactShadow: THREE.Mesh;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private realShadowsEnabled = true;

  public get shadowMesh(): THREE.Mesh {
    return this.contactShadow;
  }

  constructor() {
    this.root.add(this.suspensionPivot);
    this.suspensionPivot.add(this.bodyTilt);

    // PBR Materials
    const paintMat = new THREE.MeshStandardMaterial({
      color: 0xff2a3c,
      emissive: 0x38050a,
      emissiveIntensity: 0.25,
      metalness: 0.7,
      roughness: 0.18
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x20252f,
      metalness: 0.32,
      roughness: 0.44
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x3b4252,
      metalness: 0.85,
      roughness: 0.28
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe5ebf5,
      metalness: 0.94,
      roughness: 0.16
    });
    const goldForkMat = new THREE.MeshStandardMaterial({
      color: 0xd4a438,
      metalness: 0.9,
      roughness: 0.22
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x16191f,
      metalness: 0.04,
      roughness: 0.88
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0c1b2e,
      metalness: 0.92,
      roughness: 0.06,
      transparent: true,
      opacity: 0.8
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x0e1828,
      metalness: 0.95,
      roughness: 0.08
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x1e2636,
      metalness: 0.14,
      roughness: 0.56
    });
    const accentSuitMat = new THREE.MeshStandardMaterial({
      color: 0xffae00,
      emissive: 0x5c3200,
      emissiveIntensity: 0.24,
      metalness: 0.26,
      roughness: 0.36
    });
    const helmetMat = new THREE.MeshStandardMaterial({
      color: 0xf4f7fb,
      emissive: 0x1a202c,
      emissiveIntensity: 0.18,
      metalness: 0.58,
      roughness: 0.14
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x151821,
      metalness: 0.18,
      roughness: 0.45
    });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfffce8,
      emissive: 0xfff2c2,
      emissiveIntensity: 2.4,
      roughness: 0.08
    });
    const tftMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
    const springMat = new THREE.MeshStandardMaterial({ color: 0xff3b3b, metalness: 0.5, roughness: 0.3 });

    this.paintMat = paintMat;
    this.accentSuitMat = accentSuitMat;
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0xff2424,
      emissive: 0xff0d0d,
      emissiveIntensity: 1.4,
      roughness: 0.18
    });

    const cast = (m: THREE.Mesh) => {
      m.castShadow = true;
      return m;
    };

    // Sculpted wheel with thick sport tire, alloy 5-spoke rim, rim tape, drilled disc rotor & caliper
    const buildWheel = (radius: number, width: number, isFront: boolean) => {
      const g = new THREE.Group();
      const tireTube = width * 0.44;
      const tireGeo = new THREE.TorusGeometry(radius - tireTube, tireTube, 12, 26);
      tireGeo.rotateY(Math.PI / 2);
      g.add(cast(new THREE.Mesh(tireGeo, tireMat)));

      // Rim barrel
      const rimRadius = radius - tireTube * 1.65;
      const barrelGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.62, 18, 1, true);
      barrelGeo.rotateZ(Math.PI / 2);
      g.add(new THREE.Mesh(barrelGeo, frameMat));

      // Rim stripe rings (both sides) for sporty wheel readability when spinning
      const stripeGeo = new THREE.TorusGeometry(rimRadius + 0.006, 0.009, 6, 24);
      stripeGeo.rotateY(Math.PI / 2);
      for (const sx of [-1, 1]) {
        const ring = new THREE.Mesh(stripeGeo, accentSuitMat);
        ring.position.x = sx * width * 0.3;
        g.add(ring);
      }

      // 5 Y-spokes
      const spokeGeo = new THREE.BoxGeometry(width * 0.52, rimRadius * 1.9, 0.028);
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Mesh(spokeGeo, frameMat);
        s.rotation.x = (i * Math.PI) / 5;
        g.add(s);
      }

      // Hub
      const hubGeo = new THREE.CylinderGeometry(0.065, 0.065, width * 0.72, 12);
      hubGeo.rotateZ(Math.PI / 2);
      g.add(new THREE.Mesh(hubGeo, chromeMat));

      // Brake disc(s)
      const discSides = isFront ? [-1, 1] : [1];
      const discGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, 0.014, 22);
      discGeo.rotateZ(Math.PI / 2);
      const discInnerGeo = new THREE.CylinderGeometry(radius * 0.36, radius * 0.36, 0.02, 16);
      discInnerGeo.rotateZ(Math.PI / 2);
      for (const ds of discSides) {
        const d = new THREE.Mesh(discGeo, chromeMat);
        d.position.x = ds * (width * 0.38);
        g.add(d);
        const carrier = new THREE.Mesh(discInnerGeo, goldForkMat);
        carrier.position.x = ds * (width * 0.38);
        g.add(carrier);
      }
      return g;
    };

    // Rear wheel & sculpted twin-spar swingarm + mono-shock
    this.rearWheel.copy(buildWheel(0.34, 0.25, false));
    this.rearWheel.position.set(0, 0.34, 0.8);
    this.bodyTilt.add(this.rearWheel);

    for (const side of [-1, 1]) {
      const arm = cast(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.7), frameMat));
      arm.position.set(side * 0.16, 0.38, 0.48);
      arm.rotation.x = 0.08;
      this.bodyTilt.add(arm);

      // Rear brake/footpeg hanger
      const peg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.024, 0.03), chromeMat);
      peg.position.set(side * 0.27, 0.44, 0.34);
      this.bodyTilt.add(peg);
    }

    // Rear tire hugger fender
    const hugger = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.34), carbonMat);
    hugger.position.set(0, 0.65, 0.64);
    hugger.rotation.x = -0.58;
    this.bodyTilt.add(hugger);

    // Mono-shock spring visible under seat
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.28, 10), springMat);
    shock.position.set(0, 0.56, 0.38);
    shock.rotation.x = 0.65;
    this.bodyTilt.add(shock);

    // Engine block, cylinder head, clutch cover & radiator
    const engine = cast(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.64), frameMat));
    engine.position.set(0, 0.5, 0.06);
    this.bodyTilt.add(engine);

    const clutch = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14), goldForkMat);
    clutch.rotation.z = Math.PI / 2;
    clutch.position.set(0.21, 0.47, 0.1);
    this.bodyTilt.add(clutch);

    const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.06), carbonMat);
    radiator.position.set(0, 0.54, -0.34);
    radiator.rotation.x = 0.36;
    this.bodyTilt.add(radiator);

    // Trellis/twin-spar aluminum frame rails
    for (const side of [-1, 1]) {
      const rail = cast(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.86), chromeMat));
      rail.position.set(side * 0.19, 0.72, -0.06);
      rail.rotation.x = 0.26;
      this.bodyTilt.add(rail);
    }

    // Sculpted curved fuel tank (ExtrudeGeometry silhouette)
    const tankShape = new THREE.Shape();
    tankShape.moveTo(-0.32, 0.0);
    tankShape.quadraticCurveTo(-0.24, 0.27, 0.02, 0.29);
    tankShape.quadraticCurveTo(0.26, 0.28, 0.34, 0.06);
    tankShape.lineTo(0.3, -0.02);
    tankShape.lineTo(-0.3, -0.02);
    const tankGeo = new THREE.ExtrudeGeometry(tankShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 3
    });
    tankGeo.center();
    tankGeo.rotateY(Math.PI / 2);
    const tank = cast(new THREE.Mesh(tankGeo, paintMat));
    tank.position.set(0, 0.87, -0.08);
    this.bodyTilt.add(tank);

    // Center tank stripe & metallic fuel cap
    const tankStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.54), accentSuitMat);
    tankStripe.position.set(0, 1.03, -0.08);
    tankStripe.rotation.x = 0.12;
    this.bodyTilt.add(tankStripe);

    const tankCap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 12), chromeMat);
    tankCap.position.set(0, 1.045, -0.1);
    this.bodyTilt.add(tankCap);

    // Layered aerodynamic side fairings + MotoGP-style side winglets
    for (const side of [-1, 1]) {
      const fGroup = new THREE.Group();
      const mainFairing = cast(new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.38, 0.72), paintMat));
      mainFairing.position.set(side * 0.24, 0.65, -0.28);
      mainFairing.rotation.y = side * -0.1;
      mainFairing.rotation.x = 0.14;
      fGroup.add(mainFairing);

      const accentSlash = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.09, 0.58), accentSuitMat);
      accentSlash.position.set(side * 0.245, 0.62, -0.24);
      accentSlash.rotation.x = -0.32;
      fGroup.add(accentSlash);

      // Vent cutout look
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.12, 0.22), carbonMat);
      vent.position.set(side * 0.242, 0.56, -0.22);
      vent.rotation.x = -0.24;
      fGroup.add(vent);

      // Aero side winglet
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 0.18), carbonMat);
      winglet.position.set(side * 0.3, 0.78, -0.58);
      winglet.rotation.z = side * -0.22;
      fGroup.add(winglet);

      this.bodyTilt.add(fGroup);
      this.fairings.push(fGroup);
    }

    // Belly pan
    this.bellyPan = cast(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.68), carbonMat));
    this.bellyPan.position.set(0, 0.32, -0.14);
    this.bodyTilt.add(this.bellyPan);

    // Sculpted nose cowl + twin aggressive LED headlights + double-bubble screen + mirrors
    const noseGroup = new THREE.Group();
    const noseCowl = cast(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.44), paintMat));
    noseCowl.position.set(0, 0.87, -0.62);
    noseCowl.rotation.x = -0.34;
    noseGroup.add(noseCowl);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.06, 0.05), headlightMat);
      eye.position.set(side * 0.11, 0.85, -0.82);
      eye.rotation.z = side * 0.18;
      noseGroup.add(eye);

      // Rear-view mirrors on stalks
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.12, 0.022), carbonMat);
      stalk.position.set(side * 0.24, 1.07, -0.6);
      stalk.rotation.z = side * -0.45;
      noseGroup.add(stalk);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.065, 0.04), carbonMat);
      mirror.position.set(side * 0.31, 1.13, -0.58);
      noseGroup.add(mirror);
    }
    this.bodyTilt.add(noseGroup);
    this.noseMesh = noseGroup;

    // Tinted racing windscreen
    this.screenMesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.04), glassMat);
    this.screenMesh.position.set(0, 1.07, -0.66);
    this.screenMesh.rotation.x = -0.82;
    this.bodyTilt.add(this.screenMesh);

    // Digital TFT gauge cluster visible in Helmet cam
    const dashHousing = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.04), carbonMat);
    dashHousing.position.set(0, 0.99, -0.55);
    dashHousing.rotation.x = -0.42;
    this.bodyTilt.add(dashHousing);
    const tftScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.08), tftMat);
    tftScreen.position.set(0, 0.992, -0.525);
    tftScreen.rotation.x = -0.42;
    this.bodyTilt.add(tftScreen);

    this.headlightBeam = new THREE.SpotLight(0xfff4d6, 1.6, 26, Math.PI / 6, 0.5, 1.5);
    this.headlightBeam.position.set(0, 0.86, -0.85);
    this.headlightBeam.target.position.set(0, 0.2, -14);
    this.bodyTilt.add(this.headlightBeam);
    this.bodyTilt.add(this.headlightBeam.target);

    // Sculpted seat & tapered superbike tail + glowing LED tail/brake bar + fender/license plate
    const seat = cast(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.52), leatherMat));
    seat.position.set(0, 0.8, 0.39);
    this.bodyTilt.add(seat);

    const tailGroup = new THREE.Group();
    const tailCowl = cast(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.54), paintMat));
    tailCowl.position.set(0, 0.89, 0.72);
    tailCowl.rotation.x = -0.26;
    tailGroup.add(tailCowl);

    // Split LED brake light bar (looks super crisp from chase cam!)
    for (const side of [-1, 1]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.042, 0.04), this.brakeLightMat);
      led.position.set(side * 0.085, 0.935, 0.99);
      led.rotation.z = side * 0.2;
      tailGroup.add(led);
    }
    const centerStop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.04), this.brakeLightMat);
    centerStop.position.set(0, 0.95, 0.99);
    tailGroup.add(centerStop);

    // Rear license plate holder
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.03), carbonMat);
    bracket.position.set(0, 0.8, 1.0);
    bracket.rotation.x = 0.5;
    tailGroup.add(bracket);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.015), plateMat);
    plate.position.set(0, 0.73, 1.06);
    plate.rotation.x = 0.45;
    tailGroup.add(plate);
    this.bodyTilt.add(tailGroup);
    this.tailMesh = tailGroup;

    // Aero rear winglet assembly for Super / Hyper bikes
    this.hyperWing = new THREE.Group();
    const wingBlade = cast(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.036, 0.18), carbonMat));
    wingBlade.position.set(0, 1.11, 0.93);
    wingBlade.rotation.x = 0.18;
    this.hyperWing.add(wingBlade);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.12), accentSuitMat);
      strut.position.set(side * 0.2, 1.0, 0.91);
      this.hyperWing.add(strut);
      const wingEnd = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.12, 0.22), accentSuitMat);
      wingEnd.position.set(side * 0.34, 1.11, 0.93);
      this.hyperWing.add(wingEnd);
    }
    this.bodyTilt.add(this.hyperWing);

    // Touring aero side cases
    this.sidePanniers = new THREE.Group();
    for (const side of [-1, 1]) {
      const caseMesh = cast(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.5), paintMat));
      caseMesh.position.set(side * 0.31, 0.74, 0.62);
      this.sidePanniers.add(caseMesh);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.05, 0.44), carbonMat);
      trim.position.set(side * 0.31, 0.76, 0.62);
      this.sidePanniers.add(trim);
    }
    this.bodyTilt.add(this.sidePanniers);

    // Center under-tail exhaust pipes (Super/Hyper)
    for (const side of [-1, 1]) {
      const cPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.42, 10), chromeMat);
      cPipe.rotation.x = Math.PI / 2 - 0.1;
      cPipe.position.set(side * 0.08, 0.8, 0.86);
      this.bodyTilt.add(cPipe);
      this.centerExhausts.push(cPipe);
    }

    // Twin titanium side exhausts + nitro flames
    const flameGeo = new THREE.ConeGeometry(0.082, 0.78, 10);
    flameGeo.rotateX(Math.PI / 2);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38d9ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    for (const side of [-1, 1]) {
      const canister = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.046, 0.54, 12), chromeMat));
      canister.rotation.x = Math.PI / 2 - 0.22;
      canister.position.set(side * 0.23, 0.52, 0.7);
      this.bodyTilt.add(canister);

      const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.08, 12), carbonMat);
      endCap.rotation.x = Math.PI / 2 - 0.22;
      endCap.position.set(side * 0.23, 0.58, 0.96);
      this.bodyTilt.add(endCap);

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(side * 0.23, 0.62, 1.38);
      flame.visible = false;
      this.bodyTilt.add(flame);
      this.nitroFlames.push(flame);
    }

    this.exhaustGlowLight = new THREE.PointLight(0x38d9ff, 0, 6);
    this.exhaustGlowLight.position.set(0, 0.6, 1.35);
    this.bodyTilt.add(this.exhaustGlowLight);

    // Steering front fork pivot with inverted gold USD forks & front fender
    this.frontFork.position.set(0, 0.88, -0.5);
    this.bodyTilt.add(this.frontFork);

    for (const side of [-1, 1]) {
      // Gold upper outer tube
      const upperLeg = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.032, 0.36, 10), goldForkMat));
      upperLeg.position.set(side * 0.135, -0.14, -0.09);
      upperLeg.rotation.x = 0.42;
      this.frontFork.add(upperLeg);
      // Chrome lower stanchion
      const lowerLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.024, 0.36, 10), chromeMat);
      lowerLeg.position.set(side * 0.135, -0.4, -0.2);
      lowerLeg.rotation.x = 0.42;
      this.frontFork.add(lowerLeg);
    }

    // Triple clamp
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.1), carbonMat);
    clamp.position.set(0, 0.02, -0.02);
    this.frontFork.add(clamp);

    // Clip-on handlebars, grips & brake levers
    for (const side of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8), carbonMat);
      bar.rotation.z = Math.PI / 2;
      bar.rotation.y = side * -0.22;
      bar.position.set(side * 0.24, 0.05, 0.0);
      this.frontFork.add(bar);

      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.014, 0.018), chromeMat);
      lever.position.set(side * 0.28, 0.05, -0.06);
      this.frontFork.add(lever);
    }

    // Front wheel + front mudguard
    this.frontWheel.copy(buildWheel(0.32, 0.18, true));
    this.frontWheel.position.set(0, -0.56, -0.29);
    this.frontFork.add(this.frontWheel);

    const frontFender = cast(new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.05, 0.36), paintMat));
    frontFender.position.set(0, -0.24, -0.31);
    frontFender.rotation.x = 0.3;
    this.frontFork.add(frontFender);

    // Helper that connects any limb cylinder EXACTLY between joint A and joint B (zero gaps or floating parts!)
    const addConnectedLimb = (
      parent: THREE.Object3D,
      a: THREE.Vector3,
      b: THREE.Vector3,
      rTop: number,
      rBot: number,
      mat: THREE.Material,
      segs = 10
    ) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const mesh = cast(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, segs), mat));
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      parent.add(mesh);
      return mesh;
    };

    // Articulated Racing Rider (shifts weight & knee out in turns — all joints solidly connected!)
    this.riderHip.position.set(0, 0.86, 0.32);
    this.bodyTilt.add(this.riderHip);

    // Pelvis seated cleanly on the saddle
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.28), leatherMat);
    pelvis.position.set(0, 0.02, 0.02);
    this.riderHip.add(pelvis);

    // Connected legs: hip -> knee -> ankle/boot on the exact footpeg coordinates!
    // Footpeg world in bodyTilt is (±0.27, 0.44, 0.34) => in hipPivot local (±0.11, -0.44, 0.04)
    const buildLeg = (side: -1 | 1, kneeGroup: THREE.Group) => {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(side * 0.14, 0.02, -0.02);
      hipPivot.add(kneeGroup);

      const hipPt = new THREE.Vector3(0, 0.0, 0.0);
      const kneePt = new THREE.Vector3(side * 0.09, -0.09, -0.31);
      const anklePt = new THREE.Vector3(side * 0.12, -0.38, 0.03);

      // Thigh solidly from hip to knee
      addConnectedLimb(kneeGroup, hipPt, kneePt, 0.068, 0.082, leatherMat, 10);

      // Integrated dark knee joint cap + subtle flush knee puck slider
      const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.066, 10, 8), leatherMat);
      kneeJoint.position.copy(kneePt);
      kneeGroup.add(kneeJoint);
      const kneeSlider = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.072, 0.085), accentSuitMat);
      kneeSlider.position.set(kneePt.x + side * 0.056, kneePt.y, kneePt.z);
      kneeGroup.add(kneeSlider);

      // Shin solidly from knee down to ankle
      addConnectedLimb(kneeGroup, kneePt, anklePt, 0.05, 0.062, leatherMat, 10);

      // Racing boot planted directly on the footpeg
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.09, 0.22), bootMat);
      boot.position.set(anklePt.x, anklePt.y - 0.035, anklePt.z - 0.045);
      kneeGroup.add(boot);

      this.riderHip.add(hipPivot);
    };
    buildLeg(-1, this.leftKnee);
    buildLeg(1, this.rightKnee);

    // Rider upper torso (origin at hip + (0, 0.10, 0) => (0, 0.96, 0.32) in bodyTilt)
    this.riderTorso.position.set(0, 0.08, 0.0);
    this.riderHip.add(this.riderTorso);

    // Exact spine start (pelvis) & end (shoulders/neck base)
    const waistPt = new THREE.Vector3(0, 0.0, 0.0);
    const chestTopPt = new THREE.Vector3(0, 0.34, -0.26);
    const headCenterPt = new THREE.Vector3(0, 0.48, -0.35);

    // Sculpted back & chest jacket connected directly from waist to shoulders
    const torso = addConnectedLimb(this.riderTorso, waistPt, chestTopPt, 0.175, 0.145, leatherMat, 12);
    torso.scale.set(1.12, 1.0, 0.72);

    // Flush leather racing suit back/spine stripe aligned EXACTLY along the torso slope (waist -> chestTop)
    const torsoDir = new THREE.Vector3().subVectors(chestTopPt, waistPt).normalize();
    const torsoQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), torsoDir);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.34, 0.03), accentSuitMat);
    spine.position.set(0, 0.19, -0.055);
    spine.quaternion.copy(torsoQuat);
    this.riderTorso.add(spine);

    // Flush integrated dark MotoGP aero speed hump seated directly on upper back
    const hump = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.085, 0.2, 10), leatherMat));
    hump.scale.set(0.95, 1, 0.5);
    hump.position.set(0, 0.25, -0.095);
    hump.quaternion.copy(torsoQuat);
    this.riderTorso.add(hump);

    // Connected neck joining torso cleanly into the helmet base (no floating head!)
    addConnectedLimb(
      this.riderTorso,
      new THREE.Vector3(0, 0.31, -0.24),
      headCenterPt,
      0.068,
      0.075,
      leatherMat,
      10
    );

    // Connected arms: shoulder -> elbow -> handlebar grip
    // Actual handlebar grips in bodyTilt: (±0.24, 0.93, -0.50) => in riderTorso local: (±0.24, -0.01, -0.82)
    for (const side of [-1, 1]) {
      const shoulderPt = new THREE.Vector3(side * 0.175, 0.30, -0.23);
      const elbowPt = new THREE.Vector3(side * 0.26, 0.13, -0.49);
      const gripPt = new THREE.Vector3(side * 0.24, -0.01, -0.80);

      // Flush dark leather shoulder cap blended directly into torso & upper arm
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.074, 10, 8), leatherMat);
      shoulder.position.copy(shoulderPt);
      this.riderTorso.add(shoulder);

      // Upper arm cleanly from shoulder to elbow
      addConnectedLimb(this.riderTorso, shoulderPt, elbowPt, 0.05, 0.062, leatherMat, 8);

      // Integrated leather elbow joint cap (replaces floating yellow sphere!)
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), leatherMat);
      elbow.position.copy(elbowPt);
      this.riderTorso.add(elbow);

      // Forearm cleanly from elbow to grip
      addConnectedLimb(this.riderTorso, elbowPt, gripPt, 0.04, 0.05, leatherMat, 8);

      // Gloved hand gripping the exact handlebar bar
      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.065, 0.095), accentSuitMat);
      glove.position.copy(gripPt);
      this.riderTorso.add(glove);
    }

    // Articulated aerodynamic racing helmet mounted directly on the connected neck
    this.riderHead.position.copy(headCenterPt);
    this.riderTorso.add(this.riderHead);

    const shell = cast(new THREE.Mesh(new THREE.SphereGeometry(0.155, 18, 14), helmetMat));
    shell.scale.set(0.92, 0.94, 1.14);
    this.riderHead.add(shell);

    // Flush helmet racing stripe & rear spoiler seated solidly on shell
    const hStripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.26), paintMat);
    hStripe.position.set(0, 0.132, 0.0);
    this.riderHead.add(hStripe);

    const hSpoiler = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.075), accentSuitMat);
    hSpoiler.position.set(0, 0.055, 0.145);
    hSpoiler.rotation.x = -0.22;
    this.riderHead.add(hSpoiler);

    // Dark curved visor
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.136, 14, 10, -Math.PI * 0.35, Math.PI * 0.7, Math.PI * 0.34, Math.PI * 0.24), visorMat);
    visor.scale.set(0.96, 1.0, 1.14);
    visor.rotation.y = Math.PI;
    visor.position.set(0, 0.0, -0.022);
    this.riderHead.add(visor);

    // Chin bar accent vent
    const chinVent = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.028, 0.036), carbonMat);
    chinVent.position.set(0, -0.072, -0.16);
    this.riderHead.add(chinVent);

    // Soft radial oval road shadow (mounted directly on scene so bike tumble NEVER tilts it!)
    // Hidden automatically when real directional shadows are enabled so no duplicate shadow appears.
    const shCanvas = document.createElement('canvas');
    shCanvas.width = 128;
    shCanvas.height = 256;
    const sctx = shCanvas.getContext('2d')!;
    const sgrad = sctx.createRadialGradient(64, 128, 12, 64, 128, 118);
    sgrad.addColorStop(0, 'rgba(0,0,0,0.85)');
    sgrad.addColorStop(0.45, 'rgba(0,0,0,0.52)');
    sgrad.addColorStop(0.8, 'rgba(0,0,0,0.14)');
    sgrad.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.save();
    sctx.translate(64, 128);
    sctx.scale(0.55, 1.0);
    sctx.translate(-64, -128);
    sctx.fillStyle = sgrad;
    sctx.fillRect(-64, 0, 256, 256);
    sctx.restore();
    const shadowTex = new THREE.CanvasTexture(shCanvas);

    const contactGeo = new THREE.PlaneGeometry(1.35, 2.75);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });
    this.contactShadow = new THREE.Mesh(contactGeo, this.contactShadowMat);
    this.contactShadow.rotation.set(-Math.PI / 2, 0, 0);
    this.contactShadow.position.set(1.55, 0.025, 0);
    this.contactShadow.visible = false;

    this.hyperWing.visible = false;
    this.sidePanniers.visible = false;
    this.bellyPan.visible = false;
    for (const ce of this.centerExhausts) ce.visible = false;

    // Merge static sub-meshes inside BikeRig by material (cuts ~60-80 draw calls per frame incl. shadow pass!)
    mergeStaticMeshes(this.rearWheel);
    mergeStaticMeshes(this.frontWheel);
    mergeStaticMeshes(this.frontFork, new Set<THREE.Object3D>([this.frontWheel]));
    for (const f of this.fairings) mergeStaticMeshes(f);
    mergeStaticMeshes(this.noseMesh);
    mergeStaticMeshes(this.tailMesh);
    mergeStaticMeshes(this.hyperWing);
    mergeStaticMeshes(this.sidePanniers);
    mergeStaticMeshes(
      this.bodyTilt,
      new Set<THREE.Object3D>([
        this.rearWheel,
        this.frontFork,
        this.riderHip,
        this.screenMesh,
        this.noseMesh,
        this.tailMesh,
        this.hyperWing,
        this.sidePanniers,
        this.bellyPan,
        this.headlightBeam,
        this.headlightBeam.target,
        this.exhaustGlowLight,
        ...this.fairings,
        ...this.centerExhausts,
        ...this.nitroFlames
      ])
    );
  }

  public applyBikeSpec(spec: BikeSpec, paintHex?: string): void {
    const chosenHex = paintHex ?? spec.defaultColor;
    const matchColor = spec.colors.find((c) => c.hex.toLowerCase() === chosenHex.toLowerCase());
    const accentHex = matchColor?.accent ?? spec.defaultAccent;

    const baseColor = new THREE.Color(chosenHex);
    this.paintMat.color.copy(baseColor);
    this.paintMat.emissive.copy(baseColor).multiplyScalar(0.16);

    const accentColor = new THREE.Color(accentHex);
    this.accentSuitMat.color.copy(accentColor);
    this.accentSuitMat.emissive.copy(accentColor).multiplyScalar(0.22);

    const isNaked = spec.style === 'naked';
    const isTouring = spec.style === 'touring';
    const isSuper = spec.style === 'super';
    const isHyper = spec.style === 'hyper';
    const isSport = spec.style === 'sport';

    for (const f of this.fairings) {
      f.visible = !isNaked;
      f.scale.set(isHyper ? 1.15 : 1, isSport || isSuper || isHyper ? 1.08 : 0.94, isTouring ? 1.08 : 1);
    }
    this.bellyPan.visible = isSport || isSuper || isHyper;
    this.noseMesh.scale.set(isNaked ? 0.78 : isTouring ? 1.14 : 1.0, isNaked ? 0.8 : 1.0, isHyper ? 1.12 : 1.0);
    this.screenMesh.scale.set(isTouring ? 1.2 : 1.0, isTouring ? 1.5 : isNaked ? 0.55 : 1.0, 1.0);
    this.tailMesh.scale.set(isHyper ? 1.14 : 1.0, 1.0, isSuper || isHyper ? 1.08 : 1.0);
    this.hyperWing.visible = isSuper || isHyper;
    this.hyperWing.scale.setScalar(isHyper ? 1.1 : 0.84);
    this.sidePanniers.visible = isTouring;
    for (const ce of this.centerExhausts) ce.visible = isHyper || isSuper;
  }

  public setShowcasePose(x: number, yawAngle: number): void {
    this.root.position.set(x, 0, 0);
    this.root.rotation.set(0, yawAngle, 0);
    this.suspensionPivot.position.set(0, 0, 0);
    this.bodyTilt.rotation.set(0, 0, 0);
    this.frontFork.rotation.set(0, 0.08, 0);
    this.riderHip.position.x = 0;
    this.riderTorso.rotation.set(0, 0, 0);
    this.riderHead.rotation.set(0, 0, 0);
    this.leftKnee.rotation.y = 0;
    this.rightKnee.rotation.y = 0;
    this.contactShadow.position.set(x, 0.025, 0);
    this.contactShadow.rotation.set(-Math.PI / 2, 0, yawAngle);
    this.contactShadow.scale.set(1, 1, 1);
    this.contactShadowMat.opacity = 0.65;
    this.contactShadow.visible = !this.realShadowsEnabled;
    for (const flame of this.nitroFlames) flame.visible = false;
    this.exhaustGlowLight.intensity = 0;
  }

  public setDynamicLightsEnabled(enabled: boolean): void {
    this.headlightBeam.visible = enabled;
    this.exhaustGlowLight.visible = enabled;
  }

  public setRealShadowsEnabled(enabled: boolean): void {
    this.realShadowsEnabled = enabled;
    this.contactShadow.visible = !enabled;
  }

  public resetPose(): void {
    this.root.rotation.set(0, 0, 0);
    this.root.position.set(1.55, 0, 0);
    this.suspensionPivot.position.set(0, 0, 0);
    this.bodyTilt.rotation.set(0, 0, 0);
    this.frontFork.rotation.set(0, 0, 0);
    this.riderHip.position.x = 0;
    this.riderTorso.rotation.set(0, 0, 0);
    this.riderHead.rotation.set(0, 0, 0);
    this.leftKnee.rotation.y = 0;
    this.rightKnee.rotation.y = 0;
    this.brakeLightMat.emissiveIntensity = 1.3;
    this.contactShadow.position.set(1.55, 0.025, 0);
    this.contactShadow.rotation.set(-Math.PI / 2, 0, 0);
    this.contactShadow.scale.set(1, 1, 1);
    this.contactShadowMat.opacity = 0.68;
    this.contactShadow.visible = !this.realShadowsEnabled;
  }

  public setCrashPose(elapsed: number, tumbleDir: number, baseX: number): void {
    const t = Math.min(1, elapsed * 1.45);
    const eased = 1 - Math.pow(1 - t, 3);
    const cx = baseX + tumbleDir * eased * 0.75;
    const cy = Math.max(0.24, Math.sin(t * Math.PI) * 1.15);
    const cz = -eased * 0.6;
    const yaw = tumbleDir * eased * 1.15;

    this.root.position.set(cx, cy, cz);
    this.root.rotation.z = tumbleDir * eased * 1.38;
    this.root.rotation.y = yaw;
    this.root.rotation.x = eased * 0.28;

    // Keep fallback contact shadow strictly flat on road following fallen bike + rider (never tilts/floats!)
    this.contactShadow.visible = !this.realShadowsEnabled;
    if (!this.realShadowsEnabled) {
      const airFade = Math.max(0.45, 1 - cy * 0.28);
      this.contactShadow.position.set(cx + tumbleDir * eased * 0.12, 0.025, cz);
      this.contactShadow.rotation.set(-Math.PI / 2, 0, yaw);
      this.contactShadow.scale.set(1.0 + eased * 0.65, 1.0 + eased * 0.12, 1);
      this.contactShadowMat.opacity = 0.68 * airFade;
    }

    this.brakeLightMat.emissiveIntensity = Math.sin(elapsed * 26) > 0 ? 3.5 : 0.4;
    for (const flame of this.nitroFlames) flame.visible = false;
    this.exhaustGlowLight.intensity = 0;
  }

  public update(state: BikePhysicsState, timeSec: number): void {
    this.root.rotation.set(0, 0, 0);
    this.root.position.set(state.x, state.y, 0);

    // Keep flat road shadow anchored directly beneath bike even during jumps
    this.contactShadow.visible = !this.realShadowsEnabled;
    if (!this.realShadowsEnabled) {
      const airScale = Math.max(0.45, 1 - state.y * 0.12);
      this.contactShadow.position.set(state.x, 0.025, 0);
      this.contactShadow.rotation.set(-Math.PI / 2, 0, 0);
      this.contactShadow.scale.set(airScale, airScale, 1);
      this.contactShadowMat.opacity = 0.68 * Math.max(0.4, 1 - state.y * 0.18);
    }

    // Suspension squat on landing / acceleration
    this.suspensionPivot.position.y = -state.suspensionCompress * 0.14;

    // Bike lean + pitch
    this.bodyTilt.rotation.z = state.leanAngle;
    this.bodyTilt.rotation.x = state.pitchAngle;

    // Steering fork
    this.frontFork.rotation.y = state.steerAngle;

    // Wheel spin
    this.frontWheel.rotation.x = -state.wheelRotation;
    this.rearWheel.rotation.x = -state.wheelRotation * 0.94;

    // Realistic rider hang-off & tuck during turns and high speed
    const leanNorm = state.leanAngle / 0.52; // -1 (right lean) .. +1 (left lean)
    const speedTuck = Math.min(1, Math.max(0, (state.speedKmh - 75) / 165));

    // Shift rider hips slightly toward the inside of the corner
    this.riderHip.position.x = -leanNorm * 0.1;
    // Torso tucks into tank at speed and leans even deeper into the turn
    this.riderTorso.rotation.x = speedTuck * 0.28 + (state.isBoosting ? 0.1 : 0);
    this.riderTorso.rotation.z = state.leanAngle * 0.46;
    // Head stays level looking down the road ahead
    this.riderHead.rotation.z = -state.leanAngle * 0.52;
    this.riderHead.rotation.x = -speedTuck * 0.14;
    // Inside knee swings out toward the apex
    this.leftKnee.rotation.y = leanNorm > 0 ? leanNorm * 0.45 : 0;
    this.rightKnee.rotation.y = leanNorm < 0 ? leanNorm * 0.45 : 0;

    // Bright LED brake light response
    this.brakeLightMat.emissiveIntensity = state.isBraking ? 4.8 : 1.3;

    // Nitro exhaust flames with flicker
    const flicker = 0.85 + Math.sin(timeSec * 55) * 0.22;
    for (const flame of this.nitroFlames) {
      flame.visible = state.isBoosting;
      if (state.isBoosting) {
        flame.scale.set(0.95 + (flicker - 0.85) * 0.5, 0.95, flicker * 1.25);
      }
    }
    this.exhaustGlowLight.intensity = state.isBoosting ? 2.6 * flicker : 0;
  }

  public getHelmetWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    target.set(0, 0.04, -0.1);
    return this.riderHead.localToWorld(target);
  }
}
