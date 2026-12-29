import type { HighwayId, UpgradeKey } from './data/catalog';

export type GameState = 'menu' | 'garage' | 'highways' | 'playing' | 'paused' | 'crashing' | 'gameover';

export type SteeringMode = 'Buttons' | 'Steering wheel' | 'Swipe' | 'Tilt';
export type SpeedMode = 'Auto' | 'Manual';
export type SensitivityMode = 'Low' | 'Normal' | 'High';
export type SteeringSide = 'Left' | 'Right';
export type SoundMode = 'On' | 'Off';
export type TimeOfDayMode = 'Auto' | 'Day' | 'Sunset' | 'Night';
export type GraphicsQuality = 'Low' | 'Medium' | 'High';
export type CameraShakeMode = 'Off' | 'Low';
export type CameraMode = 'Chase' | 'Low' | 'Helmet' | 'Wide';

export interface GameSettings {
  steer: SteeringMode;
  speed: SpeedMode;
  sens: SensitivityMode;
  side: SteeringSide;
  sound: SoundMode;
  music: SoundMode;
  timeOfDay: TimeOfDayMode;
  graphics: GraphicsQuality;
  cameraShake: CameraShakeMode;
  camera: CameraMode;
}

export interface InputState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  nitro: boolean;
  horn: boolean;
  jumpQueued: boolean;
  wheelTurn: number; // -1..1 from virtual wheel
  tiltTurn: number; // -1..1 from device orientation tilt
  swipeActive: boolean;
  swipeTargetX: number;
  touchGasHold: boolean;
}

export interface BikePhysicsState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speedKmh: number;
  distanceMeters: number;
  nitro: number; // 0..100
  isBoosting: boolean;
  isBraking: boolean;
  isGrounded: boolean;
  leanAngle: number; // radians (roll around Z)
  pitchAngle: number; // radians (pitch around X)
  steerAngle: number; // radians (fork yaw around Y)
  suspensionCompress: number; // 0..1 visual landing/braking squat
  wheelRotation: number; // radians cumulative
  gear: number; // 1..6
  rpmNormalized: number; // 0..1
  airTime: number;
  lastLandingStrength: number; // consumed by camera for punch
  statusText: string;
  statusTimer: number;
}

export interface RunStats {
  score: number;
  coinsEarned: number;
  distanceCoins: number;
  nearMissCount: number;
  nearMissCoins: number;
  streak: number;
  streakTimer: number;
  crashVehicleLabel: string;
  isNewBest: boolean;
}

export interface BikeUpgrades {
  engine: number;
  handling: number;
  nitro: number;
}

export interface BikeTuningStats {
  topSpeedKmh: number;
  nitroTopKmh: number;
  handlingMult: number;
  accelMult: number;
  nitroDrainRate: number;
  nitroRegenRate: number;
}

export interface LifetimeStats {
  totalRides: number;
  totalDistance: number;
  totalNearMisses: number;
  totalJumps: number;
  maxSpeedKmh: number;
  bestStreak: number;
}

export interface ProgressData {
  totalCoins: number;
  bestScore: number;
  bestDistance: number;
  xp: number;
  ownedBikes: string[];
  selectedBike: string;
  bikeUpgrades: Record<string, BikeUpgrades>;
  bikeColors: Record<string, string>;
  ownedHighways: HighwayId[];
  selectedHighway: HighwayId;
  dailyRewardStreak: number; // 1..7
  lastDailyClaimDate: string;
  dailyDate: string;
  missionProgress: Record<string, number>;
  missionClaimed: string[];
  achievementsClaimed: string[];
  lifetime: LifetimeStats;
  unlockResetV1?: boolean;
  garageOwnershipResetV2?: boolean;
}

export type { HighwayId, UpgradeKey };

export const ROAD = {
  laneCount: 4,
  laneWidth: 3.1,
  shoulderWidth: 1.4,
  get roadWidth() {
    return this.laneCount * this.laneWidth;
  },
  get totalAsphaltWidth() {
    return this.roadWidth + this.shoulderWidth * 2;
  },
  get maxPlayableX() {
    return this.roadWidth * 0.5 - 0.65;
  },
  segmentLength: 260
} as const;

export const CAMERA_MODES: CameraMode[] = ['Chase', 'Low', 'Helmet', 'Wide'];
