import {
  ACHIEVEMENTS,
  DAILY_REWARD_COINS,
  getDailyMissionsForDate,
  getLevelInfo,
  getTodayKey,
  getYesterdayKey,
  type MissionKind
} from '../data/progression';
import { ensureDailyReset } from '../storage';
import type { ProgressData } from '../types';

const ICON_SVG: Record<string, string> = {
  distance:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 9 5"/><path d="M19 19 15 5"/><line x1="12" y1="6" x2="12" y2="8"/><line x1="12" y1="11" x2="12" y2="14"/><line x1="12" y1="17" x2="12" y2="19"/></svg>',
  near_miss:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  coins:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 8v8"/><path d="M9.5 10.5c0-1 1.1-1.5 2.5-1.5s2.5.5 2.5 1.5-1.1 1.5-2.5 1.5-2.5.5-2.5 1.5 1.1 1.5 2.5 1.5 2.5-.5 2.5-1.5"/></svg>',
  combo:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c.5 3.5-2 5.5-2 9a4 4 0 0 0 8 0c0-2-1-4-2-5.5 0 2-1.5 3-2 3.5 0-3-1-5.5-2-7z"/><path d="M8.5 14a3.5 3.5 0 0 0 7 0"/></svg>',
  jumps:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17c3-7 13-7 16 0"/><path d="m12 4 3 3-3-3-3 3"/><line x1="12" y1="4" x2="12" y2="11"/></svg>',
  high_speed:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16a8 8 0 1 1 16 0"/><line x1="12" y1="14" x2="16" y2="9"/><circle cx="12" cy="14" r="1.5"/></svg>',
  trophy:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4a2 2 0 0 1-2-2V5h4"/><path d="M18 9h2a2 2 0 0 0 2-2V5h-4"/><path d="M6 4h12v5a6 6 0 0 1-12 0V4Z"/><line x1="12" y1="15" x2="12" y2="19"/><line x1="8" y1="19" x2="16" y2="19"/></svg>',
  compass:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13 13 8.5 15.5 11 11 15.5 8.5"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v6c0 4.5 3 8 7 9 4-1 7-4.5 7-9V6l-7-3z"/><path d="m9 12 2 2 4-4"/></svg>',
  clock:
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>'
};

const ACHIEVEMENT_ICON: Record<string, string> = {
  first_ride: 'distance',
  near_miss_10: 'near_miss',
  combo_5: 'combo',
  dist_10k: 'distance',
  speed_280: 'high_speed',
  jumps_20: 'jumps',
  collector_3: 'shield',
  explorer_3: 'compass'
};

function formatCountdownToMidnight(): string {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
  const diffSec = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
  const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const s = String(diffSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export interface ProgressionCallbacks {
  onProgressChanged: (unlockedBikeNames: string[]) => void;
  onClaimRewardSfx: () => void;
  onShowToast: (text: string) => void;
  onClose: () => void;
}

type TabId = 'daily' | 'achievements' | 'stats';

/**
 * Manages Daily Reward (7-day login streak), Daily Missions (3/day),
 * Achievements (8 lifetime goals), and Level/XP progression UI.
 */
export class ProgressionController {
  private activeTab: TabId = 'daily';
  private readonly coinsEl = document.getElementById('prog-coins')!;
  private readonly levelBadgeEl = document.getElementById('prog-level')!;
  private readonly xpFillEl = document.getElementById('prog-xp-fill')!;
  private readonly xpTextEl = document.getElementById('prog-xp-text')!;
  private readonly bodyEl = document.getElementById('prog-body')!;
  private readonly tabBtns: NodeListOf<HTMLButtonElement>;
  private countdownTimer: number | null = null;
  private countdownEl: HTMLElement | null = null;

  constructor(
    private readonly progress: ProgressData,
    private readonly callbacks: ProgressionCallbacks
  ) {
    this.tabBtns = document.querySelectorAll<HTMLButtonElement>('[data-prog-tab]');
    this.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.progTab as TabId;
        this.render();
      });
    });

    const close = () => {
      this.stopCountdown();
      this.callbacks.onClose();
    };
    document.getElementById('btn-prog-close')!.addEventListener('click', close);
    document.getElementById('btn-prog-done')!.addEventListener('click', close);
  }

  private stopCountdown(): void {
    if (this.countdownTimer !== null) {
      window.clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.countdownEl = null;
  }

  private startCountdown(): void {
    this.stopCountdown();
    this.countdownTimer = window.setInterval(() => {
      if (this.canClaimDailyReward()) {
        this.stopCountdown();
        this.render();
        return;
      }
      if (this.countdownEl) {
        this.countdownEl.textContent = formatCountdownToMidnight();
      }
    }, 1000);
  }

  public canClaimDailyReward(): boolean {
    return this.progress.lastDailyClaimDate !== getTodayKey();
  }

  public hasPendingRewards(): boolean {
    if (this.canClaimDailyReward()) return true;
    ensureDailyReset(this.progress);
    const missions = getDailyMissionsForDate(this.progress.dailyDate);
    for (const m of missions) {
      const done = (this.progress.missionProgress[m.id] ?? 0) >= m.target;
      if (done && !this.progress.missionClaimed.includes(m.id)) return true;
    }
    for (const a of ACHIEVEMENTS) {
      if (!this.progress.achievementsClaimed.includes(a.id) && a.read(this.progress) >= a.target) {
        return true;
      }
    }
    return false;
  }

  public open(tab: TabId = 'daily'): void {
    ensureDailyReset(this.progress);
    this.activeTab = tab;
    this.render();
  }

  public render(): void {
    ensureDailyReset(this.progress);
    const info = getLevelInfo(this.progress.xp);
    this.coinsEl.textContent = String(this.progress.totalCoins);
    this.levelBadgeEl.textContent = `LV ${info.level}`;
    this.xpFillEl.style.width = `${Math.round(info.ratio * 100)}%`;
    this.xpTextEl.textContent = `${info.currentXp} / ${info.nextXp} XP`;

    this.tabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.progTab === this.activeTab);
    });

    this.stopCountdown();
    this.bodyEl.textContent = '';
    this.bodyEl.scrollTop = 0;
    if (this.activeTab === 'daily') {
      this.renderDailySection();
    } else if (this.activeTab === 'achievements') {
      this.renderAchievementsSection();
    } else {
      this.renderProfileSection();
    }
  }

  private addReward(coins: number, xp: number, label: string): void {
    const beforeLvl = getLevelInfo(this.progress.xp).level;
    this.progress.totalCoins += coins;
    this.progress.xp += xp;
    const afterLvl = getLevelInfo(this.progress.xp).level;

    this.callbacks.onClaimRewardSfx();
    this.callbacks.onProgressChanged([]);

    if (afterLvl > beforeLvl) {
      this.callbacks.onShowToast(`LEVEL UP → LV ${afterLvl}`);
    } else {
      this.callbacks.onShowToast(`${label}: +${coins} COINS · +${xp} XP`);
    }
    this.render();
  }

  private renderDailySection(): void {
    // 7-day Daily Reward box
    const canClaim = this.canClaimDailyReward();
    const today = getTodayKey();
    const yesterday = getYesterdayKey();
    const nextDay =
      this.progress.lastDailyClaimDate === yesterday
        ? Math.min(7, (this.progress.dailyRewardStreak % 7) + 1)
        : canClaim
          ? 1
          : Math.max(1, this.progress.dailyRewardStreak);

    const dailyGrid = document.createElement('div');
    dailyGrid.className = 'prog-daily-grid';

    const leftCol = document.createElement('div');
    leftCol.className = 'prog-daily-left';

    const rewardCard = document.createElement('div');
    rewardCard.className = `prog-card prog-anim-in${canClaim ? ' prog-card-ready' : ''}`;
    rewardCard.style.animationDelay = '0ms';
    const header = document.createElement('div');
    header.className = 'prog-card-head';
    header.innerHTML = `<span class="prog-card-title"><span class="mission-icon icon-gold">${ICON_SVG.coins}</span><strong>7-Day Daily Reward</strong></span><span class="mini-tag ${canClaim ? 'tag-ready' : 'tag-muted'}">${canClaim ? `DAY ${nextDay} READY` : `CLAIMED TODAY`}</span>`;
    rewardCard.appendChild(header);

    const strip = document.createElement('div');
    strip.className = 'daily-strip';
    DAILY_REWARD_COINS.forEach((amount, idx) => {
      const day = idx + 1;
      const cell = document.createElement('div');
      const isDone = !canClaim ? day <= this.progress.dailyRewardStreak : day < nextDay;
      const isNow = canClaim && day === nextDay;
      cell.className = `day-cell${isDone ? ' done' : ''}${isNow ? ' now' : ''}`;
      cell.innerHTML = `<small>D${day}</small><strong>${isDone ? '✓' : amount}</strong>`;
      strip.appendChild(cell);
    });
    rewardCard.appendChild(strip);

    const claimBtn = document.createElement('button');
    claimBtn.type = 'button';
    claimBtn.className = `btn-primary prog-claim-btn${canClaim ? ' claim-ready-pulse' : ' is-cooldown'}`;
    const rewardAmt = DAILY_REWARD_COINS[nextDay - 1];
    claimBtn.textContent = canClaim ? `Claim Day ${nextDay} (+${rewardAmt} Coins)` : 'Come back tomorrow';
    claimBtn.disabled = !canClaim;
    claimBtn.addEventListener('click', () => {
      if (!this.canClaimDailyReward()) return;
      this.progress.lastDailyClaimDate = today;
      this.progress.dailyRewardStreak = nextDay;
      this.addReward(rewardAmt, 60, `DAY ${nextDay} BONUS`);
    });
    rewardCard.appendChild(claimBtn);

    if (!canClaim) {
      const cdRow = document.createElement('div');
      cdRow.className = 'reward-countdown';
      cdRow.innerHTML = `${ICON_SVG.clock}<span>Next reward in </span><strong id="prog-next-timer">${formatCountdownToMidnight()}</strong>`;
      rewardCard.appendChild(cdRow);
      this.countdownEl = cdRow.querySelector('#prog-next-timer');
      this.startCountdown();
    }

    leftCol.appendChild(rewardCard);

    // 3 Daily Missions on the right column (stacks cleanly on phones)
    const rightCol = document.createElement('div');
    rightCol.className = 'prog-daily-right';

    const missionsTitle = document.createElement('div');
    missionsTitle.className = 'mini-tag prog-section-title';
    missionsTitle.textContent = `DAILY MISSIONS · ${today}`;
    rightCol.appendChild(missionsTitle);

    const missionList = document.createElement('div');
    missionList.className = 'mission-list';

    const missions = getDailyMissionsForDate(this.progress.dailyDate);
    missions.forEach((m, i) => {
      const val = Math.min(m.target, Math.floor(this.progress.missionProgress[m.id] ?? 0));
      const pct = Math.min(100, Math.round((val / m.target) * 100));
      const claimed = this.progress.missionClaimed.includes(m.id);
      const ready = val >= m.target && !claimed;

      const iconMarkup = ICON_SVG[m.kind as MissionKind] ?? ICON_SVG.trophy;
      const row = document.createElement('div');
      row.className = `mission-row prog-anim-in${ready ? ' is-ready' : claimed ? ' is-claimed' : ''}`;
      row.style.animationDelay = `${(i + 1) * 45}ms`;
      row.innerHTML = `
        <span class="mission-icon ${ready ? 'icon-ready' : claimed ? 'icon-done' : 'icon-cyan'}">${iconMarkup}</span>
        <div class="mission-info">
          <strong>${m.title}</strong>
          <div class="stat-track"><div class="stat-fill handling ${ready ? 'fill-shimmer' : ''}" style="width:${pct}%"></div></div>
          <small>${val} / ${m.target}${m.unit ? ' ' + m.unit : ''} &middot; <span class="reward-inline">+${m.rewardCoins} coins</span> &middot; +${m.rewardXp} XP</small>
        </div>
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `upgrade-btn${ready ? ' ready' : claimed ? ' done' : ''}`;
      btn.textContent = claimed ? '✓ Claimed' : ready ? 'Claim' : `${pct}%`;
      btn.disabled = !ready;
      btn.addEventListener('click', () => {
        if (claimed || !ready) return;
        this.progress.missionClaimed.push(m.id);
        this.addReward(m.rewardCoins, m.rewardXp, 'MISSION COMPLETE');
      });
      row.appendChild(btn);
      missionList.appendChild(row);
    });

    rightCol.appendChild(missionList);
    dailyGrid.append(leftCol, rightCol);
    this.bodyEl.appendChild(dailyGrid);
  }

  private renderAchievementsSection(): void {
    const grid = document.createElement('div');
    grid.className = 'ach-grid';
    ACHIEVEMENTS.forEach((a, i) => {
      const raw = a.read(this.progress);
      const val = Math.min(a.target, raw);
      const pct = Math.min(100, Math.round((val / a.target) * 100));
      const claimed = this.progress.achievementsClaimed.includes(a.id);
      const ready = val >= a.target && !claimed;

      const iconMarkup = ICON_SVG[ACHIEVEMENT_ICON[a.id] ?? 'trophy'] ?? ICON_SVG.trophy;
      const row = document.createElement('div');
      row.className = `mission-row prog-anim-in${ready ? ' is-ready' : claimed ? ' is-claimed' : ''}`;
      row.style.animationDelay = `${Math.min(i, 6) * 35}ms`;
      row.innerHTML = `
        <span class="mission-icon ${ready ? 'icon-ready' : claimed ? 'icon-done' : 'icon-gold'}">${iconMarkup}</span>
        <div class="mission-info">
          <strong>${a.title}</strong>
          <small>${a.description}</small>
          <div class="stat-track"><div class="stat-fill speed ${ready ? 'fill-shimmer' : ''}" style="width:${pct}%"></div></div>
          <small>${val} / ${a.target} &middot; <span class="reward-inline">+${a.rewardCoins} coins</span> &middot; +${a.rewardXp} XP</small>
        </div>
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `upgrade-btn${ready ? ' ready' : claimed ? ' done' : ''}`;
      btn.textContent = claimed ? '✓ Done' : ready ? 'Claim' : `${pct}%`;
      btn.disabled = !ready;
      btn.addEventListener('click', () => {
        if (claimed || !ready) return;
        this.progress.achievementsClaimed.push(a.id);
        this.addReward(a.rewardCoins, a.rewardXp, a.title.toUpperCase());
      });
      row.appendChild(btn);
      grid.appendChild(row);
    });
    this.bodyEl.appendChild(grid);
  }

  private renderProfileSection(): void {
    const l = this.progress.lifetime;
    const grid = document.createElement('div');
    grid.className = 'go-stats profile-stats-grid';
    const items: Array<[string, string, string]> = [
      ['HIGH SCORE', String(this.progress.bestScore), 'trophy'],
      ['BEST DISTANCE', `${(this.progress.bestDistance / 1000).toFixed(2)} km`, 'distance'],
      ['TOTAL RIDES', String(l.totalRides), 'shield'],
      ['TOTAL DISTANCE', `${(l.totalDistance / 1000).toFixed(2)} km`, 'compass'],
      ['NEAR MISSES', String(l.totalNearMisses), 'near_miss'],
      ['BEST COMBO', `x${Math.max(1, l.bestStreak)}`, 'combo'],
      ['TOP SPEED', `${Math.round(l.maxSpeedKmh)} km/h`, 'high_speed'],
      ['TOTAL JUMPS', String(l.totalJumps), 'jumps']
    ];
    items.forEach(([k, v, ic], i) => {
      const box = document.createElement('div');
      box.className = 'go-stat profile-stat-card prog-anim-in';
      box.style.animationDelay = `${Math.min(i, 6) * 30}ms`;
      box.innerHTML = `<span class="profile-stat-icon">${ICON_SVG[ic] ?? ICON_SVG.trophy}</span><span class="label">${k}</span><strong>${v}</strong>`;
      grid.appendChild(box);
    });
    this.bodyEl.appendChild(grid);

    const note = document.createElement('p');
    note.className = 'drawer-sub profile-unlock-note prog-anim-in';
    note.textContent = 'All bikes and highways unlock with in-game coins only.';
    this.bodyEl.appendChild(note);
  }
}
