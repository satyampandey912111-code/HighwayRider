import { CAMERA_MODES, type GameSettings, type InputState } from '../types';

export interface ControlsCallbacks {
  onSettingsChanged: (settings: GameSettings) => void;
  onTogglePause: () => void;
  onCycleCamera: () => void;
  onStartOrResume: () => void;
  isSettingsOpen: () => boolean;
  isPlaying: () => boolean;
}

export class InputController {
  public readonly state: InputState = {
    left: false,
    right: false,
    gas: false,
    brake: false,
    nitro: false,
    horn: false,
    jumpQueued: false,
    wheelTurn: 0,
    tiltTurn: 0,
    swipeActive: false,
    swipeTargetX: 1.55,
    touchGasHold: false
  };

  private readonly wheelEl: HTMLElement;
  private readonly wheelRingEl: HTMLElement;
  private readonly steerButtonsEl: HTMLElement;
  private readonly swipeHintEl: HTMLElement;
  private readonly controlsEl: HTMLElement;
  private readonly settingsListEl: HTMLElement;

  private activeSwipeId: number | null = null;
  private swipeLastX = 0;
  private swipeStartY = 0;
  private swipeJumped = false;
  private activeWheelId: number | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly settings: GameSettings,
    private readonly callbacks: ControlsCallbacks,
    private readonly getBikeX: () => number,
    private readonly clampX: (x: number) => number
  ) {
    this.wheelEl = document.getElementById('steer-wheel')!;
    this.wheelRingEl = this.wheelEl.querySelector('.wheel-ring')!;
    this.steerButtonsEl = document.getElementById('steer-buttons')!;
    this.swipeHintEl = document.getElementById('swipe-hint')!;
    this.controlsEl = document.getElementById('controls')!;
    this.settingsListEl = document.getElementById('settings-list')!;

    this.bindTouchButtons();
    this.bindSteeringWheel();
    this.bindCanvasSwipe();
    this.bindDeviceTilt();
    this.bindKeyboard();
    this.applySettingsUI();
  }

  public resetInputs(): void {
    this.state.left = false;
    this.state.right = false;
    this.state.gas = false;
    this.state.brake = false;
    this.state.nitro = false;
    this.state.horn = false;
    this.state.jumpQueued = false;
    this.state.wheelTurn = 0;
    this.state.tiltTurn = 0;
    this.state.swipeActive = false;
    this.state.touchGasHold = false;
    this.touchPointers.forEach((set) => set.clear());
    this.setWheelVisual(0);
    document.querySelectorAll<HTMLElement>('.ctrl-btn.active').forEach((el) => el.classList.remove('active'));
  }

  public applySettingsUI(): void {
    this.steerButtonsEl.style.display = this.settings.steer === 'Buttons' ? 'flex' : 'none';
    this.wheelEl.style.display = this.settings.steer === 'Steering wheel' ? 'grid' : 'none';
    if (this.settings.steer === 'Swipe') {
      this.swipeHintEl.textContent = 'Drag to steer · Swipe up to jump';
      this.swipeHintEl.style.display = 'block';
    } else if (this.settings.steer === 'Tilt') {
      this.swipeHintEl.textContent = 'Tilt device left/right · Swipe up to jump';
      this.swipeHintEl.style.display = 'block';
    } else {
      this.swipeHintEl.style.display = 'none';
    }
    this.controlsEl.classList.toggle('swap', this.settings.side === 'Right');
    this.renderSettingsRows();
  }

  private renderSettingsRows(): void {
    this.settingsListEl.textContent = '';

    const items: Array<{ key: keyof GameSettings; label: string; values: readonly string[] }> = [
      { key: 'steer', label: 'Steering Mode', values: ['Buttons', 'Steering wheel', 'Swipe', 'Tilt'] },
      { key: 'speed', label: 'Throttle Mode', values: ['Auto', 'Manual'] },
      { key: 'sens', label: 'Steering Sensitivity', values: ['Low', 'Normal', 'High'] },
      { key: 'side', label: 'Steering Side', values: ['Left', 'Right'] },
      { key: 'camera', label: 'Camera View', values: CAMERA_MODES },
      { key: 'graphics', label: 'Graphics Quality', values: ['Low', 'Medium', 'High'] },
      { key: 'cameraShake', label: 'Camera shake', values: ['Off', 'Low'] },
      { key: 'timeOfDay', label: 'Day-Night Cycle', values: ['Auto', 'Day', 'Sunset', 'Night'] },
      { key: 'sound', label: 'Sound', values: ['On', 'Off'] },
      { key: 'music', label: 'Music', values: ['On', 'Off'] }
    ];

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'setting-row';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = item.label;

      const valSpan = document.createElement('span');
      valSpan.className = 'setting-val';
      valSpan.textContent = `${this.settings[item.key]} ↻`;

      btn.append(nameSpan, valSpan);
      btn.addEventListener('click', () => {
        const current = this.settings[item.key];
        const idx = item.values.indexOf(current);
        const next = item.values[(idx + 1) % item.values.length];
        (this.settings as unknown as Record<string, string>)[item.key] = next;
        if (item.key === 'steer' && next === 'Tilt') {
          this.requestTiltPermission();
        }
        this.applySettingsUI();
        this.callbacks.onSettingsChanged(this.settings);
      });

      this.settingsListEl.appendChild(btn);
    }
  }

  private readonly touchPointers = new Map<string, Set<number>>();

  private bindTouchButtons(): void {
    const buttons = document.querySelectorAll<HTMLButtonElement>('#controls [data-input]');
    buttons.forEach((btn) => {
      const key = btn.dataset.input as 'left' | 'right' | 'gas' | 'brake' | 'nitro' | 'horn' | 'jump';
      const activeSet = new Set<number>();
      this.touchPointers.set(key, activeSet);

      const press = (e: PointerEvent) => {
        e.preventDefault();
        activeSet.add(e.pointerId);
        btn.classList.add('active');
        if (key === 'jump') {
          this.state.jumpQueued = true;
        } else {
          this.state[key] = true;
        }
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      };

      const release = (e: PointerEvent) => {
        activeSet.delete(e.pointerId);
        if (activeSet.size === 0) {
          btn.classList.remove('active');
          if (key !== 'jump') {
            this.state[key] = false;
          }
        }
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  private setWheelVisual(value: number): void {
    this.state.wheelTurn = value;
    this.wheelRingEl.style.transform = `rotate(${(value * 95).toFixed(1)}deg)`;
    this.wheelEl.setAttribute('aria-valuenow', String(Math.round(value * 100)));
  }

  private bindSteeringWheel(): void {
    const updateFromPointer = (clientX: number) => {
      const rect = this.wheelEl.getBoundingClientRect();
      const centerX = rect.left + rect.width * 0.5;
      const radius = Math.max(40, rect.width * 0.48);
      const val = Math.max(-1, Math.min(1, (clientX - centerX) / radius));
      this.setWheelVisual(val);
    };

    this.wheelEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.activeWheelId = e.pointerId;
      this.wheelEl.setPointerCapture(e.pointerId);
      updateFromPointer(e.clientX);
    });

    this.wheelEl.addEventListener('pointermove', (e) => {
      if (this.activeWheelId !== e.pointerId) return;
      updateFromPointer(e.clientX);
    });

    const release = (e: PointerEvent) => {
      if (this.activeWheelId !== e.pointerId) return;
      this.activeWheelId = null;
      this.setWheelVisual(0);
    };

    this.wheelEl.addEventListener('pointerup', release);
    this.wheelEl.addEventListener('pointercancel', release);
  }

  private bindCanvasSwipe(): void {
    const sensFactor = () => (this.settings.sens === 'Low' ? 0.022 : this.settings.sens === 'High' ? 0.044 : 0.032);

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.callbacks.isPlaying()) return;
      this.activeSwipeId = e.pointerId;
      this.swipeLastX = e.clientX;
      this.swipeStartY = e.clientY;
      this.swipeJumped = false;
      this.state.swipeTargetX = this.getBikeX();
      this.state.swipeActive = true;
      if (this.settings.speed === 'Manual') {
        this.state.touchGasHold = true;
      }
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.activeSwipeId !== e.pointerId) return;
      if (this.settings.steer === 'Swipe') {
        const dx = e.clientX - this.swipeLastX;
        this.state.swipeTargetX = this.clampX(this.state.swipeTargetX + dx * sensFactor());
      }
      if (!this.swipeJumped && this.swipeStartY - e.clientY > 42) {
        this.state.jumpQueued = true;
        this.swipeJumped = true;
      }
      this.swipeLastX = e.clientX;
    });

    const release = (e: PointerEvent) => {
      if (this.activeSwipeId !== e.pointerId) return;
      this.activeSwipeId = null;
      this.state.swipeActive = false;
      this.state.touchGasHold = false;
    };

    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
  }

  private requestTiltPermission(): void {
    const orientEvent = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof orientEvent?.requestPermission === 'function') {
      orientEvent.requestPermission().catch(() => {
        // User denied or unsupported — keep tiltTurn at 0 safely
      });
    }
  }

  private bindDeviceTilt(): void {
    window.addEventListener('deviceorientation', (e) => {
      if (this.settings.steer !== 'Tilt' || e.gamma === null) return;
      // Deadzone of 2.5 deg prevents drift; full lock around 24 deg
      const raw = e.gamma;
      const dead = 2.5;
      let norm = 0;
      if (Math.abs(raw) > dead) {
        const sign = raw > 0 ? 1 : -1;
        norm = sign * Math.min(1, (Math.abs(raw) - dead) / 21.5);
      }
      // Low-pass filter for silky mobile steering
      this.state.tiltTurn += (norm - this.state.tiltTurn) * 0.25;
    });
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      const code = e.code;

      if (code === 'Enter' && !this.callbacks.isPlaying() && !this.callbacks.isSettingsOpen()) {
        e.preventDefault();
        this.callbacks.onStartOrResume();
        return;
      }

      if (code === 'KeyP' || code === 'Escape') {
        if (!this.callbacks.isSettingsOpen()) {
          this.callbacks.onTogglePause();
        }
        return;
      }

      if (code === 'KeyC' && this.callbacks.isPlaying()) {
        this.callbacks.onCycleCamera();
        return;
      }

      if (!this.callbacks.isPlaying()) return;

      switch (code) {
        case 'ArrowLeft':
        case 'KeyA':
          e.preventDefault();
          this.state.left = true;
          break;
        case 'ArrowRight':
        case 'KeyD':
          e.preventDefault();
          this.state.right = true;
          break;
        case 'ArrowUp':
        case 'KeyW':
          e.preventDefault();
          this.state.gas = true;
          break;
        case 'ArrowDown':
        case 'KeyS':
          e.preventDefault();
          this.state.brake = true;
          break;
        case 'Space':
          e.preventDefault();
          this.state.nitro = true;
          break;
        case 'KeyH':
          e.preventDefault();
          this.state.horn = true;
          break;
        case 'KeyJ':
        case 'KeyE':
          e.preventDefault();
          if (!e.repeat) this.state.jumpQueued = true;
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          this.state.left = false;
          break;
        case 'ArrowRight':
        case 'KeyD':
          this.state.right = false;
          break;
        case 'ArrowUp':
        case 'KeyW':
          this.state.gas = false;
          break;
        case 'ArrowDown':
        case 'KeyS':
          this.state.brake = false;
          break;
        case 'Space':
          this.state.nitro = false;
          break;
        case 'KeyH':
          this.state.horn = false;
          break;
      }
    });
  }
}
