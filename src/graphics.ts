import type { GraphicsQuality } from './types';

export interface GraphicsPreset {
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowBound: number;
  cameraFar: number;
  fogScale: number;
  cullDistance: number;
  anisotropy: number;
  reflectionsEnabled: boolean;
  envMapIntensityScale: number;
  weatherEnabled: boolean;
  speedLinesEnabled: boolean;
  trafficMaxCap: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPreset> = {
  Low: {
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 256,
    shadowBound: 10,
    cameraFar: 165,
    fogScale: 0.72,
    cullDistance: 155,
    anisotropy: 1,
    reflectionsEnabled: false,
    envMapIntensityScale: 0.35,
    weatherEnabled: false,
    speedLinesEnabled: false,
    trafficMaxCap: 10
  },
  Medium: {
    pixelRatioCap: 1.25,
    shadowsEnabled: true,
    shadowMapSize: 512,
    shadowBound: 12,
    cameraFar: 205,
    fogScale: 0.86,
    cullDistance: 195,
    anisotropy: 2,
    reflectionsEnabled: true,
    envMapIntensityScale: 0.85,
    weatherEnabled: true,
    speedLinesEnabled: true,
    trafficMaxCap: 13
  },
  High: {
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowBound: 15,
    cameraFar: 245,
    fogScale: 1.0,
    cullDistance: 235,
    anisotropy: 4,
    reflectionsEnabled: true,
    envMapIntensityScale: 1.0,
    weatherEnabled: true,
    speedLinesEnabled: true,
    trafficMaxCap: 16
  }
};

/**
 * Picks a safe initial graphics preset when no preference is saved yet.
 * Automatically lowers quality to 'Low' on weak phones/low-memory devices.
 */
export function detectDefaultGraphicsQuality(): GraphicsQuality {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return 'Medium';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const memory = nav.deviceMemory;
  const cores = nav.hardwareConcurrency;
  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const minScreen = Math.min(window.screen?.width || 1024, window.screen?.height || 768);

  if (typeof memory === 'number' && memory <= 3) return 'Low';
  if (isCoarse && typeof cores === 'number' && cores <= 4) return 'Low';
  if (isCoarse && minScreen <= 400 && typeof memory === 'number' && memory <= 4) return 'Low';
  return 'Medium';
}
