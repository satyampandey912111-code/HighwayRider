import type { BikePhysicsState, GameState } from './types';

// Warm cruising synth progression (Fmaj7 -> Em7 -> Dm7 -> Cmaj7) in Hz
const MUSIC_CHORDS: readonly number[][] = [
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [164.81, 196.0, 246.94, 293.66], // Em7
  [146.83, 174.61, 220.0, 261.63], // Dm7
  [130.81, 164.81, 196.0, 246.94] // Cmaj7
];
const MUSIC_ARP_PATTERN = [0, 2, 1, 3, 2, 1, 3, 2];

/**
 * Procedural Web Audio synthesizer (100% generated, zero external licensed audio):
 * - Layered bike engine pitch/harmonics rising smoothly with speed & RPM
 * - Wind rush & nitro jet roar + subtle turbine whine
 * - Dual-tone realistic motorcycle horn (hold H or touch Horn button)
 * - Crash, coin pickup, gear shift, jump, landing, near-miss & menu click cues
 * - Separate Music bus with light cruising synth-pop background loop
 */
export class EngineAudio {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscHarm: OscillatorNode | null = null;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;
  private nitroToneGain: GainNode | null = null;
  private nitroToneOsc: OscillatorNode | null = null;

  private hornGain: GainNode | null = null;
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;

  private unlocked = false;
  private lastGear = 1;
  private musicStep = 0;
  private nextMusicTime = 0;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0.28;
      master.connect(ctx.destination);

      // Separate buses so Sound and Music toggles work independently
      const sfxGain = ctx.createGain();
      sfxGain.gain.value = 1.0;
      sfxGain.connect(master);
      this.sfxGain = sfxGain;

      const musicGain = ctx.createGain();
      musicGain.gain.value = 0.0;
      musicGain.connect(master);
      this.musicGain = musicGain;

      // Layered engine harmonic stack (primary saw + sub triangle + upper harmonic)
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineFilter.Q.value = 3.0;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;

      const oscPrimary = ctx.createOscillator();
      oscPrimary.type = 'sawtooth';
      oscPrimary.frequency.value = 68;

      const oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.value = 34;

      const oscHarm = ctx.createOscillator();
      oscHarm.type = 'sawtooth';
      oscHarm.frequency.value = 136;
      const harmGain = ctx.createGain();
      harmGain.gain.value = 0.22;

      oscPrimary.connect(engineFilter);
      oscSub.connect(engineFilter);
      oscHarm.connect(harmGain).connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(sfxGain);

      oscPrimary.start();
      oscSub.start();
      oscHarm.start();

      // Reusable noise buffer for wind, nitro, crash & light hi-hat
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = noiseBuffer;

      // Wind rush noise
      const windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 400;
      windFilter.Q.value = 0.7;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter).connect(windGain).connect(sfxGain);
      windSource.start();

      // Nitro jet roar + rising turbine whine
      const nitroSource = ctx.createBufferSource();
      nitroSource.buffer = noiseBuffer;
      nitroSource.loop = true;
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 1150;
      nitroFilter.Q.value = 1.1;
      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0;
      nitroSource.connect(nitroFilter).connect(nitroGain).connect(sfxGain);
      nitroSource.start();

      const nitroToneOsc = ctx.createOscillator();
      nitroToneOsc.type = 'sawtooth';
      nitroToneOsc.frequency.value = 260;
      const nitroToneFilter = ctx.createBiquadFilter();
      nitroToneFilter.type = 'bandpass';
      nitroToneFilter.frequency.value = 780;
      nitroToneFilter.Q.value = 2.0;
      const nitroToneGain = ctx.createGain();
      nitroToneGain.gain.value = 0;
      nitroToneOsc.connect(nitroToneFilter).connect(nitroToneGain).connect(sfxGain);
      nitroToneOsc.start();

      // Dual-tone motorcycle horn (420 Hz + 525 Hz minor/major punch)
      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'bandpass';
      hornFilter.frequency.value = 1100;
      hornFilter.Q.value = 0.85;
      const hornGain = ctx.createGain();
      hornGain.gain.value = 0;

      const hornOscA = ctx.createOscillator();
      hornOscA.type = 'sawtooth';
      hornOscA.frequency.value = 420;
      const hornOscB = ctx.createOscillator();
      hornOscB.type = 'square';
      hornOscB.frequency.value = 525;
      const hornMixB = ctx.createGain();
      hornMixB.gain.value = 0.55;

      hornOscA.connect(hornFilter);
      hornOscB.connect(hornMixB).connect(hornFilter);
      hornFilter.connect(hornGain).connect(sfxGain);
      hornOscA.start();
      hornOscB.start();

      this.engineFilter = engineFilter;
      this.engineGain = engineGain;
      this.oscPrimary = oscPrimary;
      this.oscSub = oscSub;
      this.oscHarm = oscHarm;
      this.windGain = windGain;
      this.windFilter = windFilter;
      this.nitroGain = nitroGain;
      this.nitroToneGain = nitroToneGain;
      this.nitroToneOsc = nitroToneOsc;
      this.hornGain = hornGain;
      this.hornOscA = hornOscA;
      this.hornOscB = hornOscB;
      this.nextMusicTime = ctx.currentTime + 0.08;
      this.unlocked = true;
    } catch {
      // Audio unavailable
    }
  }

  update(
    state: GameState,
    bike: BikePhysicsState,
    soundEnabled: boolean,
    musicEnabled = true,
    hornPressed = false
  ): void {
    if (
      !this.ctx ||
      !this.engineGain ||
      !this.oscPrimary ||
      !this.oscSub ||
      !this.oscHarm ||
      !this.engineFilter ||
      !this.windGain ||
      !this.windFilter ||
      !this.nitroGain ||
      !this.nitroToneGain ||
      !this.nitroToneOsc ||
      !this.hornGain ||
      !this.hornOscA ||
      !this.hornOscB
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const isPlaying = state === 'playing';
    const sfxActive = soundEnabled && isPlaying;

    // Update light background music independently of Sound toggle
    this.updateMusic(state, musicEnabled, now);

    // Horn active only when Sound is On and player holds Horn during gameplay
    const hornOn = sfxActive && hornPressed;
    this.hornGain.gain.setTargetAtTime(hornOn ? 0.24 : 0, now, hornOn ? 0.014 : 0.025);
    if (hornOn) {
      this.hornOscA.frequency.setTargetAtTime(420, now, 0.01);
      this.hornOscB.frequency.setTargetAtTime(525, now, 0.01);
    }

    if (!sfxActive) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroToneGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    // Engine pitch rises steadily with BOTH road speed and RPM so acceleration feels alive
    const speedRatio = Math.min(1.25, bike.speedKmh / 290);
    const baseFreq = 54 + speedRatio * 108 + bike.rpmNormalized * 96 + (bike.isBoosting ? 28 : 0);
    if (bike.gear > this.lastGear && bike.speedKmh > 50) {
      this.playGearShift(soundEnabled);
    }
    this.lastGear = bike.gear;
    this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
    this.oscHarm.frequency.setTargetAtTime(baseFreq * 2.0, now, 0.04);

    const cutoff = 280 + speedRatio * 680 + bike.rpmNormalized * 760 + (bike.isBoosting ? 560 : 0);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.05);

    const vol = bike.isBraking ? 0.065 : 0.095 + Math.min(1, speedRatio) * 0.04 + bike.rpmNormalized * 0.045;
    this.engineGain.gain.setTargetAtTime(vol, now, 0.05);

    const clampedSpeed = Math.min(1, speedRatio);
    this.windFilter.frequency.setTargetAtTime(320 + clampedSpeed * 1450, now, 0.08);
    this.windGain.gain.setTargetAtTime(clampedSpeed * clampedSpeed * 0.14, now, 0.08);

    this.nitroGain.gain.setTargetAtTime(bike.isBoosting ? 0.19 : 0, now, 0.05);
    this.nitroToneGain.gain.setTargetAtTime(bike.isBoosting ? 0.07 : 0, now, 0.05);
    this.nitroToneOsc.frequency.setTargetAtTime(bike.isBoosting ? 260 + clampedSpeed * 280 : 220, now, 0.08);
  }

  private updateMusic(state: GameState, enabled: boolean, now: number): void {
    if (!this.ctx || !this.musicGain) return;

    if (!enabled || this.ctx.state !== 'running') {
      this.musicGain.gain.setTargetAtTime(0, now, 0.12);
      this.nextMusicTime = now + 0.1;
      return;
    }

    // Slightly softer during crash/gameover/pause so cues stay crisp
    const targetVol = state === 'playing' ? 0.17 : state === 'crashing' || state === 'gameover' ? 0.07 : 0.12;
    this.musicGain.gain.setTargetAtTime(targetVol, now, 0.18);

    // Light 112 BPM 8th-note groove scheduler (looks ahead 0.22s for jitter-free timing)
    const stepDur = 60 / 112 / 2;
    if (this.nextMusicTime < now - 0.15) {
      this.nextMusicTime = now + 0.04;
    }

    while (this.nextMusicTime < now + 0.22) {
      const t = this.nextMusicTime;
      const bar = Math.floor(this.musicStep / 8) % MUSIC_CHORDS.length;
      const beatInBar = this.musicStep % 8;
      const chord = MUSIC_CHORDS[bar];

      // Soft warm pad chord at the start of each bar
      if (beatInBar === 0) {
        for (const freq of chord) {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.085, t + 0.16);
          g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 7.8);
          osc.connect(g).connect(this.musicGain);
          osc.start(t);
          osc.stop(t + stepDur * 8.0);
        }
      }

      // Gentle cruising bass pulse on quarter beats
      if (beatInBar % 2 === 0) {
        const bass = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        bass.type = 'triangle';
        bass.frequency.setValueAtTime(chord[0] * 0.5, t);
        bg.gain.setValueAtTime(0.18, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.65);
        bass.connect(bg).connect(this.musicGain);
        bass.start(t);
        bass.stop(t + stepDur * 1.75);
      }

      // Light melodic pluck arpeggio
      const arpFreq = chord[MUSIC_ARP_PATTERN[beatInBar]] * 2;
      const arp = this.ctx.createOscillator();
      const ag = this.ctx.createGain();
      arp.type = 'triangle';
      arp.frequency.setValueAtTime(arpFreq, t);
      ag.gain.setValueAtTime(0.055, t);
      ag.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.92);
      arp.connect(ag).connect(this.musicGain);
      arp.start(t);
      arp.stop(t + stepDur * 0.96);

      // Subtle off-beat hi-hat tick while riding
      if (state === 'playing' && beatInBar % 2 === 1 && this.noiseBuffer) {
        const hat = this.ctx.createBufferSource();
        hat.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(6500, t);
        const hg = this.ctx.createGain();
        hg.gain.setValueAtTime(0.032, t);
        hg.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
        hat.connect(hp).connect(hg).connect(this.musicGain);
        hat.start(t);
        hat.stop(t + 0.055);
      }

      this.musicStep = (this.musicStep + 1) % (MUSIC_CHORDS.length * 8);
      this.nextMusicTime += stepDur;
    }
  }

  playClick(enabled: boolean): void {
    if (!enabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.032);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playGearShift(enabled: boolean): void {
    if (!enabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.09);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playJump(enabled: boolean): void {
    if (!enabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.14);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playLand(strength: number, enabled: boolean): void {
    if (!enabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    g.gain.setValueAtTime(Math.min(0.26, 0.08 + strength * 0.16), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playNearMiss(streak: number, enabled: boolean): void {
    if (!enabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const baseFreq = Math.min(920, 440 + streak * 65);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.12);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playCoin(enabled: boolean): void {
    if (!enabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1180, now + 0.045);
    g.gain.setValueAtTime(0.095, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playCrash(enabled: boolean): void {
    if (!enabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Deep impact thud
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.35);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.4);

    // Metallic crunch / scrape noise burst
    const len = Math.floor(this.ctx.sampleRate * 0.45);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.14));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.42);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    noise.connect(filter).connect(ng).connect(this.sfxGain);
    noise.start(now);
  }
}
