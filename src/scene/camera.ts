import * as THREE from 'three';
import type { BikeRig } from './bike';
import type { BikePhysicsState, CameraMode, CameraShakeMode, GameState } from '../types';

/**
 * Dynamic camera rig supporting:
 * - Menu hero orbit showcase
 * - Chase (balanced arcade-realistic spring follow)
 * - Low (dramatic low-slung speed sensation)
 * - Helmet (first-person rider viewpoint)
 * - Wide (high tactical view across all 4 lanes)
 */
export class CameraRig {
  private readonly camPos = new THREE.Vector3(1.55, 3.2, 5.5);
  private readonly lookTarget = new THREE.Vector3(1.55, 1.1, -12);
  private readonly helmetVec = new THREE.Vector3();
  private currentFov = 58;
  private currentRoll = 0;

  /**
   * Adapts vertical FOV by viewport aspect ratio:
   * - 4:3 tablets (e.g. 1024x768) widen vFOV gently so all 4 lanes stay clearly visible
   * - Ultra-wide phones (e.g. 844x390) slightly trim vFOV to avoid extreme side stretch
   */
  private adaptFovForAspect(baseFov: number, aspect: number): number {
    const safeAspect = Math.max(0.8, aspect || 1.778);
    if (safeAspect >= 1.65) {
      const wideTrim = Math.min(5, Math.max(0, (safeAspect - 1.78) * 9));
      return Math.max(40, baseFov - wideTrim);
    }
    const refHalfTan = Math.tan(THREE.MathUtils.degToRad(baseFov * 0.5)) * 1.65;
    const adaptedDeg = THREE.MathUtils.radToDeg(2 * Math.atan(refHalfTan / safeAspect));
    return Math.min(baseFov + 14, adaptedDeg);
  }

  public update(
    camera: THREE.PerspectiveCamera,
    bike: BikePhysicsState,
    bikeRig: BikeRig,
    mode: CameraMode,
    gameState: GameState,
    timeSec: number,
    dt: number,
    cameraShake: CameraShakeMode = 'Off',
    crashTimer = 0
  ): void {
    const smooth = (rate: number) => Math.min(1, rate * dt);

    if (gameState === 'menu') {
      const orbitAngle = timeSec * 0.36;
      const targetPosX = bike.x + Math.sin(orbitAngle) * 4.5;
      const targetPosY = 2.05 + Math.sin(timeSec * 0.7) * 0.1;
      const targetPosZ = Math.cos(orbitAngle) * 4.5;

      this.camPos.x += (targetPosX - this.camPos.x) * smooth(4.5);
      this.camPos.y += (targetPosY - this.camPos.y) * smooth(4.5);
      this.camPos.z += (targetPosZ - this.camPos.z) * smooth(4.5);

      // Frame bike cleanly above the lower main menu card
      this.lookTarget.x += (bike.x - this.lookTarget.x) * smooth(6);
      this.lookTarget.y += (0.28 - this.lookTarget.y) * smooth(6);
      this.lookTarget.z += (0 - this.lookTarget.z) * smooth(6);

      this.currentFov += (this.adaptFovForAspect(50, camera.aspect) - this.currentFov) * smooth(4);
      this.currentRoll += (0 - this.currentRoll) * smooth(6);

      camera.position.copy(this.camPos);
      camera.lookAt(this.lookTarget);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      return;
    }

    if (gameState === 'garage') {
      // Frame the ENTIRE bike + wheels + rider cleanly in the open area ABOVE the garage drawer
      const isCompactH = typeof window !== 'undefined' && window.innerHeight <= 460;
      const targetPosX = bike.x + 0.0;
      const targetPosY = isCompactH ? 1.52 : 1.72;
      const targetPosZ = isCompactH ? 6.2 : 5.35;

      this.camPos.x += (targetPosX - this.camPos.x) * smooth(6);
      this.camPos.y += (targetPosY - this.camPos.y) * smooth(6);
      this.camPos.z += (targetPosZ - this.camPos.z) * smooth(6);

      // Lower look target shifts bike vertically upward so wheels clear the drawer cleanly
      this.lookTarget.x += (bike.x - this.lookTarget.x) * smooth(8);
      this.lookTarget.y += ((isCompactH ? -0.62 : -0.18) - this.lookTarget.y) * smooth(8);
      this.lookTarget.z += (0 - this.lookTarget.z) * smooth(8);

      this.currentFov += (this.adaptFovForAspect(44, camera.aspect) - this.currentFov) * smooth(5);
      this.currentRoll += (0 - this.currentRoll) * smooth(8);

      camera.position.copy(this.camPos);
      camera.lookAt(this.lookTarget);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      return;
    }

    if (gameState === 'highways') {
      // Panoramic road vista so every highway biome is showcased clearly
      const sway = Math.sin(timeSec * 0.45) * 1.4;
      this.camPos.x += (bike.x * 0.3 + sway - this.camPos.x) * smooth(4.5);
      this.camPos.y += (4.8 - this.camPos.y) * smooth(4.5);
      this.camPos.z += (7.6 - this.camPos.z) * smooth(4.5);

      this.lookTarget.x += (0 - this.lookTarget.x) * smooth(5);
      this.lookTarget.y += (1.8 - this.lookTarget.y) * smooth(5);
      this.lookTarget.z += (-34 - this.lookTarget.z) * smooth(5);

      this.currentFov += (this.adaptFovForAspect(60, camera.aspect) - this.currentFov) * smooth(4.5);
      this.currentRoll += (0 - this.currentRoll) * smooth(6);

      camera.position.copy(this.camPos);
      camera.lookAt(this.lookTarget);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      return;
    }

    if (gameState === 'crashing' || gameState === 'gameover') {
      // Very light decaying shake for only 0.3s when Camera shake is set to Low; zero otherwise
      let sX = 0;
      let sY = 0;
      if (gameState === 'crashing' && cameraShake === 'Low' && crashTimer < 0.3) {
        const amp = 0.055 * (1 - crashTimer / 0.3);
        sX = Math.sin(timeSec * 58) * amp;
        sY = Math.cos(timeSec * 49) * amp;
      }
      const targetPosX = bike.x + 2.8;
      const targetPosY = 3.2;
      const targetPosZ = 6.2;

      this.camPos.x += (targetPosX - this.camPos.x) * smooth(3.6);
      this.camPos.y += (targetPosY - this.camPos.y) * smooth(3.6);
      this.camPos.z += (targetPosZ - this.camPos.z) * smooth(3.6);

      this.lookTarget.x += (bike.x - this.lookTarget.x) * smooth(5);
      this.lookTarget.y += (0.8 - this.lookTarget.y) * smooth(5);
      this.lookTarget.z += (-0.5 - this.lookTarget.z) * smooth(5);

      this.currentFov += (this.adaptFovForAspect(56, camera.aspect) - this.currentFov) * smooth(4);
      this.currentRoll += (0 - this.currentRoll) * smooth(6);

      camera.position.set(this.camPos.x + sX, this.camPos.y + sY, this.camPos.z);
      camera.lookAt(this.lookTarget);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      return;
    }

    const speedNorm = Math.min(1, Math.max(0, (bike.speedKmh - 40) / 245));
    const nitroExtra = bike.isBoosting ? 1 : 0;

    // Smooth camera while starting and riding — zero vibration!
    const landingDip = -bike.lastLandingStrength * 0.14;

    if (mode === 'Helmet') {
      bikeRig.getHelmetWorldPosition(this.helmetVec);
      const targetFov = this.adaptFovForAspect(68 + speedNorm * 20 + nitroExtra * 8, camera.aspect);
      this.currentFov += (targetFov - this.currentFov) * smooth(6);
      this.currentRoll += (bike.leanAngle * 0.42 - this.currentRoll) * smooth(9);

      camera.position.set(this.helmetVec.x, this.helmetVec.y + landingDip * 0.5, this.helmetVec.z - 0.12);
      const lookX = bike.x + bike.vx * 0.22;
      const lookY = Math.max(0.7, this.helmetVec.y - 0.18 + bike.pitchAngle * 6);
      camera.lookAt(lookX, lookY, -28);
      camera.rotateZ(this.currentRoll);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      return;
    }

    // Exterior chase profiles
    let offsetY = 2.65;
    let offsetZ = 5.4;
    let lookAheadZ = -18;
    let lookY = 1.05;
    let baseFov = 58;
    let fovRange = 22;
    let xFollow = 0.86;
    let rollFollow = 0.12;

    if (mode === 'Low') {
      offsetY = 1.55;
      offsetZ = 4.0;
      lookAheadZ = -22;
      lookY = 0.92;
      baseFov = 62;
      fovRange = 26;
      xFollow = 0.92;
      rollFollow = 0.2;
    } else if (mode === 'Wide') {
      offsetY = 4.25;
      offsetZ = 7.4;
      lookAheadZ = -16;
      lookY = 0.85;
      baseFov = 56;
      fovRange = 16;
      xFollow = 0.72;
      rollFollow = 0.05;
    }

    const desiredX = bike.x * xFollow;
    const desiredY = offsetY + bike.y * 0.5 + (bike.isBoosting ? -0.14 : 0);
    const desiredZ = offsetZ + speedNorm * 0.45 + nitroExtra * 0.55;

    this.camPos.x += (desiredX - this.camPos.x) * smooth(8.5);
    this.camPos.y += (desiredY - this.camPos.y) * smooth(7.5);
    this.camPos.z += (desiredZ - this.camPos.z) * smooth(6.5);

    this.lookTarget.x += (bike.x * 0.92 + bike.vx * 0.12 - this.lookTarget.x) * smooth(9.5);
    this.lookTarget.y += (lookY + bike.y * 0.35 - this.lookTarget.y) * smooth(7.5);
    this.lookTarget.z = lookAheadZ;

    const targetFov = this.adaptFovForAspect(baseFov + speedNorm * fovRange + nitroExtra * 9, camera.aspect);
    this.currentFov += (targetFov - this.currentFov) * smooth(5.5);
    this.currentRoll += (bike.leanAngle * rollFollow - this.currentRoll) * smooth(8);

    camera.position.set(this.camPos.x, this.camPos.y + landingDip, this.camPos.z);
    camera.lookAt(this.lookTarget);
    camera.rotateZ(this.currentRoll);
    camera.fov = this.currentFov;
    camera.updateProjectionMatrix();
  }
}
