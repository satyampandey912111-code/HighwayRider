import {
  BIKES,
  HIGHWAYS,
  UPGRADE_COSTS,
  UPGRADE_LABELS,
  UPGRADE_MAX_LEVEL,
  getBikeSpec,
  getHighwaySpec,
  type HighwayId,
  type UpgradeKey
} from '../data/catalog';
import { getBikeColor, getBikeUpgrades } from '../storage';
import { getHighwayPreviewUrl } from './highwayPreviews';
import type { ProgressData } from '../types';

export interface ShopCallbacks {
  onProgressChanged: () => void;
  onPreviewBike: (bikeId: string, colorHex: string) => void;
  onPreviewHighway: (id: HighwayId) => void;
  onPlayPurchaseSfx: () => void;
  onCloseToMenu: () => void;
}

/**
 * Controller for the Garage (6 bikes, rotating 3D preview, stats, upgrades, colors)
 * and Highways (City, Desert, Snow, Forest, Night Rain unlocked with in-game coins).
 */
export class ShopController {
  private garageIndex = 0;
  private previewHighwayId: HighwayId;

  private readonly garageCoinsEl = document.getElementById('garage-coins')!;
  private readonly bikeIndexEl = document.getElementById('garage-bike-index')!;
  private readonly bikeNameEl = document.getElementById('garage-bike-name')!;
  private readonly bikeTaglineEl = document.getElementById('garage-bike-tagline')!;
  private readonly bikeActionBtn = document.getElementById('btn-bike-action') as HTMLButtonElement;
  private readonly bikeNeedNote = document.createElement('span');
  private readonly colorsEl = document.getElementById('garage-colors')!;
  private readonly upgradesEl = document.getElementById('garage-upgrades')!;
  private readonly statSpeedBar = document.getElementById('stat-speed')!;
  private readonly statHandlingBar = document.getElementById('stat-handling')!;
  private readonly statNitroBar = document.getElementById('stat-nitro')!;
  private readonly statSpeedVal = document.getElementById('stat-speed-val')!;
  private readonly statHandlingVal = document.getElementById('stat-handling-val')!;
  private readonly statNitroVal = document.getElementById('stat-nitro-val')!;

  private readonly highwaysCoinsEl = document.getElementById('highways-coins')!;
  private readonly hwNameEl = document.getElementById('hw-preview-name')!;
  private readonly hwSubEl = document.getElementById('hw-preview-sub')!;
  private readonly hwActionBtn = document.getElementById('btn-hw-action') as HTMLButtonElement;
  private readonly hwNeedNote = document.createElement('span');
  private readonly hwListEl = document.getElementById('highways-list')!;
  private readonly realSnapshots = new Map<HighwayId, string>();
  private readonly thumbEls = new Map<HighwayId, HTMLImageElement>();

  constructor(
    private readonly progress: ProgressData,
    private readonly callbacks: ShopCallbacks
  ) {
    this.previewHighwayId = progress.selectedHighway;

    document.getElementById('btn-bike-prev')!.addEventListener('click', () => {
      this.garageIndex = (this.garageIndex - 1 + BIKES.length) % BIKES.length;
      this.renderGarage();
    });

    document.getElementById('btn-bike-next')!.addEventListener('click', () => {
      this.garageIndex = (this.garageIndex + 1) % BIKES.length;
      this.renderGarage();
    });

    this.bikeActionBtn.addEventListener('click', () => this.handleBikeAction());
    this.hwActionBtn.addEventListener('click', () => this.handleHighwayAction());

    this.bikeNeedNote.className = 'lock-need-note';
    this.bikeNeedNote.hidden = true;
    this.bikeActionBtn.parentElement?.appendChild(this.bikeNeedNote);

    this.hwNeedNote.className = 'lock-need-note';
    this.hwNeedNote.hidden = true;
    this.hwActionBtn.parentElement?.appendChild(this.hwNeedNote);

    document.getElementById('btn-garage-back')!.addEventListener('click', () => {
      this.callbacks.onCloseToMenu();
    });
    document.getElementById('btn-highways-back')!.addEventListener('click', () => {
      this.callbacks.onCloseToMenu();
    });
  }

  public openGarage(): void {
    const idx = BIKES.findIndex((b) => b.id === this.progress.selectedBike);
    this.garageIndex = idx >= 0 ? idx : 0;
    this.renderGarage();
  }

  public setHighwaySnapshot(id: HighwayId, dataUrl: string): void {
    this.realSnapshots.set(id, dataUrl);
    const img = this.thumbEls.get(id);
    if (img) {
      img.src = dataUrl;
    }
  }

  public hasHighwaySnapshot(id: HighwayId): boolean {
    return this.realSnapshots.has(id);
  }

  public openHighways(): void {
    this.previewHighwayId = this.progress.selectedHighway;
    this.renderHighways();
  }

  public renderGarage(): void {
    const spec = BIKES[this.garageIndex];
    const owned = this.progress.ownedBikes.includes(spec.id);
    const equipped = this.progress.selectedBike === spec.id;
    const up = getBikeUpgrades(this.progress, spec.id);
    const currentColor = getBikeColor(this.progress, spec.id);

    this.garageCoinsEl.textContent = String(this.progress.totalCoins);
    this.bikeIndexEl.textContent = owned
      ? `BIKE ${this.garageIndex + 1} / ${BIKES.length} · OWNED`
      : `BIKE ${this.garageIndex + 1} / ${BIKES.length} · 🔒 ${spec.price} COINS`;
    this.bikeNameEl.textContent = spec.name;
    this.bikeTaglineEl.textContent = spec.tagline;

    // Live 3D bike preview
    this.callbacks.onPreviewBike(spec.id, currentColor);

    // Ratings boosted by upgrades (capped visually at 100)
    const speedRating = Math.min(100, spec.baseRatings.speed + up.engine * 6);
    const handlingRating = Math.min(100, spec.baseRatings.handling + up.handling * 6);
    const nitroRating = Math.min(100, spec.baseRatings.nitro + up.nitro * 6);

    this.statSpeedBar.style.width = `${speedRating}%`;
    this.statHandlingBar.style.width = `${handlingRating}%`;
    this.statNitroBar.style.width = `${nitroRating}%`;
    this.statSpeedVal.textContent = String(speedRating);
    this.statHandlingVal.textContent = String(handlingRating);
    this.statNitroVal.textContent = String(nitroRating);

    // Primary Equip / Unlock button (only 1 bike is Equipped; owned -> Equip; locked -> Unlock · price or Need X more coins)
    if (equipped) {
      this.bikeActionBtn.textContent = 'Equipped';
      this.bikeActionBtn.disabled = true;
      this.bikeNeedNote.hidden = true;
    } else if (owned) {
      this.bikeActionBtn.textContent = 'Equip';
      this.bikeActionBtn.disabled = false;
      this.bikeNeedNote.hidden = true;
    } else {
      const need = Math.max(0, spec.price - this.progress.totalCoins);
      if (need > 0) {
        this.bikeActionBtn.textContent = `🔒 Need ${need} more coins`;
        this.bikeActionBtn.disabled = true;
        this.bikeNeedNote.textContent = `Unlock price: ${spec.price} coins`;
        this.bikeNeedNote.hidden = false;
      } else {
        this.bikeActionBtn.textContent = `🔒 Unlock · ${spec.price}`;
        this.bikeActionBtn.disabled = false;
        this.bikeNeedNote.hidden = true;
      }
    }

    // Color swatches (free paint customization!)
    this.colorsEl.textContent = '';
    for (const c of spec.colors) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.title = c.name;
      btn.setAttribute('aria-label', `Paint ${c.name}`);
      btn.style.background = c.hex;
      if (c.hex.toLowerCase() === currentColor.toLowerCase()) {
        btn.classList.add('active');
      }
      btn.addEventListener('click', () => {
        this.progress.bikeColors[spec.id] = c.hex;
        this.callbacks.onProgressChanged();
        this.renderGarage();
      });
      this.colorsEl.appendChild(btn);
    }

    // Upgrades list
    this.upgradesEl.textContent = '';
    const keys: UpgradeKey[] = ['engine', 'handling', 'nitro'];
    for (const key of keys) {
      const lvl = up[key];
      const maxed = lvl >= UPGRADE_MAX_LEVEL;
      const cost = maxed ? 0 : UPGRADE_COSTS[key][lvl];

      const row = document.createElement('div');
      row.className = 'upgrade-row';

      const info = document.createElement('div');
      info.className = 'upgrade-info';
      const title = document.createElement('strong');
      title.textContent = `${UPGRADE_LABELS[key]} Lv.${lvl}/${UPGRADE_MAX_LEVEL}`;
      const pips = document.createElement('div');
      pips.className = 'pips';
      for (let p = 0; p < UPGRADE_MAX_LEVEL; p++) {
        const pip = document.createElement('span');
        pip.className = p < lvl ? 'pip on' : 'pip';
        pips.appendChild(pip);
      }
      info.append(title, pips);

      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'upgrade-btn';
      if (!owned) {
        buyBtn.textContent = 'Own first';
        buyBtn.disabled = true;
      } else if (maxed) {
        buyBtn.textContent = 'MAX';
        buyBtn.disabled = true;
      } else {
        buyBtn.textContent = `${cost} Coins`;
        buyBtn.disabled = this.progress.totalCoins < cost;
        buyBtn.addEventListener('click', () => {
          if (this.progress.totalCoins < cost) return;
          this.progress.totalCoins -= cost;
          const next = getBikeUpgrades(this.progress, spec.id);
          next[key] = Math.min(UPGRADE_MAX_LEVEL, next[key] + 1);
          this.progress.bikeUpgrades[spec.id] = next;
          this.callbacks.onPlayPurchaseSfx();
          this.callbacks.onProgressChanged();
          this.renderGarage();
        });
      }

      row.append(info, buyBtn);
      this.upgradesEl.appendChild(row);
    }
  }

  private handleBikeAction(): void {
    const spec = BIKES[this.garageIndex];
    const owned = this.progress.ownedBikes.includes(spec.id);
    if (!owned) {
      if (this.progress.totalCoins < spec.price) return;
      this.progress.totalCoins -= spec.price;
      this.progress.ownedBikes.push(spec.id);
      this.callbacks.onPlayPurchaseSfx();
    }
    this.progress.selectedBike = spec.id;
    this.callbacks.onProgressChanged();
    this.renderGarage();
  }

  public renderHighways(): void {
    const spec = getHighwaySpec(this.previewHighwayId);
    const owned = this.progress.ownedHighways.includes(spec.id);
    const active = this.progress.selectedHighway === spec.id;

    this.highwaysCoinsEl.textContent = String(this.progress.totalCoins);
    this.hwNameEl.textContent = spec.name;
    this.hwSubEl.textContent = `${spec.tagline} (${spec.surfaceNote})`;

    this.callbacks.onPreviewHighway(spec.id);

    if (active) {
      this.hwActionBtn.textContent = 'Active Highway';
      this.hwActionBtn.disabled = true;
      this.hwNeedNote.hidden = true;
    } else if (owned) {
      this.hwActionBtn.textContent = 'Select Highway';
      this.hwActionBtn.disabled = false;
      this.hwNeedNote.hidden = true;
    } else {
      const need = Math.max(0, spec.price - this.progress.totalCoins);
      this.hwActionBtn.textContent = `🔒 Unlock · ${spec.price} Coins`;
      this.hwActionBtn.disabled = need > 0;
      this.hwNeedNote.textContent = need > 0 ? `Need ${need} more coins` : '';
      this.hwNeedNote.hidden = need === 0;
    }

    this.hwListEl.textContent = '';
    this.thumbEls.clear();
    for (const hw of HIGHWAYS) {
      const isOwned = this.progress.ownedHighways.includes(hw.id);
      const isSelected = hw.id === this.previewHighwayId;
      const isActive = hw.id === this.progress.selectedHighway;

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = isSelected ? 'hw-tile selected' : 'hw-tile';

      // Real 16:9 3D screenshot when captured, instant 16:9 fallback until captured
      const thumb = document.createElement('img');
      thumb.className = 'hw-thumb';
      thumb.src = this.realSnapshots.get(hw.id) ?? getHighwayPreviewUrl(hw.id);
      thumb.alt = `${hw.name} highway preview`;
      this.thumbEls.set(hw.id, thumb);

      const badge = document.createElement('span');
      badge.className = isOwned ? 'hw-badge owned' : 'hw-badge';
      badge.textContent = isActive ? 'ACTIVE' : isOwned ? 'OWNED' : `🔒 ${hw.price}`;

      const name = document.createElement('strong');
      name.textContent = hw.name;

      const note = document.createElement('small');
      note.textContent = hw.surfaceNote.split('·')[1]?.trim() ?? hw.surfaceNote;

      tile.append(thumb, name, note, badge);
      tile.addEventListener('click', () => {
        this.previewHighwayId = hw.id;
        this.renderHighways();
      });
      this.hwListEl.appendChild(tile);
    }
  }

  private handleHighwayAction(): void {
    const spec = getHighwaySpec(this.previewHighwayId);
    const owned = this.progress.ownedHighways.includes(spec.id);
    if (!owned) {
      if (this.progress.totalCoins < spec.price) return;
      this.progress.totalCoins -= spec.price;
      this.progress.ownedHighways.push(spec.id);
      this.callbacks.onPlayPurchaseSfx();
    }
    this.progress.selectedHighway = spec.id;
    this.callbacks.onProgressChanged();
    this.renderHighways();
  }

  public getCurrentBikeSpec() {
    return getBikeSpec(this.progress.selectedBike);
  }
}
