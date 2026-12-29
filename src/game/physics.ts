import { ROAD, type BikePhysicsState, type BikeTuningStats, type GameSettings, type InputState } from '../types';

const SENS_MULT = {
  Low: 0.72,
  Normal: 1.0,
  High: 1.38
} as const;

const DEFAULT_TUNING: BikeTuningStats = {
  topSpeedKmh: 215,
  nitroTopKmh: 295,
  handlingMult: 1.0,
  accelMult: 1.0,
  nitroDrainRate: 28,
  nitroRegenRate: 5.5
};

export function createInitialBikeState(): BikePhysicsState {
  return {
    x: 1.55, // right-center lane
    y: 0,
    vx: 0,
    vy: 0,
    speedKmh: 0,
    distanceMeters: 0,
    nitro: 100,
    isBoosting: false,
    isBraking: false,
    isGrounded: true,
    leanAngle: 0,
    pitchAngle: 0,
    steerAngle: 0,
    suspensionCompress: 0,
    wheelRotation: 0,
    gear: 1,
    rpmNormalized: 0.12,
    airTime: 0,
    lastLandingStrength: 0,
    statusText: '',
    statusTimer: 0
  };
}

export interface PhysicsEvents {
  jumped: boolean;
  landedStrength: number;
}

const GRAVITY = 28;
const JUMP_VELOCITY = 11.4;
const SPEED_TO_WORLD_MPS = 1 / 3.6;

export function stepBikePhysics(
  bike: BikePhysicsState,
  input: InputState,
  settings: GameSettings,
  dt: number,
  tuning: BikeTuningStats = DEFAULT_TUNING
): PhysicsEvents {
  const events: PhysicsEvents = { jumped: false, landedStrength: 0 };

  const wantsGas = input.gas || input.touchGasHold;
  const wantsBrake = input.brake;
  const wantsNitro = input.nitro && bike.nitro > 1 && !wantsBrake;
  const autoThrottle = settings.speed === 'Auto';

  // Target speed curve (km/h) scaled by equipped bike & engine/nitro upgrades
  const cruiseTop = tuning.topSpeedKmh * 0.84;
  const fullTop = tuning.topSpeedKmh;
  const nitroTop = tuning.nitroTopKmh;

  let targetSpeed: number;
  let accelRate: number;

  if (wantsBrake) {
    targetSpeed = 28;
    accelRate = 3.2;
  } else if (wantsNitro) {
    targetSpeed = nitroTop;
    accelRate = 2.6 * tuning.accelMult;
  } else if (wantsGas) {
    targetSpeed = fullTop;
    accelRate = 1.45 * tuning.accelMult;
  } else if (autoThrottle) {
    targetSpeed = cruiseTop;
    accelRate = 1.15 * tuning.accelMult;
  } else {
    targetSpeed = 42;
    accelRate = 0.75;
  }

  const prevSpeed = bike.speedKmh;
  bike.speedKmh += (targetSpeed - bike.speedKmh) * Math.min(1, accelRate * dt);
  bike.speedKmh = Math.max(0, Math.min(nitroTop + 5, bike.speedKmh));

  const accelDelta = (bike.speedKmh - prevSpeed) / Math.max(dt, 0.0001);
  bike.isBoosting = wantsNitro;
  bike.isBraking = wantsBrake && bike.speedKmh > 35;

  // Nitro consumption & passive regen scaled by bike & nitro upgrades
  if (wantsNitro) {
    bike.nitro = Math.max(0, bike.nitro - tuning.nitroDrainRate * dt);
  } else {
    bike.nitro = Math.min(100, bike.nitro + (wantsBrake ? tuning.nitroRegenRate * 1.45 : tuning.nitroRegenRate) * dt);
  }

  // Compute simulated 6-speed gearbox & RPM for audio + cluster
  const gearMax = Math.max(295, nitroTop);
  const gearThresholds = [0, 0.2, 0.36, 0.52, 0.68, 0.84, 1.04].map((r) => r * gearMax);
  let gear = 1;
  for (let i = 1; i < gearThresholds.length - 1; i++) {
    if (bike.speedKmh >= gearThresholds[i]) gear = i + 1;
  }
  const low = gearThresholds[gear - 1];
  const high = gearThresholds[gear];
  const gearRatio = Math.max(0, Math.min(1, (bike.speedKmh - low) / (high - low)));
  bike.gear = gear;
  bike.rpmNormalized = Math.min(1, 0.22 + gearRatio * 0.76 + (wantsNitro ? 0.12 : 0));

  // Steering input resolution scaled by bike & handling upgrades
  const sens = SENS_MULT[settings.sens];
  const speedAgility = 0.78 + Math.min(0.45, (bike.speedKmh / 220) * 0.45);
  const maxLatSpeed = 10.5 * sens * speedAgility * tuning.handlingMult;

  let desiredVx = 0;
  if (settings.steer === 'Swipe') {
    if (input.swipeActive) {
      const error = input.swipeTargetX - bike.x;
      desiredVx = Math.max(-maxLatSpeed, Math.min(maxLatSpeed, error * 8.2 * sens));
    }
  } else if (settings.steer === 'Steering wheel') {
    desiredVx = input.wheelTurn * maxLatSpeed;
  } else if (settings.steer === 'Tilt') {
    desiredVx = input.tiltTurn * maxLatSpeed;
  } else {
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    desiredVx = dir * maxLatSpeed;
  }

  // Slightly reduced lateral authority when airborne for realistic feel
  const latResponsiveness = bike.isGrounded ? 11.5 : 5.2;
  bike.vx += (desiredVx - bike.vx) * Math.min(1, latResponsiveness * dt);
  bike.x += bike.vx * dt;

  // Guardrail soft bounce clamp
  const maxX = ROAD.maxPlayableX;
  if (bike.x > maxX) {
    bike.x = maxX;
    bike.vx = Math.min(0, bike.vx * -0.2);
  } else if (bike.x < -maxX) {
    bike.x = -maxX;
    bike.vx = Math.max(0, bike.vx * -0.2);
  }

  // Jump & gravity
  if (input.jumpQueued) {
    if (bike.isGrounded) {
      bike.vy = JUMP_VELOCITY;
      bike.isGrounded = false;
      bike.airTime = 0;
      bike.statusText = 'AIRTIME!';
      bike.statusTimer = 0.75;
      events.jumped = true;
    }
    input.jumpQueued = false;
  }

  const wasGrounded = bike.isGrounded;
  if (!bike.isGrounded || bike.vy > 0) {
    bike.vy -= GRAVITY * dt;
    bike.y += bike.vy * dt;
    bike.airTime += dt;
    if (bike.y <= 0) {
      bike.y = 0;
      const impact = Math.min(1, Math.abs(bike.vy) / 14);
      bike.vy = 0;
      bike.isGrounded = true;
      if (!wasGrounded) {
        bike.suspensionCompress = Math.min(1, bike.suspensionCompress + impact * 0.9);
        bike.lastLandingStrength = impact;
        events.landedStrength = impact;
        if (bike.airTime > 0.35) {
          bike.statusText = 'CLEAN LANDING';
          bike.statusTimer = 0.65;
        }
      }
    }
  }

  // Decay landing punch / status timer
  bike.suspensionCompress = Math.max(0, bike.suspensionCompress - dt * 3.8);
  bike.lastLandingStrength = Math.max(0, bike.lastLandingStrength - dt * 5);

  if (bike.statusTimer > 0) {
    bike.statusTimer = Math.max(0, bike.statusTimer - dt);
  } else if (wantsNitro) {
    bike.statusText = 'NITRO BOOST';
  } else {
    bike.statusText = '';
  }

  // Lean roll angle (negative Z leans right in right-handed coordinates facing -Z)
  const targetLean = Math.max(-0.52, Math.min(0.52, -(bike.vx / 11.2) * 0.52));
  bike.leanAngle += (targetLean - bike.leanAngle) * Math.min(1, 10.5 * dt);

  // Subtle handlebar/fork steer angle
  const targetSteer = Math.max(-0.22, Math.min(0.22, -bike.vx * 0.018));
  bike.steerAngle += (targetSteer - bike.steerAngle) * Math.min(1, 12 * dt);

  // Pitch: nose up under hard accel / nitro / upward jump, nose dive under braking
  let targetPitch = 0;
  if (!bike.isGrounded) {
    targetPitch = Math.max(-0.28, Math.min(0.32, bike.vy * 0.028));
  } else if (bike.isBraking) {
    targetPitch = -0.095;
  } else if (wantsNitro) {
    targetPitch = 0.11;
  } else if (accelDelta > 15) {
    targetPitch = Math.min(0.08, accelDelta * 0.0012);
  }
  bike.pitchAngle += (targetPitch - bike.pitchAngle) * Math.min(1, 9 * dt);

  // Distance & wheel spin
  const metersPerSec = bike.speedKmh * SPEED_TO_WORLD_MPS;
  bike.distanceMeters += metersPerSec * dt;
  const wheelRadius = 0.34;
  bike.wheelRotation += (metersPerSec * dt) / wheelRadius;

  return events;
}
