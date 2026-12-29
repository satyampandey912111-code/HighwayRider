import { BIKES, HIGHWAYS, UPGRADE_MAX_LEVEL, getBikeSpec } from './data/catalog';
import { detectDefaultGraphicsQuality } from './graphics';
import { getTodayKey } from './data/progression';
import { CAMERA_MODES, type BikeTuningStats, type BikeUpgrades, type GameSettings, type HighwayId, type ProgressData } from './types';

const SETTINGS_KEY = 'highway-rider-3d-settings-v1';
const PROGRESS_KEY = 'highway-rider-3d-progress-v1';

const createEmptyLifetime = () => ({
  totalRides: 0,
  totalDistance: 0,
  totalNearMisses: 0,
  totalJumps: 0,
  maxSpeedKmh: 0,
  bestStreak: 0
});

export const DEFAULT_PROGRESS: ProgressData = {
  totalCoins: 0,
  bestScore: 0,
  bestDistance: 0,
  xp: 0,
  ownedBikes: [BIKES[0].id],
  selectedBike: BIKES[0].id,
  bikeUpgrades: {},
  bikeColors: {},
  ownedHighways: ['city'],
  selectedHighway: 'city',
  dailyRewardStreak: 0,
  lastDailyClaimDate: '',
  dailyDate: getTodayKey(),
  missionProgress: {},
  missionClaimed: [],
  achievementsClaimed: [],
  lifetime: createEmptyLifetime(),
  unlockResetV1: true,
  garageOwnershipResetV2: true
};

/** Ensures daily missions reset cleanly on a new calendar day */
export function ensureDailyReset(progress: ProgressData): void {
  const today = getTodayKey();
  if (progress.dailyDate !== today) {
    progress.dailyDate = today;
    progress.missionProgress = {};
    progress.missionClaimed = [];
  }
}

export function getBikeUpgrades(progress: ProgressData, bikeId: string): BikeUpgrades {
  const existing = progress.bikeUpgrades[bikeId];
  return {
    engine: Math.min(UPGRADE_MAX_LEVEL, Math.max(0, existing?.engine ?? 0)),
    handling: Math.min(UPGRADE_MAX_LEVEL, Math.max(0, existing?.handling ?? 0)),
    nitro: Math.min(UPGRADE_MAX_LEVEL, Math.max(0, existing?.nitro ?? 0))
  };
}

export function getBikeColor(progress: ProgressData, bikeId: string): string {
  return progress.bikeColors[bikeId] ?? getBikeSpec(bikeId).defaultColor;
}

export function computeBikeTuning(progress: ProgressData, bikeId: string): BikeTuningStats {
  const spec = getBikeSpec(bikeId);
  const up = getBikeUpgrades(progress, bikeId);
  return {
    topSpeedKmh: spec.topSpeedKmh + up.engine * 14,
    nitroTopKmh: spec.nitroTopKmh + up.engine * 16 + up.nitro * 8,
    handlingMult: spec.handlingMult + up.handling * 0.1,
    accelMult: spec.accelMult + up.engine * 0.1,
    nitroDrainRate: Math.max(10, spec.nitroDrainRate - up.nitro * 2.4),
    nitroRegenRate: spec.nitroRegenRate + up.nitro * 1.4
  };
}

export const DEFAULT_SETTINGS: GameSettings = {
  steer: 'Buttons',
  speed: 'Auto',
  sens: 'Normal',
  side: 'Left',
  sound: 'On',
  music: 'On',
  timeOfDay: 'Auto',
  graphics: 'Medium',
  cameraShake: 'Off',
  camera: 'Chase'
};

const VALID_VALUES = {
  steer: ['Buttons', 'Steering wheel', 'Swipe', 'Tilt'],
  speed: ['Auto', 'Manual'],
  sens: ['Low', 'Normal', 'High'],
  side: ['Left', 'Right'],
  sound: ['On', 'Off'],
  music: ['On', 'Off'],
  timeOfDay: ['Auto', 'Day', 'Sunset', 'Night'],
  graphics: ['Low', 'Medium', 'High'],
  cameraShake: ['Off', 'Low'],
  camera: CAMERA_MODES
} as const;

export function loadSettings(): GameSettings {
  const result: GameSettings = {
    ...DEFAULT_SETTINGS,
    graphics: detectDefaultGraphicsQuality()
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    if (parsed.steer && VALID_VALUES.steer.includes(parsed.steer)) result.steer = parsed.steer;
    if (parsed.speed && VALID_VALUES.speed.includes(parsed.speed)) result.speed = parsed.speed;
    if (parsed.sens && VALID_VALUES.sens.includes(parsed.sens)) result.sens = parsed.sens;
    if (parsed.side && VALID_VALUES.side.includes(parsed.side)) result.side = parsed.side;
    if (parsed.sound && VALID_VALUES.sound.includes(parsed.sound)) result.sound = parsed.sound;
    if (parsed.music && VALID_VALUES.music.includes(parsed.music)) result.music = parsed.music;
    if (parsed.timeOfDay && VALID_VALUES.timeOfDay.includes(parsed.timeOfDay)) result.timeOfDay = parsed.timeOfDay;
    if (parsed.graphics && VALID_VALUES.graphics.includes(parsed.graphics)) result.graphics = parsed.graphics;
    if (parsed.cameraShake && VALID_VALUES.cameraShake.includes(parsed.cameraShake)) result.cameraShake = parsed.cameraShake;
    if (parsed.camera && VALID_VALUES.camera.includes(parsed.camera)) result.camera = parsed.camera;
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
  return result;
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadProgress(): ProgressData {
  const result: ProgressData = {
    totalCoins: 0,
    bestScore: 0,
    bestDistance: 0,
    xp: 0,
    ownedBikes: [BIKES[0].id],
    selectedBike: BIKES[0].id,
    bikeUpgrades: {},
    bikeColors: {},
    ownedHighways: ['city'],
    selectedHighway: 'city',
    dailyRewardStreak: 0,
    lastDailyClaimDate: '',
    dailyDate: getTodayKey(),
    missionProgress: {},
    missionClaimed: [],
    achievementsClaimed: [],
    lifetime: createEmptyLifetime(),
    unlockResetV1: true,
    garageOwnershipResetV2: true
  };
  let needsSave = false;
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw) as Partial<ProgressData>;
    if (typeof parsed.totalCoins === 'number' && Number.isFinite(parsed.totalCoins)) {
      result.totalCoins = Math.max(0, Math.floor(parsed.totalCoins));
    }
    if (typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore)) {
      result.bestScore = Math.max(0, Math.floor(parsed.bestScore));
    }
    if (typeof parsed.bestDistance === 'number' && Number.isFinite(parsed.bestDistance)) {
      result.bestDistance = Math.max(0, parsed.bestDistance);
    }
    const validBikeIds = new Set(BIKES.map((b) => b.id));
    if (Array.isArray(parsed.ownedBikes)) {
      const filtered = parsed.ownedBikes.filter((id): id is string => typeof id === 'string' && validBikeIds.has(id));
      result.ownedBikes = Array.from(new Set([BIKES[0].id, ...filtered]));
    }
    if (typeof parsed.selectedBike === 'string' && result.ownedBikes.includes(parsed.selectedBike)) {
      result.selectedBike = parsed.selectedBike;
    }
    if (parsed.bikeUpgrades && typeof parsed.bikeUpgrades === 'object') {
      for (const [bikeId, up] of Object.entries(parsed.bikeUpgrades)) {
        if (!validBikeIds.has(bikeId) || !up || typeof up !== 'object') continue;
        result.bikeUpgrades[bikeId] = {
          engine: Math.min(UPGRADE_MAX_LEVEL, Math.max(0, Math.floor(Number(up.engine) || 0))),
          handling: Math.min(UPGRADE_MAX_LEVEL, Math.max(0, Math.floor(Number(up.handling) || 0))),
          nitro: Math.min(UPGRADE_MAX_LEVEL, Math.max(0, Math.floor(Number(up.nitro) || 0)))
        };
      }
    }
    if (parsed.bikeColors && typeof parsed.bikeColors === 'object') {
      for (const [bikeId, col] of Object.entries(parsed.bikeColors)) {
        if (validBikeIds.has(bikeId) && typeof col === 'string' && /^#[0-9a-fA-F]{6}$/.test(col)) {
          result.bikeColors[bikeId] = col;
        }
      }
    }
    const validHighwayIds = new Set<HighwayId>(HIGHWAYS.map((h) => h.id));
    if (Array.isArray(parsed.ownedHighways)) {
      const filtered = parsed.ownedHighways.filter((id): id is HighwayId => typeof id === 'string' && validHighwayIds.has(id as HighwayId));
      result.ownedHighways = Array.from(new Set<HighwayId>(['city', ...filtered]));
    }
    if (typeof parsed.selectedHighway === 'string' && result.ownedHighways.includes(parsed.selectedHighway as HighwayId)) {
      result.selectedHighway = parsed.selectedHighway as HighwayId;
    }
    if (typeof parsed.xp === 'number' && Number.isFinite(parsed.xp)) {
      result.xp = Math.max(0, Math.floor(parsed.xp));
    }
    if (typeof parsed.dailyRewardStreak === 'number' && Number.isFinite(parsed.dailyRewardStreak)) {
      result.dailyRewardStreak = Math.max(0, Math.min(7, Math.floor(parsed.dailyRewardStreak)));
    }
    if (typeof parsed.lastDailyClaimDate === 'string') {
      result.lastDailyClaimDate = parsed.lastDailyClaimDate;
    }
    if (typeof parsed.dailyDate === 'string') {
      result.dailyDate = parsed.dailyDate;
    }
    if (parsed.missionProgress && typeof parsed.missionProgress === 'object') {
      for (const [k, v] of Object.entries(parsed.missionProgress)) {
        if (typeof v === 'number' && Number.isFinite(v)) result.missionProgress[k] = Math.max(0, v);
      }
    }
    if (Array.isArray(parsed.missionClaimed)) {
      result.missionClaimed = parsed.missionClaimed.filter((x): x is string => typeof x === 'string');
    }
    if (Array.isArray(parsed.achievementsClaimed)) {
      result.achievementsClaimed = parsed.achievementsClaimed.filter((x): x is string => typeof x === 'string');
    }
    if (parsed.lifetime && typeof parsed.lifetime === 'object') {
      const l = parsed.lifetime;
      result.lifetime = {
        totalRides: Math.max(0, Math.floor(Number(l.totalRides) || 0)),
        totalDistance: Math.max(0, Number(l.totalDistance) || 0),
        totalNearMisses: Math.max(0, Math.floor(Number(l.totalNearMisses) || 0)),
        totalJumps: Math.max(0, Math.floor(Number(l.totalJumps) || 0)),
        maxSpeedKmh: Math.max(0, Number(l.maxSpeedKmh) || 0),
        bestStreak: Math.max(0, Math.floor(Number(l.bestStreak) || 0))
      };
    }
  } catch {
    // Ignore storage errors
  }
  // One-time reset of bikes and highways unlocked during testing (never touches future purchases!)
  try {
    const rawCheck = localStorage.getItem(PROGRESS_KEY);
    if (rawCheck) {
      const parsedCheck = JSON.parse(rawCheck) as Partial<ProgressData>;
      if (!parsedCheck.unlockResetV1) {
        result.ownedBikes = [BIKES[0].id];
        result.selectedBike = BIKES[0].id;
        result.ownedHighways = ['city'];
        result.selectedHighway = 'city';
        result.unlockResetV1 = true;
        result.garageOwnershipResetV2 = true;
        needsSave = true;
      } else {
        result.unlockResetV1 = true;
      }
      // One-time garage ownership reset so only the starter bike is owned initially (never loses future purchases!)
      if (!parsedCheck.garageOwnershipResetV2) {
        result.ownedBikes = [BIKES[0].id];
        result.selectedBike = BIKES[0].id;
        result.garageOwnershipResetV2 = true;
        needsSave = true;
      } else {
        result.garageOwnershipResetV2 = true;
      }
    }
  } catch {
    // Ignore storage errors
  }
  ensureDailyReset(result);
  if (needsSave) {
    saveProgress(result);
  }
  return result;
}

export function saveProgress(progress: ProgressData): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage errors
  }
}
