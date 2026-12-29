export type HighwayId = 'city' | 'desert' | 'snow' | 'forest' | 'night_rain' | 'delhi' | 'mumbai' | 'jaipur';
export type BikeStyle = 'street' | 'naked' | 'sport' | 'touring' | 'super' | 'hyper';
export type UpgradeKey = 'engine' | 'handling' | 'nitro';

export interface BikeColorOption {
  name: string;
  hex: string;
  accent: string;
}

export interface BikeSpec {
  id: string;
  name: string;
  tagline: string;
  price: number;
  style: BikeStyle;
  topSpeedKmh: number;
  nitroTopKmh: number;
  handlingMult: number; // multiplier on lateral agility
  nitroDrainRate: number; // lower = lasts longer
  nitroRegenRate: number;
  accelMult: number;
  // Base 0..100 display ratings for Garage UI
  baseRatings: {
    speed: number;
    handling: number;
    nitro: number;
  };
  defaultColor: string;
  defaultAccent: string;
  colors: BikeColorOption[];
}

export interface HighwaySpec {
  id: HighwayId;
  name: string;
  tagline: string;
  price: number;
  accent: string;
  surfaceNote: string;
}

export const SHARED_COLORS: BikeColorOption[] = [
  { name: 'Crimson', hex: '#ff2a3c', accent: '#ffae00' },
  { name: 'Cobalt', hex: '#2563eb', accent: '#38bdf8' },
  { name: 'Emerald', hex: '#10b981', accent: '#fde047' },
  { name: 'Solar', hex: '#f59e0b', accent: '#f8fafc' },
  { name: 'Pearl', hex: '#f1f5f9', accent: '#ef4444' },
  { name: 'Stealth', hex: '#1e293b', accent: '#22d3ee' }
];

export const BIKES: BikeSpec[] = [
  {
    id: 'apex_400',
    name: 'Apex 400',
    tagline: 'Balanced street fighter built for crisp lane weaves.',
    price: 0,
    style: 'street',
    topSpeedKmh: 205,
    nitroTopKmh: 278,
    handlingMult: 1.0,
    nitroDrainRate: 28,
    nitroRegenRate: 5.5,
    accelMult: 1.0,
    baseRatings: { speed: 44, handling: 54, nitro: 45 },
    defaultColor: '#ff2a3c',
    defaultAccent: '#ffae00',
    colors: SHARED_COLORS
  },
  {
    id: 'viper_600',
    name: 'Viper 600',
    tagline: 'Agile naked twin with punchy mid-range snap.',
    price: 1500,
    style: 'naked',
    topSpeedKmh: 222,
    nitroTopKmh: 298,
    handlingMult: 1.12,
    nitroDrainRate: 26,
    nitroRegenRate: 6.2,
    accelMult: 1.1,
    baseRatings: { speed: 56, handling: 68, nitro: 54 },
    defaultColor: '#10b981',
    defaultAccent: '#fde047',
    colors: SHARED_COLORS
  },
  {
    id: 'strada_r',
    name: 'Strada R',
    tagline: 'Full-faired track weapon tuned for top-end runs.',
    price: 3000,
    style: 'sport',
    topSpeedKmh: 242,
    nitroTopKmh: 320,
    handlingMult: 1.18,
    nitroDrainRate: 24,
    nitroRegenRate: 6.8,
    accelMult: 1.2,
    baseRatings: { speed: 70, handling: 74, nitro: 64 },
    defaultColor: '#2563eb',
    defaultAccent: '#38bdf8',
    colors: SHARED_COLORS
  },
  {
    id: 'cobalt_gt',
    name: 'Cobalt GT',
    tagline: 'Long-range aero tourer with massive nitro reserve.',
    price: 5000,
    style: 'touring',
    topSpeedKmh: 256,
    nitroTopKmh: 342,
    handlingMult: 1.24,
    nitroDrainRate: 19.5,
    nitroRegenRate: 8.2,
    accelMult: 1.28,
    baseRatings: { speed: 78, handling: 78, nitro: 86 },
    defaultColor: '#f59e0b',
    defaultAccent: '#f8fafc',
    colors: SHARED_COLORS
  },
  {
    id: 'kestrel_1000',
    name: 'Kestrel 1000',
    tagline: 'Razor-sharp superbike engineered for heavy traffic.',
    price: 8000,
    style: 'super',
    topSpeedKmh: 274,
    nitroTopKmh: 365,
    handlingMult: 1.34,
    nitroDrainRate: 20,
    nitroRegenRate: 8.6,
    accelMult: 1.38,
    baseRatings: { speed: 89, handling: 92, nitro: 82 },
    defaultColor: '#f1f5f9',
    defaultAccent: '#ef4444',
    colors: SHARED_COLORS
  },
  {
    id: 'zenith_hyper',
    name: 'Zenith Hyper',
    tagline: 'Flagship twin-boost hyperbike with aero tail wing.',
    price: 12000,
    style: 'hyper',
    topSpeedKmh: 294,
    nitroTopKmh: 392,
    handlingMult: 1.42,
    nitroDrainRate: 16.5,
    nitroRegenRate: 10.0,
    accelMult: 1.5,
    baseRatings: { speed: 97, handling: 96, nitro: 95 },
    defaultColor: '#1e293b',
    defaultAccent: '#22d3ee',
    colors: SHARED_COLORS
  }
];

export const HIGHWAYS: HighwaySpec[] = [
  {
    id: 'city',
    name: 'City',
    tagline: 'Golden dusk skyline lined with glowing towers.',
    price: 0,
    accent: '#ffae00',
    surfaceNote: 'Dry asphalt · Clear dusk'
  },
  {
    id: 'desert',
    name: 'Desert',
    tagline: 'Sun-scorched canyon expressway past red rock mesas.',
    price: 1000,
    accent: '#fb923c',
    surfaceNote: 'Warm dusty tarmac · Sunset'
  },
  {
    id: 'snow',
    name: 'Snow',
    tagline: 'Alpine mountain pass with falling snowflakes.',
    price: 2000,
    accent: '#7dd3fc',
    surfaceNote: 'Frosted road · Snowfall'
  },
  {
    id: 'forest',
    name: 'Forest',
    tagline: 'Morning pine corridor carved through green hills.',
    price: 3000,
    accent: '#4ade80',
    surfaceNote: 'Crisp mountain asphalt · Dawn'
  },
  {
    id: 'night_rain',
    name: 'Night Rain',
    tagline: 'Neon metropolis soaked in rain and streetlamp glow.',
    price: 4500,
    accent: '#a78bfa',
    surfaceNote: 'Wet glossy road · Heavy rain'
  },
  {
    id: 'delhi',
    name: 'Delhi',
    tagline: 'Ride beneath India Gate along wide tree-lined avenues with autos and buses.',
    price: 6000,
    accent: '#f59e0b',
    surfaceNote: 'Kartavya Path · Warm evening'
  },
  {
    id: 'mumbai',
    name: 'Mumbai',
    tagline: 'Cruise Marine Drive past Gateway of India, the sea-link bridge, and black-yellow taxis.',
    price: 8000,
    accent: '#38bdf8',
    surfaceNote: 'Marine Drive · Humid evening'
  },
  {
    id: 'jaipur',
    name: 'Jaipur',
    tagline: 'Ride beneath the Pink City Gate past Hawa Mahal, hill forts, and autos at golden dawn.',
    price: 10000,
    accent: '#f472b6',
    surfaceNote: 'Pink City · Golden morning'
  }
];

export const UPGRADE_MAX_LEVEL = 3;
export const UPGRADE_COSTS: Record<UpgradeKey, readonly [number, number, number]> = {
  engine: [120, 260, 480],
  handling: [100, 220, 420],
  nitro: [110, 240, 450]
};

export const UPGRADE_LABELS: Record<UpgradeKey, string> = {
  engine: 'Engine',
  handling: 'Handling',
  nitro: 'Nitro'
};

export function getBikeSpec(id: string): BikeSpec {
  return BIKES.find((b) => b.id === id) ?? BIKES[0];
}

export function getHighwaySpec(id: HighwayId): HighwaySpec {
  return HIGHWAYS.find((h) => h.id === id) ?? HIGHWAYS[0];
}
