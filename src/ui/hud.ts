import type { BikePhysicsState, CameraMode, GameState, RunStats } from '../types';

/**
 * Updates HUD readouts and draws lightweight batched radial speed lines
 * plus crash impact flash on a low-DPR overlay canvas to preserve 50-60 FPS.
 */
export class HudController {
  private readonly coinsEl = document.getElementById('hud-coins')!;
  private readonly scoreEl = document.getElementById('hud-score')!;
  private readonly speedEl = document.getElementById('hud-speed')!;
  private readonly gearEl = document.getElementById('hud-gear')!;
  private readonly distEl = document.getElementById('hud-dist')!;
  private readonly fpsEl = document.getElementById('hud-fps')!;
  private readonly camNameEl = document.getElementById('hud-cam-name')!;
  private readonly rpmBarEl = document.getElementById('bar-rpm')!;
  private readonly nitroBarEl = document.getElementById('bar-nitro')!;
  private readonly toastEl = document.getElementById('status-toast')!;
  private readonly bonusPopEl = document.getElementById('bonus-pop')!;
  private readonly fxCanvas = document.getElementById('speed-fx') as HTMLCanvasElement;
  private readonly fxCtx = this.fxCanvas.getContext('2d')!;

  private fpsFrames = 0;
  private fpsAccum = 0;
  private fxWidth = 1;
  private fxHeight = 1;
  private bonusTimer = 0;
  private crashFlash = 0;
  private fxDirty = false;
  private speedLinesEnabled = true;

  // Track last rendered values so we skip redundant DOM writes
  private lastCoins = -1;
  private lastScore = -1;
  private lastSpeed = -1;
  private lastGear = -1;
  private lastDistStr = '';
  private lastCam = '';
  private lastRpmPct = -1;
  private lastNitroPct = -1;
  private lastToast = '';

  private readonly lines = Array.from({ length: 20 }, (_, i) => ({
    angle: (i / 20) * Math.PI * 2 + (Math.random() - 0.5) * 0.14,
    phase: Math.random(),
    speed: 0.9 + Math.random() * 1.1
  }));

  public setSpeedLinesEnabled(enabled: boolean): void {
    this.speedLinesEnabled = enabled;
    if (!enabled && this.fxDirty) {
      this.fxCtx.clearRect(0, 0, this.fxWidth, this.fxHeight);
      this.fxDirty = false;
    }
  }

  public resize(width: number, height: number): void {
    // Cap 2D FX overlay at DPR 1.0 for minimal fillrate overhead
    this.fxWidth = Math.max(1, width);
    this.fxHeight = Math.max(1, height);
    this.fxCanvas.width = Math.round(this.fxWidth);
    this.fxCanvas.height = Math.round(this.fxHeight);
    this.fxCtx.setTransform(1, 0, 0, 1, 0, 0);
  }

  public showBonus(text: string, duration = 1.15): void {
    this.bonusPopEl.textContent = text;
    this.bonusPopEl.classList.add('show');
    this.bonusTimer = duration;
  }

  public clearBonus(): void {
    this.bonusTimer = 0;
    this.bonusPopEl.classList.remove('show');
  }

  public triggerCrashFlash(): void {
    this.crashFlash = 1.0;
  }

  public update(bike: BikePhysicsState, stats: RunStats, cameraMode: CameraMode, state: GameState, dt: number): void {
    if (stats.coinsEarned !== this.lastCoins) {
      this.lastCoins = stats.coinsEarned;
      this.coinsEl.textContent = String(stats.coinsEarned);
    }
    const sc = Math.floor(stats.score);
    if (sc !== this.lastScore) {
      this.lastScore = sc;
      this.scoreEl.textContent = String(sc);
    }
    const spd = Math.round(state === 'menu' || state === 'gameover' ? 0 : bike.speedKmh);
    if (spd !== this.lastSpeed) {
      this.lastSpeed = spd;
      this.speedEl.textContent = String(spd);
    }
    if (bike.gear !== this.lastGear) {
      this.lastGear = bike.gear;
      this.gearEl.textContent = String(bike.gear);
    }
    const distStr = (bike.distanceMeters / 1000).toFixed(2);
    if (distStr !== this.lastDistStr) {
      this.lastDistStr = distStr;
      this.distEl.innerHTML = `${distStr}<small>km</small>`;
    }
    if (cameraMode !== this.lastCam) {
      this.lastCam = cameraMode;
      this.camNameEl.textContent = cameraMode;
    }
    const rpmPct = Math.round(bike.rpmNormalized * 100);
    if (rpmPct !== this.lastRpmPct) {
      this.lastRpmPct = rpmPct;
      this.rpmBarEl.style.width = `${rpmPct}%`;
    }
    const nitroPct = Math.round(bike.nitro);
    if (nitroPct !== this.lastNitroPct) {
      this.lastNitroPct = nitroPct;
      this.nitroBarEl.style.width = `${nitroPct}%`;
    }

    const toast = state === 'playing' ? bike.statusText : '';
    if (toast !== this.lastToast) {
      this.lastToast = toast;
      if (toast) {
        this.toastEl.textContent = toast;
        this.toastEl.classList.add('show');
      } else {
        this.toastEl.classList.remove('show');
      }
    }

    if (this.bonusTimer > 0) {
      this.bonusTimer = Math.max(0, this.bonusTimer - dt);
      if (this.bonusTimer === 0) {
        this.bonusPopEl.classList.remove('show');
      }
    }

    if (this.crashFlash > 0) {
      this.crashFlash = Math.max(0, this.crashFlash - dt * 1.9);
    }

    // Smooth FPS counter
    this.fpsFrames += 1;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.45) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsEl.textContent = String(fps);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    this.drawSpeedLines(bike, state, dt);
  }

  private drawSpeedLines(bike: BikePhysicsState, state: GameState, dt: number): void {
    const showFlash = this.crashFlash > 0.01;
    const speedIntensity = state === 'playing' && this.speedLinesEnabled ? Math.max(0, (bike.speedKmh - 155) / 145) : 0;
    const intensity = Math.min(1, speedIntensity + (state === 'playing' && this.speedLinesEnabled && bike.isBoosting ? 0.35 : 0));

    if (!showFlash && intensity <= 0.02) {
      if (this.fxDirty) {
        this.fxCtx.clearRect(0, 0, this.fxWidth, this.fxHeight);
        this.fxDirty = false;
      }
      return;
    }

    const ctx = this.fxCtx;
    const w = this.fxWidth;
    const h = this.fxHeight;
    ctx.clearRect(0, 0, w, h);
    this.fxDirty = true;

    if (showFlash) {
      ctx.fillStyle = `rgba(255, 35, 45, ${(this.crashFlash * 0.42).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    if (intensity <= 0.02) return;

    const cx = w * 0.5;
    const cy = h * 0.46;
    const maxR = Math.hypot(cx, cy);

    // Single batched path for all speed streaks (1 stroke call instead of 28!)
    ctx.lineCap = 'round';
    ctx.lineWidth = bike.isBoosting ? 2.1 : 1.5;
    ctx.strokeStyle = bike.isBoosting
      ? `rgba(140, 232, 255, ${(intensity * 0.42).toFixed(3)})`
      : `rgba(255, 250, 235, ${(intensity * 0.28).toFixed(3)})`;
    ctx.beginPath();
    for (const line of this.lines) {
      line.phase = (line.phase + dt * line.speed * (1.1 + intensity * 1.4)) % 1;
      const inner = maxR * (0.5 + line.phase * 0.34);
      const outer = inner + maxR * (0.1 + intensity * 0.13);
      const cos = Math.cos(line.angle);
      const sin = Math.sin(line.angle);
      ctx.moveTo(cx + cos * inner, cy + sin * inner);
      ctx.lineTo(cx + cos * outer, cy + sin * outer);
    }
    ctx.stroke();
  }
}
