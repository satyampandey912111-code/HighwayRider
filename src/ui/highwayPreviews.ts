import type { HighwayId } from '../types';

const cache = new Map<HighwayId, string>();

/**
 * Generates crisp, zero-network scenic preview pictures for every highway card
 * using an offscreen 2D canvas once at startup and caches them as data URLs.
 */
export function getHighwayPreviewUrl(id: HighwayId): string {
  const cached = cache.get(id);
  if (cached) return cached;

  const w = 240;
  const h = 112;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const drawRoad = (roadColor: string, edgeColor: string, wetReflect = false) => {
    const horizonY = h * 0.62;
    ctx.fillStyle = roadColor;
    ctx.beginPath();
    ctx.moveTo(w * 0.44, horizonY);
    ctx.lineTo(w * 0.56, horizonY);
    ctx.lineTo(w * 0.88, h);
    ctx.lineTo(w * 0.12, h);
    ctx.closePath();
    ctx.fill();

    // Edge stripes
    ctx.strokeStyle = edgeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.445, horizonY);
    ctx.lineTo(w * 0.15, h);
    ctx.moveTo(w * 0.555, horizonY);
    ctx.lineTo(w * 0.85, h);
    ctx.stroke();

    // Center dashed line
    ctx.strokeStyle = 'rgba(241,245,249,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, horizonY + 2);
    ctx.lineTo(w * 0.5, h);
    ctx.stroke();
    ctx.setLineDash([]);

    if (wetReflect) {
      const rg = ctx.createLinearGradient(0, horizonY, 0, h);
      rg.addColorStop(0, 'rgba(56,189,248,0.28)');
      rg.addColorStop(0.5, 'rgba(232,121,249,0.22)');
      rg.addColorStop(1, 'rgba(255,214,102,0.16)');
      ctx.fillStyle = rg;
      ctx.fill();
    }
  };

  if (id === 'city') {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.66);
    sky.addColorStop(0, '#1e3557');
    sky.addColorStop(0.55, '#597ea6');
    sky.addColorStop(1, '#e8a86b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.66);

    // Soft clouds
    ctx.fillStyle = 'rgba(255,230,200,0.35)';
    ctx.beginPath();
    ctx.ellipse(62, 26, 36, 8, 0, 0, Math.PI * 2);
    ctx.ellipse(180, 22, 42, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ground pavement
    ctx.fillStyle = '#3b424d';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);

    // Glass skyscrapers with stepped tops & real window grids
    const towers: Array<[number, number, number, string]> = [
      [10, 26, 48, '#283c54'],
      [38, 22, 58, '#384c66'],
      [62, 18, 40, '#4a4a5e'],
      [162, 22, 52, '#2d4057'],
      [186, 26, 60, '#3a4f68'],
      [212, 20, 42, '#474c5f']
    ];
    for (const [x, tw, th, col] of towers) {
      const y = h * 0.64 - th;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, tw, th);
      ctx.fillRect(x + tw * 0.2, y - 6, tw * 0.6, 6); // setback crown
      ctx.fillStyle = 'rgba(255,220,145,0.65)';
      for (let wy = y + 5; wy < h * 0.6; wy += 7) {
        for (let wx = x + 3; wx < x + tw - 4; wx += 5) {
          if ((wx + wy) % 3 !== 0) ctx.fillRect(wx, wy, 2.5, 3.5);
        }
      }
    }

    drawRoad('#2d313a', '#f4b400');

    // Concrete flyover spanning road
    ctx.fillStyle = '#6c7582';
    ctx.fillRect(0, h * 0.44, w, 8);
    ctx.fillRect(w * 0.24, h * 0.44, 7, h * 0.24);
    ctx.fillRect(w * 0.72, h * 0.44, 7, h * 0.24);
    ctx.fillStyle = '#0f5132';
    ctx.fillRect(w * 0.38, h * 0.43, w * 0.24, 9);
  } else if (id === 'desert') {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.66);
    sky.addColorStop(0, '#2c5370');
    sky.addColorStop(0.5, '#d47c4f');
    sky.addColorStop(1, '#f7c873');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.66);

    // Setting sun
    ctx.fillStyle = '#ffe5a3';
    ctx.beginPath();
    ctx.arc(w * 0.52, h * 0.44, 16, 0, Math.PI * 2);
    ctx.fill();

    // Rolling sand dunes
    ctx.fillStyle = '#c47b45';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.68);
    ctx.quadraticCurveTo(w * 0.2, h * 0.42, w * 0.45, h * 0.62);
    ctx.quadraticCurveTo(w * 0.75, h * 0.38, w, h * 0.64);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.fill();

    // Foreground sand
    ctx.fillStyle = '#b56839';
    ctx.fillRect(0, h * 0.64, w, h * 0.36);

    drawRoad('#383436', '#f4b400');

    // Cacti silhouettes
    ctx.fillStyle = '#2d5e34';
    ctx.fillRect(28, 56, 5, 28);
    ctx.fillRect(22, 66, 6, 4);
    ctx.fillRect(22, 60, 4, 8);
    ctx.fillRect(202, 60, 5, 24);
    ctx.fillRect(207, 68, 6, 4);
    ctx.fillRect(210, 62, 4, 8);
  } else if (id === 'snow') {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.66);
    sky.addColorStop(0, '#4d7396');
    sky.addColorStop(0.6, '#9cb8cf');
    sky.addColorStop(1, '#e6eff7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.66);

    // Snow peaks
    ctx.fillStyle = '#6f879e';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.64);
    ctx.lineTo(42, 24);
    ctx.lineTo(95, h * 0.64);
    ctx.lineTo(148, 30);
    ctx.lineTo(205, 18);
    ctx.lineTo(w, h * 0.64);
    ctx.fill();

    ctx.fillStyle = '#f1f7fd';
    ctx.beginPath();
    ctx.moveTo(42, 24);
    ctx.lineTo(28, 42);
    ctx.lineTo(56, 42);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(205, 18);
    ctx.lineTo(188, 38);
    ctx.lineTo(222, 38);
    ctx.closePath();
    ctx.fill();

    // Snow ground
    ctx.fillStyle = '#dce8f2';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);

    drawRoad('#394552', '#cbd5e1');

    // Pine trees & snowflakes
    ctx.fillStyle = '#234a43';
    for (const tx of [18, 36, 198, 218]) {
      ctx.beginPath();
      ctx.moveTo(tx, 46);
      ctx.lineTo(tx - 10, 76);
      ctx.lineTo(tx + 10, 76);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 24; i++) {
      ctx.fillRect((i * 37) % w, (i * 23) % h, 2, 2);
    }
  } else if (id === 'forest') {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.66);
    sky.addColorStop(0, '#27597a');
    sky.addColorStop(0.55, '#72a7bd');
    sky.addColorStop(1, '#d7ebe2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.66);

    ctx.fillStyle = '#2b5e36';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);

    // Morning river peek on left
    ctx.fillStyle = '#4a8ea3';
    ctx.fillRect(0, h * 0.68, w * 0.28, h * 0.14);

    drawRoad('#30363b', '#f4b400');

    // Tall layered forest pines
    for (const [tx, col] of [
      [14, '#184726'],
      [34, '#246638'],
      [54, '#1d522e'],
      [182, '#1d522e'],
      [204, '#266b3a'],
      [224, '#184726']
    ] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(tx, 26);
      ctx.lineTo(tx - 14, 78);
      ctx.lineTo(tx + 14, 78);
      ctx.closePath();
      ctx.fill();
    }
  } else if (id === 'night_rain') {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.66);
    sky.addColorStop(0, '#050814');
    sky.addColorStop(0.6, '#101d3b');
    sky.addColorStop(1, '#26345c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.66);

    ctx.fillStyle = '#131926';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);

    // Lightning streak
    ctx.strokeStyle = 'rgba(210,235,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(w * 0.72, 4);
    ctx.lineTo(w * 0.69, 22);
    ctx.lineTo(w * 0.73, 25);
    ctx.lineTo(w * 0.67, 46);
    ctx.stroke();

    // Neon towers
    for (const [x, tw, th, neon] of [
      [12, 24, 52, '#38bdf8'],
      [40, 20, 62, '#e879f9'],
      [176, 22, 56, '#22d3ee'],
      [204, 24, 48, '#a855f7']
    ] as const) {
      const y = h * 0.64 - th;
      ctx.fillStyle = '#0e1629';
      ctx.fillRect(x, y, tw, th);
      ctx.fillStyle = neon;
      ctx.fillRect(x + 2, y, tw - 4, 2.5);
    }

    drawRoad('#1a202c', '#60a5fa', true);

    // Rain streaks
    ctx.strokeStyle = 'rgba(180,220,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 22; i++) {
      const rx = (i * 29) % w;
      const ry = (i * 19) % h;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 3, ry + 11);
      ctx.stroke();
    }
  } else if (id === 'mumbai') {
    // Humid blue evening sky
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.64);
    sky.addColorStop(0, '#132a4f');
    sky.addColorStop(0.55, '#3b648f');
    sky.addColorStop(1, '#c99b84');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.64);

    // Arabian Sea on the left side
    const sea = ctx.createLinearGradient(0, h * 0.6, 0, h);
    sea.addColorStop(0, '#27577a');
    sea.addColorStop(1, '#122c42');
    ctx.fillStyle = sea;
    ctx.fillRect(0, h * 0.6, w * 0.48, h * 0.4);

    // Sea-Link cable-stayed pylon silhouette
    ctx.strokeStyle = '#e6eef5';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(w * 0.34, 18);
    ctx.lineTo(w * 0.3, h * 0.62);
    ctx.moveTo(w * 0.34, 18);
    ctx.lineTo(w * 0.38, h * 0.62);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(230,238,245,0.6)';
    ctx.lineWidth = 0.8;
    for (let ci = 0; ci < 5; ci++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.34, 22 + ci * 4);
      ctx.lineTo(w * 0.08 + ci * 12, h * 0.56);
      ctx.moveTo(w * 0.34, 22 + ci * 4);
      ctx.lineTo(w * 0.46 + ci * 10, h * 0.56);
      ctx.stroke();
    }

    // Tall South Mumbai skyline on right
    ctx.fillStyle = '#334155';
    ctx.fillRect(w * 0.52, h * 0.6, w * 0.48, h * 0.4);
    for (const [x, tw, th, col] of [
      [158, 22, 52, '#2a3d56'],
      [182, 24, 62, '#3b4e69'],
      [208, 22, 46, '#485266']
    ] as const) {
      ctx.fillStyle = col;
      ctx.fillRect(x, h * 0.62 - th, tw, th);
      ctx.fillStyle = 'rgba(255,220,150,0.6)';
      for (let wy = h * 0.62 - th + 5; wy < h * 0.58; wy += 7) {
        ctx.fillRect(x + 4, wy, 3, 3);
        ctx.fillRect(x + 11, wy, 3, 3);
      }
    }

    // Gateway of India silhouette beside road on seafront
    ctx.fillStyle = '#c89b6e';
    ctx.fillRect(18, 44, 34, 28);
    ctx.beginPath();
    ctx.arc(35, 44, 10, Math.PI, 0, false);
    ctx.fill();
    ctx.fillStyle = '#1f425e';
    ctx.beginPath();
    ctx.arc(35, 72, 9, Math.PI, 0, false);
    ctx.fill();

    drawRoad('#2d333d', '#eab308');

    // Marine Drive Queen's Necklace warm lamp curve
    ctx.fillStyle = '#ffd98a';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(98 - i * 10, 66 + i * 7, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'jaipur') {
    // Golden morning sky
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.64);
    sky.addColorStop(0, '#3a6a9e');
    sky.addColorStop(0.52, '#e8a87c');
    sky.addColorStop(1, '#fce0a2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.64);

    // Rising morning sun
    ctx.fillStyle = '#fff0c2';
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.42, 13, 0, Math.PI * 2);
    ctx.fill();

    // Aravalli hills & distant hill fort silhouette
    ctx.fillStyle = '#b5845d';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.64);
    ctx.quadraticCurveTo(w * 0.22, h * 0.34, w * 0.5, h * 0.6);
    ctx.quadraticCurveTo(w * 0.78, h * 0.3, w, h * 0.6);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.fill();
    ctx.fillStyle = '#c9936a';
    ctx.fillRect(w * 0.72, 24, 34, 16);
    ctx.fillRect(w * 0.72, 20, 6, 6);
    ctx.fillRect(w * 0.84, 20, 6, 6);

    // Sandy-pink ground
    ctx.fillStyle = '#c98872';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);

    // Iconic stepped pink Hawa Mahal beside road
    ctx.fillStyle = '#d4746a';
    ctx.fillRect(10, 32, 38, 40);
    ctx.fillRect(15, 22, 28, 12);
    ctx.fillRect(20, 14, 18, 10);
    ctx.fillStyle = '#fce7d6';
    for (let wy = 24; wy < 68; wy += 7) {
      for (let wx = 15; wx < 44; wx += 7) {
        ctx.fillRect(wx, wy, 3, 4);
      }
    }

    drawRoad('#363235', '#f4b400');

    // Pink sandstone city gate spanning above road
    ctx.fillStyle = '#cf6d63';
    ctx.fillRect(w * 0.32, 24, w * 0.36, 44);
    ctx.fillStyle = '#fce7d6';
    ctx.fillRect(w * 0.32, 24, w * 0.36, 4);
    ctx.fillStyle = '#363235';
    ctx.beginPath();
    ctx.arc(w * 0.5, 68, 15, Math.PI, 0, false);
    ctx.fill();
  } else {
    // Delhi: warm golden dusk, Kartavya Path lawns, reflective canals & sandstone India Gate
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.66);
    sky.addColorStop(0, '#1f2f5c');
    sky.addColorStop(0.48, '#c8774e');
    sky.addColorStop(1, '#f7b267');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.66);

    // Emerald Kartavya Path lawns + canals
    ctx.fillStyle = '#2d6a34';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);
    ctx.fillStyle = '#2f6d80';
    ctx.fillRect(14, h * 0.72, 34, 8);
    ctx.fillRect(w - 48, h * 0.72, 34, 8);

    drawRoad('#2e3139', '#eab308');

    // Iconic sandstone India Gate arch spanning the avenue
    ctx.fillStyle = '#d4a472';
    ctx.fillRect(w * 0.3, 18, w * 0.4, 52);
    ctx.fillStyle = '#ab7448';
    ctx.fillRect(w * 0.28, 16, w * 0.44, 5);
    ctx.fillRect(w * 0.34, 12, w * 0.32, 4);
    ctx.fillStyle = '#f7b267';
    ctx.beginPath();
    ctx.arc(w * 0.5, 68, 22, Math.PI, 0, false);
    ctx.fill();
    // Arch inner opening shows sky/road behind
    ctx.fillStyle = '#2e3139';
    ctx.beginPath();
    ctx.arc(w * 0.5, 70, 18, Math.PI, 0, false);
    ctx.fill();
  }

  const url = c.toDataURL('image/jpeg', 0.86);
  cache.set(id, url);
  return url;
}
