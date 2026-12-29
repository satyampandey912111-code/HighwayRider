import './styles.css';
import * as THREE from 'three';
import { EngineAudio } from './audio';
import { HIGHWAYS, getBikeSpec, getHighwaySpec } from './data/catalog';
import { getDailyMissionsForDate, getLevelInfo } from './data/progression';
import { createInitialBikeState, stepBikePhysics } from './game/physics';
import { GRAPHICS_PRESETS } from './graphics';
import { BikeRig } from './scene/bike';
import { CameraRig } from './scene/camera';
import { CrashEffects } from './scene/crashFx';
import { HighwayEnvironment } from './scene/environment';
import { TrafficManager, type VehicleKind } from './scene/traffic';
import {
  computeBikeTuning,
  ensureDailyReset,
  getBikeColor,
  loadProgress,
  loadSettings,
  saveProgress,
  saveSettings
} from './storage';
import { CAMERA_MODES, ROAD, type GameSettings, type GameState, type RunStats } from './types';
import { InputController } from './ui/controls';
import { HudController } from './ui/hud';
import { ProgressionController } from './ui/progression';
import { ShopController } from './ui/shop';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const overlayMenu = document.getElementById('overlay-menu') as HTMLElement;
const overlayGarage = document.getElementById('overlay-garage') as HTMLElement;
const overlayHighways = document.getElementById('overlay-highways') as HTMLElement;
const overlayProg = document.getElementById('overlay-prog') as HTMLElement;
const overlayGameOver = document.getElementById('overlay-gameover') as HTMLElement;
const overlaySettings = document.getElementById('overlay-settings') as HTMLElement;

const menuBadge = document.getElementById('menu-badge') as HTMLElement;
const menuTitle = document.getElementById('menu-title') as HTMLElement;
const menuSubtitle = document.getElementById('menu-subtitle') as HTMLElement;
const menuBankCoins = document.getElementById('menu-bank-coins') as HTMLElement;
const menuBankBest = document.getElementById('menu-bank-best') as HTMLElement;
const menuHighwayLabel = document.getElementById('menu-highway-label') as HTMLElement;
const menuRewardDot = document.getElementById('menu-reward-dot') as HTMLElement;

const goTitle = document.getElementById('go-title') as HTMLElement;
const goReason = document.getElementById('go-reason') as HTMLElement;
const goScore = document.getElementById('go-score') as HTMLElement;
const goBest = document.getElementById('go-best') as HTMLElement;
const goDist = document.getElementById('go-dist') as HTMLElement;
const goMisses = document.getElementById('go-misses') as HTMLElement;
const goCoins = document.getElementById('go-coins') as HTMLElement;
const goCoinsBreak = document.getElementById('go-coins-break') as HTMLElement;
const goBankTotal = document.getElementById('go-bank-total') as HTMLElement;

const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
const btnGarageMenu = document.getElementById('btn-garage-menu') as HTMLButtonElement;
const btnHighwaysMenu = document.getElementById('btn-highways-menu') as HTMLButtonElement;
const btnProgMenu = document.getElementById('btn-prog-menu') as HTMLButtonElement;
const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
const btnGarageGo = document.getElementById('btn-garage-go') as HTMLButtonElement;
const btnHighwaysGo = document.getElementById('btn-highways-go') as HTMLButtonElement;
const btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
const btnCam = document.getElementById('btn-cam') as HTMLButtonElement;
const btnFullscreenHud = document.getElementById('btn-fullscreen') as HTMLButtonElement;
const btnFullscreenMenu = document.getElementById('btn-fullscreen-menu') as HTMLButtonElement;
const btnSettingsMenu = document.getElementById('btn-settings-menu') as HTMLButtonElement;
const btnSettingsHud = document.getElementById('btn-settings-hud') as HTMLButtonElement;
const btnSettingsGo = document.getElementById('btn-settings-go') as HTMLButtonElement;
const btnSettingsClose = document.getElementById('btn-settings-close') as HTMLButtonElement;
const btnSettingsDone = document.getElementById('btn-settings-done') as HTMLButtonElement;

const settings = loadSettings();
const progress = loadProgress();

// Renderer optimized for smooth 50-60 FPS (pixel ratio capped <= 1.5, fast PCFShadowMap)
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: settings.graphics !== 'Low',
  powerPreference: 'high-performance'
});
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.25, 205);

const environment = new HighwayEnvironment(scene, renderer);
const bikeRig = new BikeRig();
scene.add(bikeRig.root);
scene.add(bikeRig.shadowMesh);
const traffic = new TrafficManager(scene);
const crashFx = new CrashEffects(scene);
const cameraRig = new CameraRig();
const audio = new EngineAudio();
const hud = new HudController();

const applyGraphicsPreset = (next: GameSettings) => {
  const preset = GRAPHICS_PRESETS[next.graphics];
  renderer.setPixelRatio(Math.min(preset.pixelRatioCap, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = preset.shadowsEnabled;
  camera.far = preset.cameraFar;
  camera.updateProjectionMatrix();

  environment.applyGraphicsQuality(next.graphics, next.timeOfDay);
  traffic.setQuality(preset.trafficMaxCap, preset.cullDistance, preset.shadowsEnabled);
  bikeRig.setDynamicLightsEnabled(next.graphics !== 'Low');
  bikeRig.setRealShadowsEnabled(preset.shadowsEnabled);
  hud.setSpeedLinesEnabled(preset.speedLinesEnabled);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
};

let cachedTuning = computeBikeTuning(progress, progress.selectedBike);

const applyEquippedLoadout = () => {
  if (!progress.ownedBikes.includes(progress.selectedBike)) {
    progress.selectedBike = progress.ownedBikes[0] ?? 'apex_400';
  }
  if (!progress.ownedHighways.includes(progress.selectedHighway)) {
    progress.selectedHighway = 'city';
  }
  const spec = getBikeSpec(progress.selectedBike);
  const paint = getBikeColor(progress, spec.id);
  cachedTuning = computeBikeTuning(progress, spec.id);
  bikeRig.applyBikeSpec(spec, paint);
  environment.setHighway(progress.selectedHighway, settings.timeOfDay);
  traffic.setBiome(progress.selectedHighway);
};

const createInitialStats = (): RunStats => ({
  score: 0,
  coinsEarned: 0,
  distanceCoins: 0,
  nearMissCount: 0,
  nearMissCoins: 0,
  streak: 0,
  streakTimer: 0,
  crashVehicleLabel: 'traffic',
  isNewBest: false
});

let bike = createInitialBikeState();
let stats = createInitialStats();
let gameState: GameState = 'menu';
let crashTimer = 0;
let crashTumbleDir = 1;
let crashBaseX = 0;
let lastDistanceCoinStep = 0;
let runJumps = 0;
let runMaxSpeed = 0;
let runBestStreak = 0;
let garageSpinAngle = 0.5;

document.body.dataset.state = gameState;

const progression = new ProgressionController(progress, {
  onProgressChanged: () => {
    saveProgress(progress);
    updateMenuBank();
  },
  onClaimRewardSfx: () => {
    audio.unlock();
    audio.playCoin(settings.sound === 'On');
  },
  onShowToast: (text) => {
    hud.showBonus(text, 1.8);
  },
  onClose: () => {
    overlayProg.hidden = true;
    updateMenuBank();
  }
});

const updateMenuBank = () => {
  const lvl = getLevelInfo(progress.xp).level;
  menuBankCoins.textContent = String(progress.totalCoins);
  menuBankBest.textContent = String(progress.bestScore);
  menuHighwayLabel.textContent = `${getHighwaySpec(progress.selectedHighway).name} · Lv.${lvl}`;
  menuRewardDot.hidden = !progression.hasPendingRewards();
};
applyGraphicsPreset(settings);
applyEquippedLoadout();
updateMenuBank();

const setGameState = (next: GameState) => {
  gameState = next;
  document.body.dataset.state = next;
};

const showMenu = () => {
  applyEquippedLoadout();
  updateMenuBank();
  menuBadge.textContent = 'READY TO RIDE';
  menuTitle.textContent = 'HIGHWAY RIDER';
  menuSubtitle.textContent = 'Weave through cars, trucks, and buses. Unlock bikes, upgrades, and 8 highways with in-game coins.';
  btnPlay.textContent = 'Play';
  overlayGarage.hidden = true;
  overlayHighways.hidden = true;
  overlayProg.hidden = true;
  overlayGameOver.hidden = true;
  overlaySettings.hidden = true;
  overlayMenu.hidden = false;
  setGameState('menu');
};

const shop = new ShopController(progress, {
  onProgressChanged: () => {
    saveProgress(progress);
    updateMenuBank();
  },
  onPreviewBike: (bikeId, colorHex) => {
    bikeRig.applyBikeSpec(getBikeSpec(bikeId), colorHex);
  },
  onPreviewHighway: (highwayId) => {
    environment.setHighway(highwayId, settings.timeOfDay);
    traffic.setBiome(highwayId);
    traffic.seedInitialTraffic();
  },
  onPlayPurchaseSfx: () => {
    audio.unlock();
    audio.playCoin(settings.sound === 'On');
  },
  onCloseToMenu: showMenu
});

const openGarage = () => {
  audio.unlock();
  input.resetInputs();
  overlayMenu.hidden = true;
  overlayGameOver.hidden = true;
  overlayHighways.hidden = true;
  overlayProg.hidden = true;
  overlaySettings.hidden = true;
  overlayGarage.hidden = false;
  setGameState('garage');
  shop.openGarage();
};

const openHighways = () => {
  audio.unlock();
  input.resetInputs();
  overlayMenu.hidden = true;
  overlayGameOver.hidden = true;
  overlayGarage.hidden = true;
  overlayProg.hidden = true;
  overlaySettings.hidden = true;
  overlayHighways.hidden = false;
  setGameState('highways');
  shop.openHighways();
  captureRealHighwayScreenshots();
};

let snapshotCaptureRunning = false;
/**
 * Captures genuine 16:9 WebGL 3D screenshots for every highway card (cached once per session).
 * Runs smoothly offscreen-style using the main renderer and restores the active preview immediately.
 */
const captureRealHighwayScreenshots = () => {
  if (snapshotCaptureRunning) return;
  const missing = HIGHWAYS.map((h) => h.id).filter((id) => !shop.hasHighwaySnapshot(id));
  if (missing.length === 0) return;

  snapshotCaptureRunning = true;
  const snapCam = new THREE.PerspectiveCamera(56, 16 / 9, 0.25, 220);
  snapCam.position.set(1.2, 4.6, 8.2);
  snapCam.lookAt(0, 2.2, -48);

  const prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  const prevPixelRatio = renderer.getPixelRatio();
  const prevBikeVis = bikeRig.root.visible;

  // Offscreen copy canvas at crisp 16:9 (256x144)
  const copyCanvas = document.createElement('canvas');
  copyCanvas.width = 256;
  copyCanvas.height = 144;
  const copyCtx = copyCanvas.getContext('2d')!;

  bikeRig.root.visible = false;
  renderer.setPixelRatio(1);
  renderer.setSize(256, 144, false);

  for (const id of missing) {
    environment.setHighway(id, settings.timeOfDay, true);
    environment.update(0, 0, 0, settings.timeOfDay);
    traffic.setBiome(id);
    traffic.seedInitialTraffic();
    renderer.render(scene, snapCam);
    copyCtx.drawImage(canvas, 0, 0, 256, 144);
    shop.setHighwaySnapshot(id, copyCanvas.toDataURL('image/jpeg', 0.84));
  }

  // Restore active highway & renderer resolution (shop.renderHighways restores highway & bakes PMREM once)
  renderer.setPixelRatio(prevPixelRatio);
  renderer.setSize(prevSize.x, prevSize.y, false);
  bikeRig.root.visible = prevBikeVis;
  shop.renderHighways();
  snapshotCaptureRunning = false;
};

const openProgression = () => {
  audio.unlock();
  if (gameState === 'playing') pauseGame();
  overlayProg.hidden = false;
  progression.open('daily');
};

const vehicleLabel = (kind: VehicleKind): string => {
  switch (kind) {
    case 'bus':
      return 'a highway bus';
    case 'truck':
      return 'a cargo truck';
    case 'suv':
      return 'an SUV';
    case 'auto':
      return 'an auto-rickshaw';
    case 'taxi':
      return 'a taxi';
    default:
      return 'a car';
  }
};

const cycleCamera = () => {
  const idx = CAMERA_MODES.indexOf(settings.camera);
  settings.camera = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
  saveSettings(settings);
  input.applySettingsUI();
};

const resetRun = () => {
  bike = createInitialBikeState();
  bike.speedKmh = 74;
  bikeRig.resetPose();
  applyEquippedLoadout();
  stats = createInitialStats();
  lastDistanceCoinStep = 0;
  runJumps = 0;
  runMaxSpeed = 0;
  runBestStreak = 0;
  crashTimer = 0;
  crashFx.clear();
  hud.clearBonus();
  traffic.seedInitialTraffic();
};

const startOrResume = () => {
  audio.unlock();
  // Request landscape lock on supported mobile browsers (safely ignored elsewhere)
  try {
    const orient = screen.orientation as unknown as { lock?: (o: string) => Promise<void> };
    orient?.lock?.('landscape').catch(() => {});
  } catch {
    // Unsupported
  }
  if (gameState !== 'paused') {
    resetRun();
  }
  input.resetInputs();
  setGameState('playing');
  overlayMenu.hidden = true;
  overlayGarage.hidden = true;
  overlayHighways.hidden = true;
  overlayProg.hidden = true;
  overlayGameOver.hidden = true;
  overlaySettings.hidden = true;
};

const pauseGame = () => {
  if (gameState !== 'playing') return;
  input.resetInputs();
  setGameState('paused');
  menuBadge.textContent = 'PAUSED';
  menuTitle.textContent = 'PAUSED';
  menuSubtitle.textContent = 'Adjust camera, graphics, or controls in Settings, or jump right back on the highway.';
  btnPlay.textContent = 'Resume Ride';
  updateMenuBank();
  overlayMenu.hidden = false;
};

const togglePause = () => {
  if (gameState === 'playing') pauseGame();
  else if (gameState === 'paused') startOrResume();
};

const openSettings = () => {
  if (gameState === 'playing') pauseGame();
  overlaySettings.hidden = false;
};

const closeSettings = () => {
  overlaySettings.hidden = true;
};

const recordMissionProgress = () => {
  ensureDailyReset(progress);
  const missions = getDailyMissionsForDate(progress.dailyDate);
  for (const m of missions) {
    const prev = progress.missionProgress[m.id] ?? 0;
    if (m.kind === 'distance') progress.missionProgress[m.id] = prev + bike.distanceMeters;
    else if (m.kind === 'near_miss') progress.missionProgress[m.id] = prev + stats.nearMissCount;
    else if (m.kind === 'coins') progress.missionProgress[m.id] = prev + stats.coinsEarned;
    else if (m.kind === 'jumps') progress.missionProgress[m.id] = prev + runJumps;
    else if (m.kind === 'combo') progress.missionProgress[m.id] = Math.max(prev, runBestStreak);
    else if (m.kind === 'high_speed') progress.missionProgress[m.id] = Math.max(prev, runMaxSpeed);
  }
};

const triggerCrash = (kind: VehicleKind, hitX: number) => {
  if (gameState !== 'playing') return;
  input.resetInputs();
  stats.crashVehicleLabel = vehicleLabel(kind);
  crashTimer = 0;
  crashBaseX = bike.x;
  crashTumbleDir = bike.x >= hitX ? 1 : -1;

  setGameState('crashing');
  crashFx.triggerCrash(bike.x, bike.y, -0.4);
  hud.triggerCrashFlash();
  hud.clearBonus();
  audio.playCrash(settings.sound === 'On');

  const finalScore = Math.floor(stats.score);
  stats.isNewBest = finalScore > progress.bestScore;
  if (stats.isNewBest) progress.bestScore = finalScore;
  if (bike.distanceMeters > progress.bestDistance) {
    progress.bestDistance = bike.distanceMeters;
  }

  // Lifetime stats, XP & level-based bike unlocks
  progress.lifetime.totalRides += 1;
  progress.lifetime.totalDistance += bike.distanceMeters;
  progress.lifetime.totalNearMisses += stats.nearMissCount;
  progress.lifetime.totalJumps += runJumps;
  progress.lifetime.maxSpeedKmh = Math.max(progress.lifetime.maxSpeedKmh, runMaxSpeed);
  progress.lifetime.bestStreak = Math.max(progress.lifetime.bestStreak, runBestStreak);

  progress.totalCoins += stats.coinsEarned;
  progress.xp += Math.max(15, Math.floor(finalScore / 8));
  recordMissionProgress();
  saveProgress(progress);
  updateMenuBank();
};

const showGameOver = () => {
  setGameState('gameover');
  goTitle.textContent = stats.isNewBest ? 'NEW BEST!' : 'GAME OVER';
  goReason.textContent = `You crashed into ${stats.crashVehicleLabel} at ${Math.round(bike.speedKmh)} km/h.`;
  goScore.textContent = String(Math.floor(stats.score));
  goBest.textContent = String(progress.bestScore);
  goDist.textContent = `${(bike.distanceMeters / 1000).toFixed(2)} km`;
  goMisses.textContent = String(stats.nearMissCount);
  goCoins.textContent = `+${stats.coinsEarned}`;
  goCoinsBreak.textContent = `${stats.distanceCoins} distance + ${stats.nearMissCoins} near miss`;
  goBankTotal.textContent = String(progress.totalCoins);
  overlayGameOver.hidden = false;
};

const input = new InputController(
  canvas,
  settings,
  {
    onSettingsChanged: (next) => {
      saveSettings(next);
      applyGraphicsPreset(next);
    },
    onTogglePause: togglePause,
    onCycleCamera: cycleCamera,
    onStartOrResume: startOrResume,
    isSettingsOpen: () => !overlaySettings.hidden || !overlayProg.hidden,
    isPlaying: () => gameState === 'playing'
  },
  () => bike.x,
  (x) => Math.max(-ROAD.maxPlayableX, Math.min(ROAD.maxPlayableX, x))
);

// Global menu/UI click audio (excludes gameplay touch control buttons)
document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement | null;
  const btn = target?.closest('button');
  if (!btn || btn.classList.contains('ctrl-btn')) return;
  audio.unlock();
  audio.playClick(settings.sound === 'On');
});

// Wire UI buttons
btnPlay.addEventListener('click', startOrResume);
btnGarageMenu.addEventListener('click', openGarage);
btnHighwaysMenu.addEventListener('click', openHighways);
btnProgMenu.addEventListener('click', openProgression);
btnRestart.addEventListener('click', startOrResume);
btnGarageGo.addEventListener('click', openGarage);
btnHighwaysGo.addEventListener('click', openHighways);
btnPause.addEventListener('click', pauseGame);
btnCam.addEventListener('click', cycleCamera);
btnSettingsMenu.addEventListener('click', openSettings);
btnSettingsHud.addEventListener('click', openSettings);
btnSettingsGo.addEventListener('click', openSettings);
btnSettingsClose.addEventListener('click', closeSettings);
btnSettingsDone.addEventListener('click', closeSettings);

// Fullscreen toggle (shown only where supported by browser)
const fsDoc = document as Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void>;
};
const fsRoot = document.documentElement as HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void>;
};
const isFullscreenSupported = Boolean(
  (document.fullscreenEnabled && fsRoot.requestFullscreen) ||
    (fsDoc.webkitFullscreenEnabled && fsRoot.webkitRequestFullscreen)
);
const isFullscreenActive = () => Boolean(document.fullscreenElement || fsDoc.webkitFullscreenElement);
const syncFullscreenButtons = () => {
  const active = isFullscreenActive();
  for (const btn of [btnFullscreenHud, btnFullscreenMenu]) {
    btn.hidden = !isFullscreenSupported;
    btn.setAttribute('aria-pressed', String(active));
    btn.title = active ? 'Exit fullscreen' : 'Fullscreen';
  }
};
const toggleFullscreen = () => {
  if (!isFullscreenSupported) return;
  try {
    if (isFullscreenActive()) {
      if (document.exitFullscreen) void document.exitFullscreen();
      else void fsDoc.webkitExitFullscreen?.();
    } else {
      if (fsRoot.requestFullscreen) void fsRoot.requestFullscreen().catch(() => {});
      else void fsRoot.webkitRequestFullscreen?.();
    }
  } catch {
    // Ignore fullscreen rejections
  }
};
btnFullscreenHud.addEventListener('click', toggleFullscreen);
btnFullscreenMenu.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', syncFullscreenButtons);
document.addEventListener('webkitfullscreenchange', syncFullscreenButtons);
syncFullscreenButtons();

// Portrait check for phones & tablets: show "Rotate your phone" and auto-pause active ride
const checkOrientationGuard = () => {
  const isPortrait = window.innerHeight > window.innerWidth;
  const isPhoneOrTablet = window.innerWidth <= 1100 || window.matchMedia?.('(pointer: coarse)').matches;
  const shouldBlock = isPortrait && isPhoneOrTablet;
  document.body.classList.toggle('is-portrait', shouldBlock);
  if (shouldBlock && gameState === 'playing') {
    pauseGame();
  }
};
window.addEventListener('orientationchange', () => setTimeout(checkOrientationGuard, 80));

// Prevent accidental page pinch-zoom & background rubber-band scrolling on mobile browsers
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener(
  'touchmove',
  (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('.prog-body, .settings-list, .drawer-card, .menu-card, .gameover-card, .sheet-card')) {
      return;
    }
    e.preventDefault();
  },
  { passive: false }
);

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyR' && gameState === 'gameover' && overlaySettings.hidden && overlayProg.hidden) {
    startOrResume();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && gameState === 'playing') {
    pauseGame();
  }
});

const handleResize = () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(1, height);
  camera.updateProjectionMatrix();
  hud.resize(width, height);
  checkOrientationGuard();
  refreshAllScrollFades();
};

// Dynamic soft bottom fade on every scrollable panel whenever more content exists below
const scrollFadeEls = Array.from(
  document.querySelectorAll<HTMLElement>('.prog-body, .settings-list, .drawer-card, .menu-card, .gameover-card')
);
const updateScrollFade = (el: HTMLElement) => {
  const hasMore = el.scrollHeight - el.scrollTop - el.clientHeight > 6;
  el.classList.toggle('has-scroll-more', hasMore);
};
const refreshAllScrollFades = () => {
  requestAnimationFrame(() => scrollFadeEls.forEach(updateScrollFade));
};
const scrollObs = new MutationObserver(refreshAllScrollFades);
for (const el of scrollFadeEls) {
  el.addEventListener('scroll', () => updateScrollFade(el), { passive: true });
  scrollObs.observe(el, { childList: true, subtree: false });
}
document.addEventListener('click', refreshAllScrollFades);

window.addEventListener('resize', handleResize);
handleResize();

traffic.seedInitialTraffic();
bikeRig.update(bike, 0);

// Main animation loop with clamped delta time
let lastTime = performance.now();
const loop = (now: number) => {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  const timeSec = now / 1000;

  if (gameState === 'playing') {
    const prevDist = bike.distanceMeters;
    const events = stepBikePhysics(bike, input.state, settings, dt, cachedTuning);
    const deltaMeters = bike.distanceMeters - prevDist;

    if (bike.speedKmh > runMaxSpeed) runMaxSpeed = bike.speedKmh;

    environment.update(deltaMeters, bike.x, dt, settings.timeOfDay);
    if (events.jumped) {
      runJumps += 1;
      audio.playJump(settings.sound === 'On');
    }
    if (events.landedStrength > 0.12) audio.playLand(events.landedStrength, settings.sound === 'On');

    stats.score += deltaMeters * (bike.isBoosting ? 1.45 : 1.0);

    // Distance coins: +5 coins every 100 meters ridden
    const coinStep = Math.floor(bike.distanceMeters / 100);
    if (coinStep > lastDistanceCoinStep) {
      const gainedSteps = coinStep - lastDistanceCoinStep;
      const gainedCoins = gainedSteps * 5;
      lastDistanceCoinStep = coinStep;
      stats.distanceCoins += gainedCoins;
      stats.coinsEarned += gainedCoins;
      stats.score += gainedSteps * 20;
      audio.playCoin(settings.sound === 'On');
      hud.showBonus(`+${gainedCoins} COINS · ${coinStep * 100}m`, 0.95);
    }

    if (stats.streakTimer > 0) {
      stats.streakTimer = Math.max(0, stats.streakTimer - dt);
      if (stats.streakTimer === 0) stats.streak = 0;
    }

    const trafficRes = traffic.update(
      dt,
      bike.speedKmh,
      bike.x,
      bike.y,
      bike.distanceMeters,
      timeSec,
      true
    );

    if (trafficRes.nearMisses.length > 0) {
      for (const nm of trafficRes.nearMisses) {
        stats.nearMissCount += 1;
        stats.streak = Math.min(5, stats.streak + 1);
        stats.streakTimer = 4.2;
        if (stats.streak > runBestStreak) runBestStreak = stats.streak;

        const isRazorClose = nm.gap < 0.45;
        const baseCoins = isRazorClose ? 15 : 10;
        const bonusCoins = baseCoins + (stats.streak - 1) * 5;
        stats.nearMissCoins += bonusCoins;
        stats.coinsEarned += bonusCoins;
        stats.score += bonusCoins * 10 * stats.streak;

        bike.nitro = Math.min(100, bike.nitro + 12);
        audio.playNearMiss(stats.streak, settings.sound === 'On');
        const label = isRazorClose ? 'RAZOR PASS' : 'NEAR MISS';
        const streakSuffix = stats.streak > 1 ? ` x${stats.streak}` : '';
        hud.showBonus(`${label}${streakSuffix}  +${bonusCoins} COINS`, 1.25);
      }
    }

    if (trafficRes.collidedVehicle) {
      triggerCrash(trafficRes.collidedVehicle.kind, trafficRes.collidedVehicle.x);
    } else {
      bikeRig.update(bike, timeSec);
    }
  } else if (gameState === 'crashing') {
    crashTimer += dt;
    const coastFactor = Math.max(0, 1 - crashTimer * 1.15);
    environment.update((bike.speedKmh / 3.6) * coastFactor * dt * 0.45, bike.x, dt, settings.timeOfDay);
    traffic.update(dt * 0.45, bike.speedKmh * coastFactor * 0.4, bike.x, bike.y, bike.distanceMeters, timeSec, false);
    bikeRig.setCrashPose(crashTimer, crashTumbleDir, crashBaseX);
    if (crashTimer >= 1.15) {
      showGameOver();
    }
  } else if (gameState === 'gameover') {
    environment.update(0, bike.x, dt, settings.timeOfDay);
    traffic.update(dt * 0.2, 0, bike.x, bike.y, bike.distanceMeters, timeSec, false);
  } else if (gameState === 'garage') {
    garageSpinAngle += dt * 0.65;
    environment.update(2 * dt, bike.x, dt, settings.timeOfDay);
    bikeRig.setShowcasePose(bike.x, garageSpinAngle);
  } else if (gameState === 'highways') {
    environment.update(22 * dt, 0, dt, settings.timeOfDay);
    traffic.update(dt, 38, 99, 0, 0, timeSec, false);
    bikeRig.setShowcasePose(1.55, 0);
  } else if (gameState === 'menu') {
    environment.update(10 * dt, bike.x, dt, settings.timeOfDay);
    bike.wheelRotation += 14 * dt;
    traffic.update(dt, 45, 99, 0, 0, timeSec, false);
    bikeRig.update(bike, timeSec);
  }

  crashFx.update(dt);
  cameraRig.update(camera, bike, bikeRig, settings.camera, gameState, timeSec, dt, settings.cameraShake, crashTimer);
  audio.update(gameState, bike, settings.sound === 'On', settings.music === 'On', input.state.horn);
  hud.update(bike, stats, settings.camera, gameState, rawDt > 0 ? rawDt : dt);

  renderer.render(scene, camera);
  requestAnimationFrame(loop);
};

requestAnimationFrame(loop);
