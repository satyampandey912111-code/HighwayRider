import type { ProgressData } from '../types';

export type MissionKind = 'distance' | 'near_miss' | 'coins' | 'combo' | 'jumps' | 'high_speed';

export interface DailyMissionDef {
  id: string;
  kind: MissionKind;
  title: string;
  target: number;
  rewardCoins: number;
  rewardXp: number;
  unit?: string;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  rewardXp: number;
  target: number;
  read: (p: ProgressData) => number;
}

export const DAILY_REWARD_COINS = [50, 75, 100, 140, 180, 240, 350] as const;

/** Total XP required to reach a given level (starts at level 1 with 0 XP) */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.round(250 * Math.pow(level - 1, 1.45));
}

export function getLevelInfo(xp: number): {
  level: number;
  currentXp: number;
  nextXp: number;
  ratio: number;
} {
  let level = 1;
  while (level < 50 && xp >= xpForLevel(level + 1)) {
    level += 1;
  }
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const span = Math.max(1, next - base);
  return {
    level,
    currentXp: Math.max(0, xp - base),
    nextXp: span,
    ratio: Math.min(1, Math.max(0, (xp - base) / span))
  };
}

export function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getTodayKey(d);
}

const MISSION_POOL: DailyMissionDef[] = [
  { id: 'dist_1500', kind: 'distance', title: 'Ride 1.5 km total', target: 1500, rewardCoins: 90, rewardXp: 110, unit: 'm' },
  { id: 'dist_3000', kind: 'distance', title: 'Ride 3.0 km total', target: 3000, rewardCoins: 150, rewardXp: 170, unit: 'm' },
  { id: 'nm_6', kind: 'near_miss', title: 'Score 6 near misses', target: 6, rewardCoins: 110, rewardXp: 130 },
  { id: 'nm_12', kind: 'near_miss', title: 'Score 12 near misses', target: 12, rewardCoins: 180, rewardXp: 210 },
  { id: 'coins_120', kind: 'coins', title: 'Earn 120 coins', target: 120, rewardCoins: 100, rewardXp: 120 },
  { id: 'combo_3', kind: 'combo', title: 'Hit a x3 near-miss combo', target: 3, rewardCoins: 125, rewardXp: 150 },
  { id: 'jump_5', kind: 'jumps', title: 'Perform 5 jumps', target: 5, rewardCoins: 80, rewardXp: 95 },
  { id: 'spd_240', kind: 'high_speed', title: 'Reach 240 km/h', target: 240, rewardCoins: 130, rewardXp: 150, unit: 'km/h' }
];

/** Pick 3 varied missions deterministically based on calendar date */
export function getDailyMissionsForDate(dateKey: string): DailyMissionDef[] {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  const picked: DailyMissionDef[] = [];
  const usedKinds = new Set<MissionKind>();
  let idx = hash % MISSION_POOL.length;

  for (let tries = 0; tries < MISSION_POOL.length * 2 && picked.length < 3; tries++) {
    const m = MISSION_POOL[idx % MISSION_POOL.length];
    if (!usedKinds.has(m.kind)) {
      usedKinds.add(m.kind);
      picked.push(m);
    }
    idx += 3;
  }
  return picked;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_ride',
    title: 'First Throttle',
    description: 'Complete your first highway ride.',
    rewardCoins: 60,
    rewardXp: 80,
    target: 1,
    read: (p) => p.lifetime.totalRides
  },
  {
    id: 'near_miss_10',
    title: 'Lane Threader',
    description: 'Pull off 10 lifetime near misses.',
    rewardCoins: 120,
    rewardXp: 140,
    target: 10,
    read: (p) => p.lifetime.totalNearMisses
  },
  {
    id: 'combo_5',
    title: 'Combo King',
    description: 'Reach a x5 near-miss combo multiplier.',
    rewardCoins: 180,
    rewardXp: 200,
    target: 5,
    read: (p) => p.lifetime.bestStreak
  },
  {
    id: 'dist_10k',
    title: 'Highway Legend',
    description: 'Ride 10 km across all runs.',
    rewardCoins: 220,
    rewardXp: 240,
    target: 10000,
    read: (p) => Math.floor(p.lifetime.totalDistance)
  },
  {
    id: 'speed_280',
    title: 'Speed Demon',
    description: 'Hit 280 km/h on any bike.',
    rewardCoins: 200,
    rewardXp: 220,
    target: 280,
    read: (p) => Math.floor(p.lifetime.maxSpeedKmh)
  },
  {
    id: 'jumps_20',
    title: 'Airborne Ace',
    description: 'Land 20 jumps on the highway.',
    rewardCoins: 140,
    rewardXp: 150,
    target: 20,
    read: (p) => p.lifetime.totalJumps
  },
  {
    id: 'collector_3',
    title: 'Garage Collector',
    description: 'Own 3 or more motorcycles.',
    rewardCoins: 200,
    rewardXp: 220,
    target: 3,
    read: (p) => p.ownedBikes.length
  },
  {
    id: 'explorer_3',
    title: 'Road Explorer',
    description: 'Unlock 3 or more highways.',
    rewardCoins: 220,
    rewardXp: 240,
    target: 3,
    read: (p) => p.ownedHighways.length
  }
];
