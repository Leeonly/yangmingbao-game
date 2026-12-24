import {
  GameEngine,
  INFANTRY_AIM_DURATION,
  PLANT_DURATION,
  RECON_DEFAULT_DURATION,
  ROLL_COOLDOWN,
  WIRE_CUT_DURATION,
} from './engine';
import { buildVisionPolygon, dist, rayRectIntersectT } from './geometry';
import type {
  Aircraft,
  Barrel,
  Bunker,
  Enemy,
  LevelConfig,
  LootItem,
  Obstacle,
  ReconPoint,
  Rect,
  ScorchMark,
  Searchlight,
  SorghumPatch,
  Vec2,
  WireBreachNode,
} from './types';

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Shared path helper for crisp rounded 2.5D top-down shapes without allocations. */
function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.fill();
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.stroke();
}

/**
 * Global top-left moonlit light source -> unified soft bottom-right grounding shadow.
 * Drawn in WORLD space (unrotated) so every soldier & prop shares identical shadow direction.
 */
function drawGroundShadowEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  offsetX = 4,
  offsetY = 5,
  alpha = 0.34
): void {
  // Soft outer penumbra
  ctx.fillStyle = `rgba(10, 16, 28, ${(alpha * 0.55).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(cx + offsetX, cy + offsetY, rx * 1.12, ry * 1.12, 0.18, 0, Math.PI * 2);
  ctx.fill();
  // Tighter dark contact core grounding the feet/base
  ctx.fillStyle = `rgba(8, 13, 24, ${alpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(cx + offsetX * 0.55, cy + offsetY * 0.55, rx * 0.88, ry * 0.86, 0.14, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Oblique 2.5D cast shadow extending bottom-right from rectangular buildings, bunkers, crates, & sandbags.
 */
function drawCastRectShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  dx = 6,
  dy = 7,
  alpha = 0.32
): void {
  ctx.fillStyle = `rgba(9, 14, 24, ${(alpha * 0.65).toFixed(3)})`;
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w + dx, y + dy);
  ctx.lineTo(x + w + dx, y + h + dy);
  ctx.lineTo(x + dx, y + h + dy);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();

  // Tighter ambient occlusion rim right under the south & east base edges
  ctx.fillStyle = `rgba(8, 12, 22, ${alpha.toFixed(3)})`;
  ctx.fillRect(x + 2, y + h, w, Math.max(2, dy * 0.45));
  ctx.fillRect(x + w, y + 2, Math.max(2, dx * 0.45), h + Math.max(1, dy * 0.35));
}

export class GameRenderer {
  private terrainCache: HTMLCanvasElement | null = null;
  private cachedLevelId: number | null = null;

  private ensureTerrainCache(level: LevelConfig): HTMLCanvasElement {
    if (this.terrainCache && this.cachedLevelId === level.id) return this.terrainCache;

    const w = level.mapSize.width;
    const h = level.mapSize.height;
    const pal = level.terrain;

    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;

    if (level.terrainStyle === 'sorghum_road') {
      this.paintSorghumRoadTerrain(ctx, level);
      this.paintGroundWeatheringPass(ctx, level);
      this.terrainCache = off;
      this.cachedLevelId = level.id;
      return off;
    }

    if (level.terrainStyle === 'river_crossing') {
      this.paintRiverCrossingTerrain(ctx, level);
      this.paintGroundWeatheringPass(ctx, level);
      this.terrainCache = off;
      this.cachedLevelId = level.id;
      return off;
    }

    if (level.terrainStyle === 'wire_trench') {
      this.paintWireTrenchTerrain(ctx, level);
      this.paintGroundWeatheringPass(ctx, level);
      this.terrainCache = off;
      this.cachedLevelId = level.id;
      return off;
    }

    if (level.terrainStyle === 'roadblock_defense') {
      this.paintRoadblockDefenseTerrain(ctx, level);
      this.paintGroundWeatheringPass(ctx, level);
      this.terrainCache = off;
      this.cachedLevelId = level.id;
      return off;
    }

    if (level.terrainStyle === 'fire_breakout') {
      this.paintFireBreakoutTerrain(ctx, level);
      this.paintGroundWeatheringPass(ctx, level);
      this.terrainCache = off;
      this.cachedLevelId = level.id;
      return off;
    }

    if (level.terrainStyle === 'endless_last_stand') {
      this.paintEndlessLastStandTerrain(ctx, level);
      this.paintGroundWeatheringPass(ctx, level);
      this.terrainCache = off;
      this.cachedLevelId = level.id;
      return off;
    }

    // 1. Bright moonlit / pre-dawn soil base driven by active level palette
    ctx.fillStyle = pal.soil;
    ctx.fillRect(0, 0, w, h);

    // Subtle 8x8 pixel soil texture blocks
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const hv = hash2d(x, y);
        if (hv < 0.16) {
          ctx.fillStyle = pal.soilDark;
          ctx.fillRect(x, y, 8, 8);
        } else if (hv > 0.87) {
          ctx.fillStyle = pal.soilLight;
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }

    // Perimeter clear dark-green grass border edges
    ctx.fillStyle = pal.grass;
    ctx.fillRect(0, 0, w, 32);
    ctx.fillRect(0, h - 32, w, 32);
    ctx.fillRect(0, 0, 26, h);
    ctx.fillRect(w - 26, 0, 26, h);
    // Natural pixel-dithered inner grass edge fringe
    for (let x = 0; x < w; x += 8) {
      const nTop = 6 + Math.floor(hash2d(x, 3.1) * 14);
      const nBot = 6 + Math.floor(hash2d(x, 9.7) * 14);
      ctx.fillStyle = pal.grass;
      ctx.fillRect(x, 32, 8, nTop);
      ctx.fillRect(x, h - 32 - nBot, 8, nBot);
      if (hash2d(x, 15.2) > 0.5) {
        ctx.fillStyle = pal.grassHighlight;
        ctx.fillRect(x + 2, 26, 4, 4);
        ctx.fillRect(x + 2, h - 30, 4, 4);
      }
    }
    for (let y = 32; y < h - 32; y += 8) {
      const nLeft = 4 + Math.floor(hash2d(7.1, y) * 12);
      const nRight = 4 + Math.floor(hash2d(19.3, y) * 12);
      ctx.fillStyle = pal.grass;
      ctx.fillRect(26, y, nLeft, 8);
      ctx.fillRect(w - 26 - nRight, y, nRight, 8);
    }

    // 2. Main concrete tarmac runway strip
    const runwayY = 472;
    const runwayH = 114;
    ctx.fillStyle = pal.runway;
    ctx.fillRect(64, runwayY, w - 128, runwayH);

    // Runway top & bottom concrete shoulder strips
    ctx.fillStyle = pal.runwayShoulder;
    ctx.fillRect(64, runwayY, w - 128, 4);
    ctx.fillRect(64, runwayY + runwayH - 4, w - 128, 4);
    ctx.fillStyle = '#6f7780';
    ctx.fillRect(64, runwayY - 2, w - 128, 2);
    ctx.fillRect(64, runwayY + runwayH, w - 128, 2);

    // Runway threshold piano-key pixel markings
    ctx.fillStyle = pal.runwayMarking;
    for (let i = 0; i < 6; i++) {
      const sy = runwayY + 12 + i * 16;
      ctx.fillRect(82, sy, 28, 8);
      ctx.fillRect(w - 110, sy, 28, 8);
    }

    // Crisp bright dashed centerline
    ctx.fillStyle = pal.runwayMarking;
    for (let x = 148; x < w - 148; x += 52) {
      ctx.fillRect(x, runwayY + runwayH / 2 - 2, 28, 4);
    }

    // 3. Concrete parking aprons & taxiways for the 3 enemy aircraft (#8a929a)
    const aprons = [
      { x: 544, y: 84, w: 184, h: 132, tx: 616, ty: 216, tw: 40, th: 256 },
      { x: 922, y: 318, w: 184, h: 140, tx: 994, ty: 458, tw: 44, th: 20 },
      { x: 516, y: 622, w: 184, h: 132, tx: 588, ty: 586, tw: 40, th: 36 },
    ];

    for (const ap of aprons) {
      // Connecting taxiway
      ctx.fillStyle = '#7e868f';
      ctx.fillRect(ap.tx, ap.ty, ap.tw, ap.th);

      // Apron concrete slab
      ctx.fillStyle = '#8a929a';
      ctx.fillRect(ap.x, ap.y, ap.w, ap.h);
      ctx.strokeStyle = '#67707a';
      ctx.lineWidth = 2;
      ctx.strokeRect(ap.x + 1, ap.y + 1, ap.w - 2, ap.h - 2);

      // Concrete slab expansion joints
      ctx.fillStyle = 'rgba(71, 85, 105, 0.35)';
      ctx.fillRect(ap.x + ap.w / 2, ap.y, 2, ap.h);
      ctx.fillRect(ap.x, ap.y + ap.h / 2, ap.w, 2);

      // Crisp yellow bay corner markings
      ctx.fillStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.fillRect(ap.x + 8, ap.y + 8, 14, 3);
      ctx.fillRect(ap.x + 8, ap.y + 8, 3, 14);
      ctx.fillRect(ap.x + ap.w - 22, ap.y + 8, 14, 3);
      ctx.fillRect(ap.x + ap.w - 11, ap.y + 8, 3, 14);
      ctx.fillRect(ap.x + 8, ap.y + ap.h - 11, 14, 3);
      ctx.fillRect(ap.x + 8, ap.y + ap.h - 22, 3, 14);
      ctx.fillRect(ap.x + ap.w - 22, ap.y + ap.h - 11, 14, 3);
      ctx.fillRect(ap.x + ap.w - 11, ap.y + ap.h - 22, 3, 14);
    }

    // Subtle dirt vehicle tire tracks
    ctx.fillStyle = 'rgba(51, 65, 85, 0.28)';
    for (let x = 160; x < 540; x += 6) {
      ctx.fillRect(x, 142, 3, 2);
      ctx.fillRect(x, 154, 3, 2);
    }

    // Scattered gravel & pebble noise across airfield
    for (let i = 0; i < 360; i++) {
      const px = Math.floor(hash2d(i * 3.1, 17) * w);
      const py = Math.floor(hash2d(29, i * 5.7) * h);
      const tone = i % 4;
      ctx.fillStyle =
        tone === 0 ? '#6e7985' : tone === 1 ? '#515a64' : tone === 2 ? '#47505a' : '#7b8693';
      ctx.fillRect(px, py, tone === 3 ? 2 : 3, tone === 3 ? 2 : 3);
    }

    // Scattered clear dark-green grass tufts
    const isPaved = (gx: number, gy: number) => {
      if (gy >= runwayY - 6 && gy <= runwayY + runwayH + 6 && gx >= 58 && gx <= w - 58) {
        return true;
      }
      for (const ap of aprons) {
        if (gx >= ap.x - 6 && gx <= ap.x + ap.w + 6 && gy >= ap.y - 6 && gy <= ap.y + ap.h + 6) {
          return true;
        }
        if (gx >= ap.tx - 4 && gx <= ap.tx + ap.tw + 4 && gy >= ap.ty - 4 && gy <= ap.ty + ap.th + 4) {
          return true;
        }
      }
      return false;
    };

    for (let i = 0; i < 120; i++) {
      const gx = 24 + Math.floor(hash2d(i * 7.3, 41.1) * (w - 48));
      const gy = 24 + Math.floor(hash2d(53.9, i * 4.7) * (h - 48));
      if (isPaved(gx, gy)) continue;
      ctx.fillStyle = i % 2 === 0 ? pal.grass : pal.grassHighlight;
      ctx.fillRect(gx, gy, 2, 5);
      ctx.fillRect(gx - 3, gy + 1, 2, 4);
      ctx.fillRect(gx + 3, gy + 2, 2, 3);
      ctx.fillStyle = '#3b5743';
      ctx.fillRect(gx - 2, gy + 4, 6, 2);
    }

    // Subtle weathered brass casings
    ctx.fillStyle = 'rgba(234, 179, 8, 0.45)';
    for (let i = 0; i < 20; i++) {
      const cx = 180 + Math.floor(hash2d(i * 11.7, 83.2) * (w - 340));
      const cy = 100 + Math.floor(hash2d(91.4, i * 6.3) * (h - 180));
      ctx.fillRect(cx, cy, 3, 2);
    }

    // 4. Perimeter barbed-wire fence border
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#475569';
    for (let x = 10; x <= w - 10; x += 48) {
      ctx.fillRect(x - 2, 8, 4, 6);
      ctx.fillRect(x - 2, h - 14, 4, 6);
    }
    for (let y = 10; y <= h - 10; y += 48) {
      ctx.fillRect(8, y - 2, 6, 4);
      ctx.fillRect(w - 14, y - 2, 6, 4);
    }

    // 5. Perimeter Reinforcement Spawn Gates (barracks / highway openings)
    for (const gate of level.reinforcements.gates) {
      if (gate.edge === 'east') {
        ctx.fillStyle = '#757e87';
        ctx.fillRect(w - 46, gate.y - 26, 46, 52);
        ctx.fillStyle = '#6c757e';
        ctx.fillRect(w - 14, gate.y - 24, 14, 48);
        ctx.fillStyle = '#334155';
        ctx.fillRect(w - 18, gate.y - 30, 8, 8);
        ctx.fillRect(w - 18, gate.y + 22, 8, 8);
        ctx.fillStyle = '#eab308';
        ctx.fillRect(w - 16, gate.y - 28, 4, 4);
        ctx.fillRect(w - 16, gate.y + 24, 4, 4);
      } else if (gate.edge === 'north') {
        ctx.fillStyle = '#757e87';
        ctx.fillRect(gate.x - 26, 0, 52, 42);
        ctx.fillStyle = '#6c757e';
        ctx.fillRect(gate.x - 24, 0, 48, 14);
        ctx.fillStyle = '#334155';
        ctx.fillRect(gate.x - 30, 10, 8, 8);
        ctx.fillRect(gate.x + 22, 10, 8, 8);
        ctx.fillStyle = '#eab308';
        ctx.fillRect(gate.x - 28, 12, 4, 4);
        ctx.fillRect(gate.x + 24, 12, 4, 4);
      } else {
        ctx.fillStyle = '#757e87';
        ctx.fillRect(gate.x - 26, h - 42, 52, 42);
        ctx.fillStyle = '#6c757e';
        ctx.fillRect(gate.x - 24, h - 14, 48, 14);
        ctx.fillStyle = '#334155';
        ctx.fillRect(gate.x - 30, h - 18, 8, 8);
        ctx.fillRect(gate.x + 22, h - 18, 8, 8);
        ctx.fillStyle = '#eab308';
        ctx.fillRect(gate.x - 28, h - 16, 4, 4);
        ctx.fillRect(gate.x + 24, h - 16, 4, 4);
      }
    }

    this.paintGroundWeatheringPass(ctx, level);
    this.terrainCache = off;
    this.cachedLevelId = level.id;
    return off;
  }

  /**
   * Baked once into the offscreen terrain cache (zero per-frame cost):
   * Adds tactile ground micro-grain, tire rut streaks, runway paint scuffs, concrete hairline cracks,
   * and scattered subtle shell pockmarks / oil smudges so large surfaces never look flat.
   */
  private paintGroundWeatheringPass(ctx: CanvasRenderingContext2D, level: LevelConfig): void {
    const w = level.mapSize.width;
    const h = level.mapSize.height;
    const seed = level.id * 37.3;
    const waterZones = level.waterZones ?? [];
    const inWater = (x: number, y: number) =>
      waterZones.some((wz) => x >= wz.x - 4 && x <= wz.x + wz.w + 4 && y >= wz.y - 4 && y <= wz.y + wz.h + 4);

    ctx.save();

    // 1. Organic fine surface grain & micro-grit speckles across soil / tarmac / grass
    const grainCount = Math.floor((w * h) / 720);
    for (let i = 0; i < grainCount; i++) {
      const gx = hash2d(i * 3.17 + seed, 11.3) * w;
      const gy = hash2d(23.7, i * 4.91 + seed) * h;
      if (inWater(gx, gy)) continue;
      const tone = hash2d(gx * 0.13, gy * 0.17);
      ctx.fillStyle =
        tone < 0.45
          ? 'rgba(15, 23, 35, 0.13)'
          : tone < 0.8
            ? 'rgba(241, 245, 249, 0.08)'
            : 'rgba(180, 155, 112, 0.11)';
      const sz = tone > 0.72 ? 2.2 : 1.5;
      ctx.fillRect(gx, gy, sz, sz);
    }

    // 2. Subtle organic dirt patches & moisture/scuff mottling
    const patchCount = 26;
    for (let i = 0; i < patchCount; i++) {
      const px = 40 + hash2d(i * 8.1 + seed, 41.2) * (w - 80);
      const py = 40 + hash2d(59.4, i * 6.7 + seed) * (h - 80);
      if (inWater(px, py)) continue;
      const rx = 24 + hash2d(i * 2.3, seed) * 52;
      const ry = 14 + hash2d(seed, i * 5.1) * 32;
      const rot = (hash2d(i, i * 1.9 + seed) - 0.5) * 1.6;
      ctx.fillStyle =
        i % 2 === 0 ? 'rgba(15, 23, 32, 0.065)' : 'rgba(226, 214, 188, 0.055)';
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Airfield runway weathering: hairline concrete cracks, rubber skid marks, & worn white paint scuffs
    if (!level.terrainStyle || level.terrainStyle === 'airfield') {
      const runwayY = 472;
      const runwayH = 114;

      // Dark tire touchdown skid streaks near east & west runway thresholds
      ctx.fillStyle = 'rgba(20, 26, 36, 0.18)';
      for (let i = 0; i < 16; i++) {
        const sx = 128 + hash2d(i * 7.1, 3.3) * 170;
        const sy = runwayY + 20 + hash2d(9.2, i * 4.5) * (runwayH - 40);
        ctx.fillRect(sx, sy, 28 + (i % 4) * 12, 2.5);
        ctx.fillRect(w - sx - 40, sy, 24 + (i % 3) * 14, 2.5);
      }

      // Worn scuffs chipping over the white dashed centerline
      ctx.fillStyle = 'rgba(90, 98, 108, 0.42)';
      for (let x = 148; x < w - 148; x += 52) {
        if (hash2d(x, 77.7) > 0.4) {
          ctx.fillRect(x + 6 + Math.floor(hash2d(x, 12.1) * 12), runwayY + runwayH / 2 - 2, 5, 4);
        }
      }

      // Fine hairline concrete cracks across runway slabs
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.28)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 14; i++) {
        const cx = 100 + hash2d(i * 11.3, 19.7) * (w - 200);
        const cy = runwayY + 10 + hash2d(27.9, i * 8.3) * (runwayH - 20);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 12, cy + (i % 2 === 0 ? 7 : -6));
        ctx.lineTo(cx + 22, cy + (i % 2 === 0 ? 4 : -10));
        ctx.stroke();
      }
    }

    // 4. Curved faded vehicle wheel track ribbons along battlefield soil/approaches
    ctx.strokeStyle = 'rgba(36, 32, 26, 0.14)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 6]);
    const trackCount = level.terrainStyle === 'river_crossing' ? 1 : 2;
    for (let t = 0; t < trackCount; t++) {
      const ty = h * (0.22 + t * 0.56);
      if (inWater(w * 0.5, ty)) continue;
      ctx.beginPath();
      ctx.moveTo(28, ty);
      ctx.bezierCurveTo(w * 0.32, ty - 26, w * 0.66, ty + 28, w - 28, ty - 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(28, ty + 14);
      ctx.bezierCurveTo(w * 0.32, ty - 12, w * 0.66, ty + 42, w - 28, ty + 6);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 5. Scattered historical battle craters & faint scorch pockmarks (non-blocking atmospheric depth)
    const craterCount =
      level.terrainStyle === 'fire_breakout' || level.terrainStyle === 'endless_last_stand'
        ? 14
        : level.terrainStyle === 'roadblock_defense' || level.terrainStyle === 'wire_trench'
          ? 8
          : 5;
    for (let i = 0; i < craterCount; i++) {
      const cx = 70 + hash2d(i * 13.7 + seed, 88.1) * (w - 140);
      const cy = 70 + hash2d(91.3, i * 9.1 + seed) * (h - 140);
      if (inWater(cx, cy)) continue;
      const r = 8 + hash2d(i * 4.3, seed + 5.1) * 11;

      // Soft outer blast soot halo
      const g = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r * 1.45);
      g.addColorStop(0, 'rgba(18, 16, 14, 0.32)');
      g.addColorStop(0.6, 'rgba(30, 26, 22, 0.16)');
      g.addColorStop(1, 'rgba(30, 26, 22, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Crater inner shadow (top-left shaded rim because crater is recessed!)
      ctx.fillStyle = 'rgba(15, 20, 26, 0.36)';
      ctx.beginPath();
      ctx.ellipse(cx - 1, cy - 1, r * 0.68, r * 0.56, 0.15, 0, Math.PI * 2);
      ctx.fill();
      // Subtle moonlit bottom-right inner rim catch-light
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.65, 0.15, Math.PI * 0.85);
      ctx.stroke();
    }

    ctx.restore();
  }

  private paintSorghumRoadTerrain(ctx: CanvasRenderingContext2D, level: LevelConfig): void {
    const w = level.mapSize.width;
    const h = level.mapSize.height;
    const pal = level.terrain;
    const roadColor = pal.road ?? '#9a8b74';
    const roadEdge = pal.roadEdge ?? '#857762';
    const sorghumBase = pal.sorghumBase ?? '#4d6b47';
    const sorghumTassel = pal.sorghumTassel ?? '#a8bf6e';

    // 1. Bright clear dusk soil base (#626d5d)
    ctx.fillStyle = pal.soil;
    ctx.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const hv = hash2d(x, y);
        if (hv < 0.16) {
          ctx.fillStyle = pal.soilDark;
          ctx.fillRect(x, y, 8, 8);
        } else if (hv > 0.86) {
          ctx.fillStyle = pal.soilLight;
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }

    // 2. Northern Yangmingbao Airfield southern apron edge (north of barbed-wire fence y: 0..112)
    ctx.fillStyle = '#7c858e';
    ctx.fillRect(0, 0, w, 112);
    ctx.fillStyle = pal.runway;
    ctx.fillRect(0, 0, w, 86);
    // Runway edge marking & concrete expansion joints
    ctx.fillStyle = pal.runwayMarking;
    for (let x = 24; x < w - 24; x += 56) {
      ctx.fillRect(x, 22, 30, 3);
    }
    ctx.fillStyle = 'rgba(71, 85, 105, 0.32)';
    for (let x = 120; x < w; x += 140) {
      ctx.fillRect(x, 0, 2, 86);
    }
    // Perimeter dirt shoulder right along fence line
    ctx.fillStyle = '#6f796c';
    ctx.fillRect(0, 104, w, 14);

    // 3 distant parked Japanese aircraft beyond the northern wire (2.5D visual recon targets!)
    const distantPlanes = [
      { x: 316, y: 54 },
      { x: 846, y: 52 },
      { x: 1032, y: 58 },
    ];
    for (const dp of distantPlanes) {
      ctx.save();
      ctx.translate(dp.x, dp.y);
      // Ground shadow offset bottom-right
      ctx.fillStyle = 'rgba(10, 16, 28, 0.28)';
      ctx.beginPath();
      ctx.ellipse(4, 6, 38, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(3, 6, 12, 33, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tapered wings
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(10, -8);
      ctx.lineTo(6, -34);
      ctx.lineTo(-7, -34);
      ctx.lineTo(-12, -8);
      ctx.lineTo(-12, 8);
      ctx.lineTo(-7, 34);
      ctx.lineTo(6, 34);
      ctx.lineTo(10, 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Tail stabilizer
      ctx.fillStyle = '#cbd5e1';
      fillRoundedRect(ctx, -37, -14, 11, 28, 3);
      ctx.stroke();
      // Cylindrical fuselage gradient
      const fg = ctx.createLinearGradient(0, -8, 0, 8);
      fg.addColorStop(0, '#f1f5f9');
      fg.addColorStop(0.5, '#cbd5e1');
      fg.addColorStop(1, '#64748b');
      ctx.fillStyle = fg;
      fillRoundedRect(ctx, -38, -7, 76, 14, 6);
      ctx.strokeStyle = '#334155';
      ctx.stroke();
      // Cockpit glass & highlight
      ctx.fillStyle = '#1e3a5f';
      fillRoundedRect(ctx, 2, -4, 14, 8, 3);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(5, -2.5, 7, 2);
      // Red roundels
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(-1, -21, 5.5, 0, Math.PI * 2);
      ctx.arc(-1, 21, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Country Dirt Road (#9a8b74) — main east-west perimeter road + southwest village fork
    const roadY = 276;
    const roadH = 74;
    ctx.fillStyle = roadEdge;
    ctx.fillRect(0, roadY - 4, w, roadH + 8);
    ctx.fillStyle = roadColor;
    ctx.fillRect(0, roadY, w, roadH);

    // Southwest dirt path leading down to village rally point (集合点)
    ctx.fillStyle = roadEdge;
    ctx.fillRect(62, roadY + roadH - 4, 72, h - (roadY + roadH) - 18);
    ctx.fillStyle = roadColor;
    ctx.fillRect(66, roadY + roadH - 6, 64, h - (roadY + roadH) - 22);

    // Subtle warm wheel ruts & loose pebbles on dirt road
    ctx.fillStyle = 'rgba(101, 86, 65, 0.34)';
    for (let x = 8; x < w - 8; x += 10) {
      ctx.fillRect(x, roadY + 18, 6, 3);
      ctx.fillRect(x, roadY + roadH - 21, 6, 3);
    }
    for (let y = roadY + roadH + 8; y < h - 42; y += 10) {
      ctx.fillRect(82, y, 3, 6);
      ctx.fillRect(111, y, 3, 6);
    }
    for (let i = 0; i < 160; i++) {
      const rx = Math.floor(hash2d(i * 4.7, 13.3) * w);
      const ry = roadY + Math.floor(hash2d(27.1, i * 6.9) * roadH);
      ctx.fillStyle = i % 2 === 0 ? '#ab9c84' : '#80715d';
      ctx.fillRect(rx, ry, 3, 2);
    }

    // 4. Sorghum Field Patches (#4d6b47 dark green base + dense pale yellow-green stalk/tassel pixel texture)
    for (const sg of level.sorghumPatches ?? []) {
      this.paintStaticSorghumPatch(ctx, sg, sorghumBase, sorghumTassel);
    }

    // 5. Scattered dusk gravel & wild grass tufts outside paved/sorghum areas
    const patches = level.sorghumPatches ?? [];
    for (let i = 0; i < 220; i++) {
      const gx = 18 + Math.floor(hash2d(i * 6.1, 31.7) * (w - 36));
      const gy = 132 + Math.floor(hash2d(43.9, i * 5.3) * (h - 150));
      if (gy >= roadY - 6 && gy <= roadY + roadH + 6) continue;
      if (gx >= 58 && gx <= 140 && gy >= roadY) continue;
      if (patches.some((p) => gx >= p.x - 4 && gx <= p.x + p.w + 4 && gy >= p.y - 4 && gy <= p.y + p.h + 4)) {
        continue;
      }
      if (i % 3 === 0) {
        ctx.fillStyle = '#4c694b';
        ctx.fillRect(gx, gy, 2, 5);
        ctx.fillRect(gx + 3, gy + 1, 2, 4);
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#727e6c' : '#535e4f';
        ctx.fillRect(gx, gy, 3, 2);
      }
    }

    // Perimeter subtle border frame (west/east/south natural field edge)
    ctx.strokeStyle = 'rgba(42, 55, 44, 0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }

  private paintStaticSorghumPatch(
    ctx: CanvasRenderingContext2D,
    sg: SorghumPatch,
    baseColor: string,
    tasselColor: string
  ): void {
    // Soft tilled soil furrow margin
    ctx.fillStyle = '#3f573b';
    ctx.fillRect(sg.x - 3, sg.y - 3, sg.w + 6, sg.h + 6);

    // Rich deep sorghum base (#4d6b47)
    ctx.fillStyle = baseColor;
    ctx.fillRect(sg.x, sg.y, sg.w, sg.h);

    // Horizontal crop row shading for authentic farmland texture
    ctx.fillStyle = 'rgba(38, 56, 36, 0.38)';
    for (let y = sg.y + 6; y < sg.y + sg.h - 4; y += 14) {
      ctx.fillRect(sg.x + 2, y, sg.w - 4, 3);
    }

    // Dithered natural border edges so patches look like organic fields, not rigid rectangles
    for (let x = sg.x; x < sg.x + sg.w; x += 8) {
      const topJut = Math.floor(hash2d(x, sg.seed) * 6);
      const botJut = Math.floor(hash2d(x, sg.seed + 7.1) * 6);
      ctx.fillStyle = baseColor;
      ctx.fillRect(x, sg.y - topJut, 6, topJut + 2);
      ctx.fillRect(x, sg.y + sg.h - 2, 6, botJut + 2);
    }

    // Dense sorghum stalks + pale yellow-green fine panicle tassels (高粱细穗)
    for (let y = sg.y + 4; y < sg.y + sg.h - 4; y += 11) {
      for (let x = sg.x + 4; x < sg.x + sg.w - 4; x += 10) {
        const jx = Math.floor((hash2d(x + sg.seed, y) - 0.5) * 6);
        const jy = Math.floor((hash2d(x, y + sg.seed) - 0.5) * 5);
        const sx = x + jx;
        const sy = y + jy;
        // Dark foliage cluster
        ctx.fillStyle = '#3b5737';
        ctx.fillRect(sx - 2, sy, 5, 4);
        // Mid green leaf blades
        ctx.fillStyle = '#5d8052';
        ctx.fillRect(sx - 1, sy - 2, 2, 5);
        ctx.fillRect(sx + 1, sy - 1, 2, 4);
        // Fine pale yellow-green sorghum tassel tip
        ctx.fillStyle = hash2d(sx, sy + 19.3) > 0.35 ? tasselColor : '#c3d685';
        ctx.fillRect(sx, sy - 4, 2, 3);
        ctx.fillRect(sx + 1, sy - 5, 1, 2);
      }
    }
  }

  private paintRiverCrossingTerrain(ctx: CanvasRenderingContext2D, level: LevelConfig): void {
    const w = level.mapSize.width;
    const h = level.mapSize.height;
    const pal = level.terrain;
    const waterBase = pal.waterBase ?? '#4b6b82';
    const waterShallow = pal.waterShallow ?? '#5c7f98';
    const waterFoam = pal.waterFoam ?? '#dbeafe';
    const reedBase = pal.reedBase ?? '#48664e';
    const reedTip = pal.reedTip ?? '#8fa87a';

    // 1. Bright clear cold-moonlit riverbank mud & sand base (#6a7066)
    ctx.fillStyle = pal.soil;
    ctx.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const hv = hash2d(x, y);
        if (hv < 0.16) {
          ctx.fillStyle = pal.soilDark;
          ctx.fillRect(x, y, 8, 8);
        } else if (hv > 0.85) {
          ctx.fillStyle = pal.soilLight;
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }

    // 2. North-bank slightly raised earthen embankment / slope (对岸土坡 y: 0..248)
    ctx.fillStyle = '#747a6e';
    ctx.fillRect(0, 0, w, 232);
    for (let y = 0; y < 232; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const hv = hash2d(x + 31, y + 17);
        if (hv < 0.14) {
          ctx.fillStyle = '#686e62';
          ctx.fillRect(x, y, 8, 8);
        } else if (hv > 0.87) {
          ctx.fillStyle = '#82887b';
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }
    // Natural stepped earthen slope terrace ridge along y ~ 232..246
    for (let x = 0; x < w; x += 12) {
      const undul = Math.floor((hash2d(x, 4.7) - 0.5) * 6);
      ctx.fillStyle = '#5a6055';
      ctx.fillRect(x, 230 + undul, 12, 5);
      ctx.fillStyle = '#858b7d';
      ctx.fillRect(x, 226 + undul, 12, 4);
    }

    // Compact packed-dirt road path leading from landing zone down to the crossing bank
    ctx.fillStyle = '#7e7d6c';
    ctx.fillRect(548, 96, 104, 272);
    ctx.fillStyle = '#8d8b78';
    ctx.fillRect(558, 96, 84, 272);
    // Faint cart wheel tracks on north bank landing path
    ctx.fillStyle = 'rgba(71, 74, 64, 0.32)';
    for (let y = 112; y < 356; y += 10) {
      ctx.fillRect(574, y, 3, 6);
      ctx.fillRect(622, y, 3, 6);
    }

    // Packed dirt staging pad around east wooden watchtower (x: 928, y: 120)
    ctx.fillStyle = '#7d7a69';
    ctx.fillRect(884, 96, 168, 124);
    ctx.strokeStyle = 'rgba(76, 74, 62, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(885, 97, 166, 122);

    // 3. Northwest village edge (Liu Jiazhuang outer yard corner around village dog post)
    ctx.fillStyle = '#7d7869';
    ctx.fillRect(16, 178, 152, 118);
    // Rustic low village stone/timber yard wall along far-west edge (pure visual atmosphere)
    ctx.fillStyle = '#5c4a35';
    ctx.fillRect(18, 180, 124, 6);
    ctx.fillRect(18, 180, 6, 108);
    ctx.fillStyle = '#876b4b';
    for (let px = 22; px < 138; px += 18) {
      ctx.fillRect(px, 178, 5, 9);
    }
    for (let py = 186; py < 284; py += 18) {
      ctx.fillRect(16, py, 9, 5);
    }

    // 4. Hutuo River Shallow Shoal Water (#4b6b82) spanning horizontally across middle
    const waterZones = level.waterZones ?? [];
    for (const wz of waterZones) {
      // Wet damp shoreline gravel fringe above and below river
      ctx.fillStyle = '#555d57';
      ctx.fillRect(wz.x, wz.y - 10, wz.w, 12);
      ctx.fillRect(wz.x, wz.y + wz.h - 2, wz.w, 12);

      // Shallow translucent bank margin
      ctx.fillStyle = waterShallow;
      ctx.fillRect(wz.x, wz.y - 4, wz.w, wz.h + 8);

      // Core river water channel (#4b6b82)
      ctx.fillStyle = waterBase;
      ctx.fillRect(wz.x, wz.y + 4, wz.w, wz.h - 8);

      // Natural wavy river shoreline indentations
      for (let x = wz.x; x < wz.x + wz.w; x += 14) {
        const topWave = Math.floor((hash2d(x, 12.1) - 0.5) * 8);
        const botWave = Math.floor((hash2d(x, 28.9) - 0.5) * 8);
        ctx.fillStyle = waterShallow;
        ctx.fillRect(x, wz.y + topWave, 14, 8);
        ctx.fillRect(x, wz.y + wz.h - 8 + botWave, 14, 8);
        // Thin pale moonlit water-edge foam rim
        ctx.fillStyle = 'rgba(219, 234, 254, 0.28)';
        ctx.fillRect(x + 2, wz.y + topWave + 2, 9, 2);
        ctx.fillRect(x + 2, wz.y + wz.h - 4 + botWave, 9, 2);
      }

      // Mid-stream shallow gravel bars & deeper current ribbons for readable depth
      ctx.fillStyle = 'rgba(92, 127, 152, 0.55)';
      ctx.fillRect(wz.x + 120, wz.y + 24, 240, 28);
      ctx.fillRect(wz.x + 510, wz.y + 52, 270, 34);
      ctx.fillRect(wz.x + 890, wz.y + 28, 220, 30);

      ctx.fillStyle = 'rgba(57, 84, 105, 0.48)';
      ctx.fillRect(wz.x, wz.y + Math.floor(wz.h * 0.44), wz.w, 22);

      // Submerged rounded shoal pebbles visible through shallow water
      for (let i = 0; i < 150; i++) {
        const px = wz.x + 12 + Math.floor(hash2d(i * 5.1, 61.3) * (wz.w - 24));
        const py = wz.y + 10 + Math.floor(hash2d(73.7, i * 3.9) * (wz.h - 20));
        ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 155, 168, 0.34)' : 'rgba(42, 62, 78, 0.38)';
        ctx.fillRect(px, py, 4, 3);
      }

      // Crisp static moonlight shimmer dashes across river
      ctx.fillStyle = waterFoam;
      ctx.globalAlpha = 0.24;
      for (let i = 0; i < 72; i++) {
        const rx = wz.x + 16 + Math.floor(hash2d(i * 9.3, 19.7) * (wz.w - 48));
        const ry = wz.y + 14 + Math.floor(hash2d(41.1, i * 7.3) * (wz.h - 28));
        ctx.fillRect(rx, ry, 14 + (i % 3) * 6, 2);
      }
      ctx.globalAlpha = 1;
    }

    // 5. Shoreline Reed Clusters (#48664e along both banks, reusing sorghum concealment zones)
    for (const sg of level.sorghumPatches ?? []) {
      this.paintStaticReedPatch(ctx, sg, reedBase, reedTip);
    }

    // 6. Scattered riverside pebbles, driftwood flecks, and bank grass tufts
    const patches = level.sorghumPatches ?? [];
    for (let i = 0; i < 230; i++) {
      const gx = 16 + Math.floor(hash2d(i * 6.7, 37.3) * (w - 32));
      const gy = 16 + Math.floor(hash2d(51.9, i * 4.3) * (h - 32));
      if (waterZones.some((wz) => gx >= wz.x && gx <= wz.x + wz.w && gy >= wz.y - 8 && gy <= wz.y + wz.h + 8)) {
        continue;
      }
      if (patches.some((p) => gx >= p.x - 4 && gx <= p.x + p.w + 4 && gy >= p.y - 4 && gy <= p.y + p.h + 4)) {
        continue;
      }
      if (i % 4 === 0) {
        ctx.fillStyle = reedBase;
        ctx.fillRect(gx, gy, 2, 5);
        ctx.fillRect(gx + 3, gy + 1, 2, 4);
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#7c8277' : '#565c53';
        ctx.fillRect(gx, gy, 3, 2);
      }
    }

    // Subtle crisp frame around river shoal map
    ctx.strokeStyle = 'rgba(42, 54, 52, 0.58)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }

  private paintStaticReedPatch(
    ctx: CanvasRenderingContext2D,
    sg: SorghumPatch,
    baseColor: string,
    tipColor: string
  ): void {
    // Damp shoreline mud/moss halo
    ctx.fillStyle = '#3b5240';
    ctx.fillRect(sg.x - 2, sg.y - 2, sg.w + 4, sg.h + 4);

    // Core reed bed (#48664e)
    ctx.fillStyle = baseColor;
    ctx.fillRect(sg.x, sg.y, sg.w, sg.h);

    // Organic feathered reed fringes
    for (let x = sg.x; x < sg.x + sg.w; x += 8) {
      const topJut = Math.floor(hash2d(x, sg.seed) * 6);
      const botJut = Math.floor(hash2d(x, sg.seed + 5.3) * 6);
      ctx.fillStyle = baseColor;
      ctx.fillRect(x, sg.y - topJut, 6, topJut + 2);
      ctx.fillRect(x, sg.y + sg.h - 2, 6, botJut + 2);
    }

    // Slender reed blades & feathery pale moonlit plumes (芦苇穗)
    for (let y = sg.y + 4; y < sg.y + sg.h - 4; y += 10) {
      for (let x = sg.x + 4; x < sg.x + sg.w - 4; x += 9) {
        const jx = Math.floor((hash2d(x + sg.seed, y) - 0.5) * 5);
        const jy = Math.floor((hash2d(x, y + sg.seed) - 0.5) * 4);
        const rx = x + jx;
        const ry = y + jy;
        ctx.fillStyle = '#354f3b';
        ctx.fillRect(rx - 1, ry, 4, 4);
        ctx.fillStyle = '#5a7d60';
        ctx.fillRect(rx, ry - 3, 2, 6);
        ctx.fillStyle = hash2d(rx, ry + 13.7) > 0.4 ? tipColor : '#cbd5c0';
        ctx.fillRect(rx, ry - 5, 2, 3);
      }
    }
  }

  private paintWireTrenchTerrain(ctx: CanvasRenderingContext2D, level: LevelConfig): void {
    const w = level.mapSize.width;
    const h = level.mapSize.height;
    const pal = level.terrain;
    const sorghumBase = pal.sorghumBase ?? '#466141';
    const sorghumTassel = pal.sorghumTassel ?? '#9cb366';

    // 1. Bright clear pre-battle wasteland soil base (#5a6355)
    ctx.fillStyle = pal.soil;
    ctx.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const hv = hash2d(x, y);
        if (hv < 0.16) {
          ctx.fillStyle = pal.soilDark;
          ctx.fillRect(x, y, 8, 8);
        } else if (hv > 0.86) {
          ctx.fillStyle = pal.soilLight;
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }

    // 2. Northern Yangmingbao Airfield concrete tarmac edge peeking at top (foreshadows Level 4!)
    ctx.fillStyle = '#757e87';
    ctx.fillRect(0, 0, w, 52);
    ctx.fillStyle = pal.runway;
    ctx.fillRect(0, 0, w, 38);
    ctx.fillStyle = pal.runwayMarking;
    for (let x = 32; x < w - 32; x += 56) {
      ctx.fillRect(x, 15, 28, 3);
    }
    ctx.fillStyle = 'rgba(51, 65, 85, 0.34)';
    for (let x = 140; x < w; x += 150) {
      ctx.fillRect(x, 0, 2, 38);
    }
    ctx.fillStyle = '#687166';
    ctx.fillRect(0, 48, w, 8);

    // Central packed dirt approach road leading north from central wire toward 机场入口缺口
    ctx.fillStyle = '#6f7566';
    ctx.fillRect(548, 48, 104, 404);
    ctx.fillStyle = '#7b8070';
    ctx.fillRect(558, 48, 84, 404);
    ctx.fillStyle = 'rgba(56, 62, 52, 0.32)';
    for (let y = 64; y < 440; y += 12) {
      ctx.fillRect(574, y, 3, 7);
      ctx.fillRect(622, y, 3, 7);
    }

    // 3. Shallow defensive earthen trenches (浅壕沟) across northern defense line
    const drawTrenchStrip = (tx: number, ty: number, tw: number, th: number) => {
      // Excavated earth spoil lip surrounding trench
      ctx.fillStyle = '#6e7665';
      ctx.fillRect(tx - 5, ty - 5, tw + 10, th + 10);
      // Recessed shaded earthen wall
      ctx.fillStyle = '#363d33';
      ctx.fillRect(tx, ty, tw, th);
      // Trench walkway floor
      ctx.fillStyle = '#464f42';
      ctx.fillRect(tx + 3, ty + 4, tw - 6, th - 8);
      // Wooden duckboard planks inside trench
      ctx.fillStyle = '#5c4b37';
      if (tw >= th) {
        for (let px = tx + 10; px < tx + tw - 10; px += 18) {
          ctx.fillRect(px, ty + 6, 8, th - 12);
        }
      } else {
        for (let py = ty + 10; py < ty + th - 10; py += 18) {
          ctx.fillRect(tx + 6, py, tw - 12, 8);
        }
      }
    };

    // Rear communication trench behind bunkers & gate
    drawTrenchStrip(156, 118, 888, 28);
    // West & East forward defensive trenches south of bunkers
    drawTrenchStrip(138, 266, 236, 26);
    drawTrenchStrip(826, 266, 236, 26);
    // Central trench around watchtowers & outer searchlight generator
    drawTrenchStrip(426, 294, 348, 24);
    // Connecting vertical flank trenches linking rear & forward positions
    drawTrenchStrip(156, 142, 24, 132);
    drawTrenchStrip(1020, 142, 24, 132);

    // Worn dirt strip along horizontal mid-map barbed-wire belt (y: 446)
    ctx.fillStyle = '#4f574b';
    ctx.fillRect(0, 436, w, 34);
    ctx.fillStyle = '#676f61';
    ctx.fillRect(0, 434, w, 3);
    ctx.fillRect(0, 469, w, 3);

    // Subtle packed dirt staging pads under the 2 MG bunkers
    for (const bk of level.bunkers ?? []) {
      ctx.fillStyle = '#4c5347';
      ctx.fillRect(bk.x - 10, bk.y - 10, bk.w + 20, bk.h + 20);
      ctx.strokeStyle = 'rgba(42, 48, 40, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bk.x - 9.5, bk.y - 9.5, bk.w + 19, bk.h + 19);
    }

    // 4. Sorghum Field Patches (#466141) along south and west perimeter (reuses Level 1 concealment)
    for (const sg of level.sorghumPatches ?? []) {
      this.paintStaticSorghumPatch(ctx, sg, sorghumBase, sorghumTassel);
    }

    // 5. Scattered wasteland gravel & wild grass tufts outside sorghum/road
    const patches = level.sorghumPatches ?? [];
    for (let i = 0; i < 230; i++) {
      const gx = 16 + Math.floor(hash2d(i * 5.7, 29.1) * (w - 32));
      const gy = 60 + Math.floor(hash2d(41.7, i * 6.3) * (h - 76));
      if (gy >= 432 && gy <= 474) continue;
      if (patches.some((p) => gx >= p.x - 4 && gx <= p.x + p.w + 4 && gy >= p.y - 4 && gy <= p.y + p.h + 4)) {
        continue;
      }
      if (i % 3 === 0) {
        ctx.fillStyle = '#485d44';
        ctx.fillRect(gx, gy, 2, 5);
        ctx.fillRect(gx + 3, gy + 1, 2, 4);
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#6b7565' : '#4a5246';
        ctx.fillRect(gx, gy, 3, 2);
      }
    }

    // 6. Reinforcement Gate dirt openings (east trench mouth & north airfield road)
    for (const gate of level.reinforcements.gates) {
      if (gate.edge === 'east') {
        ctx.fillStyle = '#6c7465';
        ctx.fillRect(w - 42, gate.y - 22, 42, 44);
        ctx.fillStyle = '#334155';
        ctx.fillRect(w - 14, gate.y - 26, 6, 6);
        ctx.fillRect(w - 14, gate.y + 20, 6, 6);
      } else if (gate.edge === 'north') {
        ctx.fillStyle = '#757e87';
        ctx.fillRect(gate.x - 24, 0, 48, 38);
      }
    }

    // Crisp outer field frame
    ctx.strokeStyle = 'rgba(38, 48, 38, 0.62)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }

  private paintRoadblockDefenseTerrain(ctx: CanvasRenderingContext2D, level: LevelConfig): void {
    const w = level.mapSize.width;
    const h = level.mapSize.height;
    const pal = level.terrain;
    const roadColor = pal.road ?? '#8c7d65';
    const roadEdge = pal.roadEdge ?? '#756853';

    // 1. Fire-lit warm night wilderness & earthen slope base (#5c5850)
    ctx.fillStyle = pal.soil;
    ctx.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const hv = hash2d(x, y);
        if (hv < 0.16) {
          ctx.fillStyle = pal.soilDark;
          ctx.fillRect(x, y, 8, 8);
        } else if (hv > 0.86) {
          ctx.fillStyle = pal.soilLight;
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }

    // Subtle earthen hillside contour bands north & south framing the chokepoint
    ctx.fillStyle = 'rgba(72, 66, 56, 0.45)';
    ctx.fillRect(0, 0, w, 128);
    ctx.fillRect(0, h - 134, w, 134);
    for (let x = 0; x < w; x += 14) {
      const nWave = Math.floor((hash2d(x, 6.1) - 0.5) * 10);
      const sWave = Math.floor((hash2d(x, 18.7) - 0.5) * 10);
      ctx.fillStyle = '#4e4941';
      ctx.fillRect(x, 126 + nWave, 14, 5);
      ctx.fillRect(x, h - 136 + sWave, 14, 5);
      ctx.fillStyle = '#6c665c';
      ctx.fillRect(x, 122 + nWave, 14, 4);
      ctx.fillRect(x, h - 131 + sWave, 14, 4);
    }

    // Northern flank narrow shoulder dirt path (courier dispatch route!)
    ctx.fillStyle = 'rgba(130, 118, 98, 0.46)';
    ctx.fillRect(120, 134, w - 120, 36);
    ctx.fillStyle = 'rgba(92, 82, 66, 0.34)';
    for (let x = 132; x < w - 16; x += 14) {
      ctx.fillRect(x, 146, 8, 2);
      ctx.fillRect(x + 4, 158, 7, 2);
    }

    // 2. Vertical dry drainage gully / ravine crossing mid-map beneath the wooden roadblock bridge
    const gullyX = 602;
    const gullyW = 64;
    ctx.fillStyle = '#48433b';
    ctx.fillRect(gullyX - 8, 0, gullyW + 16, h);
    ctx.fillStyle = '#38342e';
    ctx.fillRect(gullyX, 0, gullyW, h);
    ctx.fillStyle = '#2d2b26';
    ctx.fillRect(gullyX + 12, 0, gullyW - 24, h);
    // Faint shallow rainwater trickle & bank pebbles in gully
    ctx.fillStyle = 'rgba(75, 107, 130, 0.38)';
    ctx.fillRect(gullyX + 24, 0, 16, h);
    for (let y = 8; y < h; y += 16) {
      const gx = gullyX + 6 + Math.floor(hash2d(3.3, y) * 10);
      ctx.fillStyle = '#575248';
      ctx.fillRect(gx, y, 5, 4);
      ctx.fillRect(gullyX + gullyW - 12, y + 6, 5, 4);
    }

    // 3. Wide, clear gravel highway (#8c7d65) spanning left-to-right (y: 284..516)
    const roadY = 284;
    const roadH = 232;
    // Gravel embankment shoulder lips
    ctx.fillStyle = roadEdge;
    ctx.fillRect(0, roadY - 12, w, roadH + 24);
    ctx.fillStyle = roadColor;
    ctx.fillRect(0, roadY, w, roadH);

    // Subtle crushed-stone surface variation & dual truck wheel ruts
    for (let i = 0; i < 320; i++) {
      const rx = Math.floor(hash2d(i * 4.3, 19.7) * w);
      const ry = roadY + 4 + Math.floor(hash2d(33.1, i * 7.1) * (roadH - 8));
      ctx.fillStyle = i % 3 === 0 ? '#9c8d74' : i % 3 === 1 ? '#7d6f59' : '#a8997e';
      ctx.fillRect(rx, ry, 4, 2);
    }
    ctx.fillStyle = 'rgba(84, 73, 56, 0.34)';
    const rutYs = [roadY + 34, roadY + 62, roadY + roadH - 66, roadY + roadH - 38];
    for (const ry of rutYs) {
      for (let x = 6; x < w - 6; x += 12) {
        ctx.fillRect(x, ry, 8, 3);
      }
    }
    // Faint faded center gravel crown ridge
    ctx.fillStyle = 'rgba(176, 162, 136, 0.34)';
    for (let x = 22; x < w - 22; x += 48) {
      ctx.fillRect(x, roadY + roadH / 2 - 2, 24, 4);
    }

    // Roadside wooden mileage/guard stakes framing the highway shoulders
    for (let x = 180; x < w - 40; x += 130) {
      if (x >= gullyX - 24 && x <= gullyX + gullyW + 24) continue;
      ctx.fillStyle = '#4a3522';
      ctx.fillRect(x, roadY - 14, 6, 8);
      ctx.fillRect(x, roadY + roadH + 6, 6, 8);
      ctx.fillStyle = '#d6c7ad';
      ctx.fillRect(x + 1, roadY - 13, 4, 3);
      ctx.fillRect(x + 1, roadY + roadH + 7, 4, 3);
    }

    // Friendly sandbag defensive zone subtle ground wear (mid-left highway)
    ctx.fillStyle = 'rgba(116, 102, 82, 0.24)';
    ctx.fillRect(198, 232, 224, 344);

    // 4. Scattered wild dry grass tufts & hillside stones outside highway
    for (let i = 0; i < 200; i++) {
      const gx = 18 + Math.floor(hash2d(i * 6.3, 41.9) * (w - 36));
      const gy = 16 + Math.floor(hash2d(57.1, i * 5.1) * (h - 32));
      if (gy >= roadY - 14 && gy <= roadY + roadH + 14) continue;
      if (gx >= gullyX - 10 && gx <= gullyX + gullyW + 10) continue;
      if (i % 3 === 0) {
        ctx.fillStyle = '#4e5440';
        ctx.fillRect(gx, gy, 2, 5);
        ctx.fillRect(gx + 3, gy + 1, 2, 4);
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#6e695f' : '#4a463f';
        ctx.fillRect(gx, gy, 3, 2);
      }
    }

    // 5. Eastern reinforcement approach markers (from burning Yangmingbao Airfield!)
    for (const gate of level.reinforcements.gates) {
      ctx.fillStyle = 'rgba(234, 88, 12, 0.22)';
      ctx.fillRect(w - 30, gate.y - 24, 30, 48);
      ctx.fillStyle = '#3b281c';
      ctx.fillRect(w - 14, gate.y - 28, 6, 6);
      ctx.fillRect(w - 14, gate.y + 22, 6, 6);
    }

    // Crisp outer field frame
    ctx.strokeStyle = 'rgba(48, 42, 36, 0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }

  private paintFireBreakoutTerrain(ctx: CanvasRenderingContext2D, level: LevelConfig): void {
    const w = level.mapSize.width;
    const h = level.mapSize.height;
    const pal = level.terrain;
    const roadY = 304;
    const roadH = 192;
    const riverX = level.waterZones?.[0]?.x ?? 1320;

    // 1. Mid-corridor base: clear countryside dark gray-green soil (#5c6658)
    ctx.fillStyle = pal.soil;
    ctx.fillRect(0, 0, w, h);

    // 2. Left burning airfield edge (x: 0..420) warm scorched soil #5e4b42 with organic dither blend
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const hv = hash2d(x * 0.85, y * 0.85);
        const edgeJitter = (hash2d(x * 0.23, y * 0.41) - 0.5) * 76;
        if (x < 412 + edgeJitter) {
          // Warm fire-lit scorched earth (#5e4b42)
          ctx.fillStyle = hv < 0.2 ? '#4d3c34' : hv > 0.84 ? '#6e594d' : '#5e4b42';
          ctx.fillRect(x, y, 8, 8);
          if (hv > 0.93) {
            ctx.fillStyle = '#382a23';
            ctx.fillRect(x + 2, y + 2, 4, 4);
          }
        } else if (x >= riverX - 88) {
          // Riverbank damp pale sandy earth leading to Hutuo River
          ctx.fillStyle = hv < 0.22 ? '#61675e' : hv > 0.82 ? '#787e72' : '#6c7267';
          ctx.fillRect(x, y, 8, 8);
        } else {
          // Mid countryside soil texture (#5c6658)
          if (hv < 0.17) {
            ctx.fillStyle = pal.soilDark;
            ctx.fillRect(x, y, 8, 8);
          } else if (hv > 0.86) {
            ctx.fillStyle = pal.soilLight;
            ctx.fillRect(x, y, 4, 4);
          }
        }
      }
    }

    // Subtle scorched apron edge strips on far-left airfield perimeter
    ctx.fillStyle = 'rgba(42, 30, 24, 0.34)';
    ctx.fillRect(0, 0, 148, h);
    ctx.fillStyle = 'rgba(234, 88, 12, 0.08)';
    ctx.fillRect(0, 0, 310, h);

    // 3. Breakout countryside dirt road running West (airfield edge) -> East (Hutuo riverbank)
    const roadEndX = riverX - 18;
    ctx.fillStyle = '#756854';
    ctx.fillRect(0, roadY - 8, roadEndX, roadH + 16);
    ctx.fillStyle = '#8e806a';
    ctx.fillRect(0, roadY, roadEndX, roadH);
    // Scorched overlay tint on left stretch of road near burning airfield
    const roadBurnGrad = ctx.createLinearGradient(0, 0, 390, 0);
    roadBurnGrad.addColorStop(0, 'rgba(72, 46, 35, 0.42)');
    roadBurnGrad.addColorStop(1, 'rgba(72, 46, 35, 0)');
    ctx.fillStyle = roadBurnGrad;
    ctx.fillRect(0, roadY - 8, 390, roadH + 16);

    // Road pebbles & truck tire tracks
    for (let i = 0; i < 360; i++) {
      const rx = Math.floor(hash2d(i * 4.7, 17.3) * roadEndX);
      const ry = roadY + 4 + Math.floor(hash2d(31.9, i * 6.9) * (roadH - 8));
      ctx.fillStyle = i % 3 === 0 ? '#9c8e76' : i % 3 === 1 ? '#7d705b' : '#a89a81';
      ctx.fillRect(rx, ry, 4, 2);
    }
    ctx.fillStyle = 'rgba(78, 67, 52, 0.32)';
    const rutYs = [roadY + 34, roadY + 62, roadY + roadH - 64, roadY + roadH - 36];
    for (const ry of rutYs) {
      for (let x = 8; x < roadEndX - 12; x += 14) {
        ctx.fillRect(x, ry, 9, 3);
      }
    }
    // Faint northern dirt side-path leading toward the hidden final film reel
    ctx.fillStyle = 'rgba(136, 124, 102, 0.42)';
    ctx.fillRect(740, 138, 76, roadY - 138);

    // 4. Right side: Hutuo River shallow pre-dawn water (#4b6b82) echoing Level 2
    if (level.waterZones) {
      for (const wz of level.waterZones) {
        // Damp wet sand bank fringe
        ctx.fillStyle = '#5a635e';
        ctx.fillRect(wz.x - 14, wz.y, 18, wz.h);
        // Main river water body (#4b6b82)
        ctx.fillStyle = '#4b6b82';
        ctx.fillRect(wz.x, wz.y, wz.w, wz.h);
        // Shallow brighter shoal strip along the western shore
        ctx.fillStyle = '#5c7e96';
        ctx.fillRect(wz.x + 2, wz.y, 26, wz.h);
        // Deeper blue-slate channel on far eastern edge
        ctx.fillStyle = '#3f5c72';
        ctx.fillRect(wz.x + wz.w - 42, wz.y, 42, wz.h);

        // Soft organic shoreline scallops & foam highlights
        for (let sy = wz.y + 6; sy < wz.y + wz.h - 10; sy += 14) {
          const jitter = Math.floor((hash2d(sy * 0.4, 9.1) - 0.5) * 10);
          ctx.fillStyle = '#4b6b82';
          ctx.fillRect(wz.x - 4 + jitter, sy, 10, 12);
          ctx.fillStyle = 'rgba(219, 234, 254, 0.34)';
          ctx.fillRect(wz.x + 4 + jitter, sy + 2, 3, 8);
        }
        // Subtle water surface ripples
        for (let i = 0; i < 85; i++) {
          const rx = wz.x + 12 + Math.floor(hash2d(i * 5.7, 23.1) * (wz.w - 24));
          const ry = wz.y + 10 + Math.floor(hash2d(41.3, i * 8.3) * (wz.h - 20));
          ctx.fillStyle = i % 2 === 0 ? 'rgba(224, 242, 254, 0.24)' : 'rgba(51, 78, 99, 0.36)';
          ctx.fillRect(rx, ry, 2, 12 + (i % 8));
        }
      }
    }

    // 5. Sorghum ruins & riverbank reed patches
    if (level.sorghumPatches) {
      for (const patch of level.sorghumPatches) {
        const isReed = patch.x > 1180;
        ctx.fillStyle = isReed ? '#48664e' : '#4d6b47';
        ctx.fillRect(patch.x, patch.y, patch.w, patch.h);
        ctx.strokeStyle = isReed ? '#37503d' : '#3d5838';
        ctx.lineWidth = 2;
        ctx.strokeRect(patch.x + 1, patch.y + 1, patch.w - 2, patch.h - 2);

        for (let py = patch.y + 6; py < patch.y + patch.h - 6; py += 12) {
          for (let px = patch.x + 6; px < patch.x + patch.w - 6; px += 11) {
            const h1 = hash2d(px * 0.7, py * 0.7);
            if (h1 < 0.2) continue;
            const ox = Math.floor((h1 - 0.5) * 4);
            ctx.fillStyle = isReed ? '#354f3a' : '#3c5737';
            ctx.fillRect(px + ox, py + 2, 2, 7);
            ctx.fillStyle = isReed ? '#8fa87a' : '#a8bf6e';
            ctx.fillRect(px + ox - 1, py - 1, 4, 3);
          }
        }
      }
    }

    // 6. Scattered ruins stones, burnt grass tufts & wooden mileage stakes
    for (let i = 0; i < 240; i++) {
      const gx = 20 + Math.floor(hash2d(i * 6.7, 43.1) * (riverX - 48));
      const gy = 18 + Math.floor(hash2d(59.3, i * 5.9) * (h - 36));
      if (gy >= roadY - 12 && gy <= roadY + roadH + 12) continue;
      if (gx < 410) {
        // Charred rubble flecks near burning airfield
        ctx.fillStyle = i % 3 === 0 ? '#3a2c25' : '#6c584c';
        ctx.fillRect(gx, gy, 3, 2);
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#4d5b44' : '#6f7868';
        ctx.fillRect(gx, gy, 2, 4);
      }
    }

    // 7. West pursuit entry markers along left burning edge
    for (const gate of level.reinforcements.gates) {
      if (gate.edge === 'west') {
        ctx.fillStyle = 'rgba(234, 88, 12, 0.24)';
        ctx.fillRect(0, gate.y - 24, 28, 48);
        ctx.fillStyle = '#3b2419';
        ctx.fillRect(6, gate.y - 28, 6, 6);
        ctx.fillRect(6, gate.y + 22, 6, 6);
      }
    }

    // Crisp outer field frame
    ctx.strokeStyle = 'rgba(44, 48, 42, 0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }

  public render(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const scaleX = ctx.canvas.width / Math.max(1, engine.viewWidth);
    const scaleY = ctx.canvas.height / Math.max(1, engine.viewHeight);
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.imageSmoothingEnabled = true;

    ctx.save();

    // Apply 2D camera scroll + tactical shake
    const sx = Math.round(-engine.cameraX + engine.shakeX);
    const sy = Math.round(-engine.cameraY + engine.shakeY);
    ctx.translate(sx, sy);

    // 1. Static bright moonlit airfield / dusk road / river shoal / fire-to-river terrain
    ctx.drawImage(this.ensureTerrainCache(engine.currentLevel), 0, 0);

    // 1b. Animated drifting moonlit river shimmer highlights (Level 2 Hutuo River)
    if (engine.waterZones.length > 0) {
      this.drawRiverWaterAnimation(ctx, engine);
    }

    // 2. Charred blast craters, destroyed sandbag rubble patches, exploded barrel wrecks, blood, debris & brass casings
    for (const sc of engine.scorches) {
      this.drawScorch(ctx, sc, engine.time);
    }
    for (const o of engine.obstacles) {
      if (o.destroyed && o.kind === 'sandbag') {
        this.drawDestroyedSandbag(ctx, o);
      }
    }
    for (const b of engine.barrels) {
      if (b.state === 'exploded') {
        this.drawDestroyedBarrel(ctx, b, engine.time);
      }
    }
    this.drawBloodAndCasings(ctx, engine);

    // 2b. Level 5 collapsible wooden roadblock bridge & left evacuation wooden bridge
    if (engine.roadblockBridge) {
      this.drawRoadblockBridge(ctx, engine);
    }
    if (engine.defenseBridge) {
      this.drawDefenseBridge(ctx, engine);
    }

    // 3. Extraction zone / Level 5 West Defense Line, north fence breach, recon points & fuel depot stencil
    this.drawNorthBreach(ctx, engine);
    if (engine.isDefenseLevel()) {
      this.drawDefenseLine(ctx, engine);
    } else if (!engine.isEndlessLevel()) {
      this.drawExtractionZone(ctx, engine);
    }
    this.drawReconPoints(ctx, engine);
    this.drawFuelDepotStencil(ctx, engine);

    // 3b. Ground pulsing dashed interaction rings (beneath units for clean readability)
    if (engine.phase === 'PLAYING') {
      this.drawInteractRings(ctx, engine);
    }

    // 4. Downed enemy silhouettes, dropped battlefield loot (medkits/ammo), & officer intel clues
    for (const e of engine.enemies) {
      if (!e.alive) {
        this.drawDownedEnemy(ctx, e);
      }
    }
    this.drawLootItems(ctx, engine);
    this.drawIntelClues(ctx, engine);

    // 5. Raycasted enemy vision cones (white/flashlight when stealth, red when alerted)
    const visionBlockers = engine.getVisionBlockers();
    const lightsPowered =
      engine.powerOutageTimer <= 0 ||
      (engine.powerFlickerTimer > 0 && Math.floor(engine.time * 28) % 2 === 0);

    const searchlightPolys: Array<{ sl: Searchlight; poly: Vec2[] }> = lightsPowered
      ? engine.searchlights.map((sl) => ({
          sl,
          poly: buildVisionPolygon(sl.x, sl.y, sl.angle, sl.fov, sl.range, visionBlockers, 32),
        }))
      : [];

    const isFlashlightStyle =
      engine.currentLevel.terrainStyle === 'sorghum_road' ||
      engine.currentLevel.terrainStyle === 'river_crossing';
    for (const e of engine.enemies) {
      if (e.alive) {
        this.drawEnemyVisionCone(ctx, e, visionBlockers, isFlashlightStyle);
      }
    }
    if (engine.bunkers.length > 0) {
      this.drawBunkerVisionCones(ctx, engine, visionBlockers);
    }

    // 6. Standing sandbags (intact or damaged <50%), crates, rocks, fence wire, watchtower bases, and Generator
    const isRiverStyle = engine.currentLevel.terrainStyle === 'river_crossing';
    for (const o of engine.obstacles) {
      if (!o.destroyed) {
        this.drawObstacle(ctx, o, isRiverStyle);
      }
    }
    if (engine.wireBreaches.length > 0) {
      this.drawWireBreaches(ctx, engine);
    }
    this.drawGenerator(ctx, engine);
    if (engine.ammoDepot) {
      this.drawAmmoDepot(ctx, engine);
    }
    this.drawCoreIntelBox(ctx, engine);
    this.drawDogPost(ctx, engine);

    // 7. Parked Enemy Aircraft (bright silver-gray #cbd5e1 with vivid red roundels) & MG Bunkers & Burning Wrecks
    for (const a of engine.aircraft) {
      this.drawAircraft(ctx, a, engine.time);
    }
    if (engine.bunkers.length > 0) {
      this.drawBunkers(ctx, engine);
    }
    if (engine.burningWrecks.length > 0) {
      this.drawBurningWrecks(ctx, engine);
    }

    // 8. Intact/igniting red oil barrels
    for (const b of engine.barrels) {
      if (b.state !== 'exploded') {
        this.drawBarrel(ctx, b, engine.time);
      }
    }

    // 9. Living enemies & Level 5 Armored Truck
    for (const e of engine.enemies) {
      if (e.alive) {
        this.drawEnemy(ctx, e, engine.takedownCandidate === e, engine.time);
      }
    }
    if (engine.armoredTruck && engine.armoredTruck.alive) {
      this.drawArmoredTruck(ctx, engine);
    }

    // 9b. Level 6 Wounded Escort Ally (林小栓)
    if (engine.woundedAlly) {
      this.drawWoundedAlly(ctx, engine);
    }

    // 10. Player (#60a5fa bright slate-blue raider) + roll afterimages + foot stamina arc
    this.drawPlayer(ctx, engine);

    // 10b. Subtle swaying sorghum tassel highlights over player/terrain in sorghum chapters
    if (engine.sorghumPatches.length > 0) {
      this.drawSorghumSwayOverlay(ctx, engine);
    }

    // 11. Watchtower lamp tops
    for (const sl of engine.searchlights) {
      this.drawSearchlightLamp(ctx, sl, lightsPowered);
    }

    // 12. Whisper-light moonlit tint ONLY (strictly <= 0.11 alpha, 0 in dusk Level 1, Level 5, Level 6!)
    this.drawMoonlightTint(ctx, engine);

    // 12b. Subtle horizon fireglows & Level 6 Advancing Fire Front wall
    if (engine.currentLevel.terrainStyle === 'roadblock_defense') {
      this.drawRightEdgeFireglow(ctx, engine);
    } else if (engine.currentLevel.terrainStyle === 'fire_breakout') {
      this.drawBreakoutEdgeGlows(ctx, engine);
    }
    if (engine.currentLevel.advancingFireFront && engine.fireFrontX > -20) {
      this.drawAdvancingFireFront(ctx, engine);
    }

    // 13. Warm-yellow sweeping searchlight beams & aircraft warning glows
    for (const item of searchlightPolys) {
      this.drawSearchlightBeam(ctx, item.sl, item.poly, engine.searchlightExposure, engine.time);
    }
    this.drawAircraftBeaconsGlow(ctx, engine);

    // 13b. Enemy telegraphs (infantry 0.4s red aim-line, officer whistle rings), grenades & Level 6 mortar zones
    this.drawEnemyTelegraphs(ctx, engine, visionBlockers);
    this.drawGrenades(ctx, engine);
    if (engine.mortarStrikes.length > 0) {
      this.drawMortarStrikes(ctx, engine);
    }

    // 13c. 2-second reinforcement spawn gate red "!" warning beacons
    this.drawReinforcementWarning(ctx, engine);

    // 14. Bullets & bright tracers
    this.drawBullets(ctx, engine);

    // 15. Multi-layer orange-white explosion rings & fire/smoke particles
    this.drawWavesAndParticles(ctx, engine);

    // 16. World-space minimalist pixel [E] icons & progress bars
    if (engine.phase === 'PLAYING') {
      this.drawWorldPrompts(ctx, engine);
    }

    // 17. Floating combat callouts & lightweight character overhead speech bubbles
    this.drawFloatingTexts(ctx, engine);
    this.drawSpeechBubbles(ctx, engine);

    ctx.restore();

    // 18. Clean screen-space combat cues (NO dark vignette!) + tactical crosshair
    this.drawScreenOverlays(ctx, engine);
  }

  private drawBloodAndCasings(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();
    for (const bd of engine.bloodDecals) {
      ctx.globalAlpha = bd.alpha;
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(Math.round(bd.x), Math.round(bd.y), bd.size, bd.size);
    }
    // Persistent sandbag grit & rubble scraps (capped with casings at 400)
    for (const d of engine.groundDebris) {
      ctx.save();
      ctx.globalAlpha = d.alpha;
      ctx.translate(Math.round(d.x), Math.round(d.y));
      ctx.rotate(d.angle);
      ctx.fillStyle = d.color;
      ctx.fillRect(-Math.floor(d.w / 2), -Math.floor(d.h / 2), d.w, d.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // Persistent tiny brass shell casings (with parabolic airborne bounce)
    for (const c of engine.casings) {
      const cx = Math.round(c.x);
      const cy = Math.round(c.y);
      if (c.z > 0.5) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.fillRect(cx - 1, cy + 1, 3, 2);
      }
      ctx.save();
      ctx.translate(cx, Math.round(cy - c.z));
      ctx.rotate(c.angle);
      ctx.fillStyle = c.isBrass ? '#eab308' : '#ca8a04';
      ctx.fillRect(-2, -1, 4, 2);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-1, -1, 2, 1);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawDestroyedSandbag(ctx: CanvasRenderingContext2D, o: Obstacle): void {
    ctx.save();
    const cx = Math.round(o.x + o.w / 2);
    const cy = Math.round(o.y + o.h / 2);

    // Subtle scorched & spilled sand footprint on the ground (walkable breach)
    ctx.fillStyle = 'rgba(30, 26, 22, 0.36)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, o.w * 0.52 + 4, o.h * 0.52 + 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Scattered loose sand and torn burlap scraps
    const horizontal = o.w >= o.h;
    const count = horizontal ? Math.floor(o.w / 7) : Math.floor(o.h / 7);
    for (let i = 0; i < count; i++) {
      const h1 = hash2d(o.damageSeed + i * 3.7, 11.3);
      const h2 = hash2d(19.1, o.damageSeed + i * 5.9);
      const rx = Math.round(o.x - 3 + h1 * (o.w + 6));
      const ry = Math.round(o.y - 3 + h2 * (o.h + 6));
      ctx.fillStyle = i % 3 === 0 ? '#5c4e38' : i % 3 === 1 ? '#8c7651' : '#3a332b';
      ctx.fillRect(rx, ry, 4 + (i % 3), 3 + (i % 2));
    }

    // Small charred core grit
    ctx.fillStyle = 'rgba(20, 18, 16, 0.48)';
    ctx.fillRect(cx - (horizontal ? 14 : 6), cy - (horizontal ? 5 : 14), horizontal ? 28 : 12, horizontal ? 10 : 28);
    ctx.restore();
  }

  private drawDestroyedBarrel(ctx: CanvasRenderingContext2D, b: Barrel, time: number): void {
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(b.wreckAngle);

    // Crushed blackened steel barrel husk & split metal ribs
    ctx.fillStyle = '#1e242c';
    ctx.fillRect(-10, -7, 19, 13);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-8, -5, 7, 9);
    ctx.fillRect(2, -4, 6, 7);
    // Torn charred crimson paint remnant
    ctx.fillStyle = '#5c1919';
    ctx.fillRect(-4, -5, 5, 4);
    ctx.fillRect(1, 1, 5, 3);
    // Bent rim scraps
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-12, -3, 3, 6);
    ctx.fillRect(9, -6, 3, 5);

    // Subtle occasional ember glow on the twisted scrap metal
    const ember = Math.sin(time * 7 + b.x * 0.13);
    if (ember > 0.45) {
      ctx.fillStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.fillRect(-2, -1, 3, 3);
    }
    ctx.restore();
  }

  private drawLootItems(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const item of engine.lootItems) {
      if (item.collected) continue;
      this.drawSingleLootItem(ctx, item, engine.time, engine.player.hp >= engine.player.maxHp);
    }
  }

  private drawSingleLootItem(
    ctx: CanvasRenderingContext2D,
    item: LootItem,
    time: number,
    playerFullHp: boolean
  ): void {
    const x = Math.round(item.x);
    const y = Math.round(item.y);
    const breathe = 0.5 + 0.5 * Math.sin(time * 4.8 + item.spawnTime);
    const bob = Math.sin(time * 4.2 + item.spawnTime) * 1.5;

    ctx.save();
    // Soft gentle breathing halo ring so drops stand out cleanly in firefights
    const haloR = 15 + breathe * 4.5;
    const halo = ctx.createRadialGradient(x, y, 2, x, y, haloR);
    if (item.kind === 'medkit') {
      halo.addColorStop(0, `rgba(254, 202, 202, ${0.34 + breathe * 0.22})`);
      halo.addColorStop(0.65, `rgba(239, 68, 68, ${0.14 + breathe * 0.12})`);
      halo.addColorStop(1, 'rgba(239, 68, 68, 0)');
    } else {
      halo.addColorStop(0, `rgba(254, 240, 138, ${0.36 + breathe * 0.22})`);
      halo.addColorStop(0.65, `rgba(163, 230, 53, ${0.14 + breathe * 0.12})`);
      halo.addColorStop(1, 'rgba(163, 230, 53, 0)');
    }
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle breathing thin outline circle
    ctx.strokeStyle =
      item.kind === 'medkit'
        ? `rgba(254, 226, 226, ${0.32 + breathe * 0.32})`
        : `rgba(253, 224, 71, ${0.34 + breathe * 0.34})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(x, y, 12 + breathe * 2.5, 0, Math.PI * 2);
    ctx.stroke();

    // Soft elliptical contact shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 7, 8, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(x, Math.round(y + bob));

    if (item.kind === 'medkit') {
      // 【急救包】: Crisp white square with bold red cross
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-7, -6, 14, 12);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-7, -6, 14, 12);
      // Top handle
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-3, -8, 6, 2);
      // Vivid red cross
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-2, -4, 4, 8);
      ctx.fillRect(-4, -2, 8, 4);
    } else {
      // 【弹药箱】: Army-green iron box with bright yellow border & brass clasp
      ctx.fillStyle = '#3f6212';
      ctx.fillRect(-8, -6, 16, 12);
      ctx.fillStyle = '#4d7c0f';
      ctx.fillRect(-6, -4, 12, 8);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-8, -6, 16, 12);
      // Lid seam & brass latches
      ctx.fillStyle = '#1a2e05';
      ctx.fillRect(-7, -1, 14, 2);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-4, -2, 2, 4);
      ctx.fillRect(2, -2, 2, 4);
    }
    ctx.restore();

    // Compact readable ground tag
    ctx.save();
    ctx.font = 'bold 9px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    const label =
      item.kind === 'medkit' ? (playerFullHp ? '急救包(满)' : '急救包') : '弹药箱';
    const w = item.kind === 'medkit' && playerFullHp ? 48 : 34;
    ctx.fillRect(x - w / 2, y + 10, w, 12);
    ctx.fillStyle = item.kind === 'medkit' ? '#fecaca' : '#fde047';
    ctx.fillText(label, x, y + 19);
    ctx.restore();
  }

  private drawScorch(ctx: CanvasRenderingContext2D, sc: ScorchMark, time: number): void {
    const x = Math.round(sc.x);
    const y = Math.round(sc.y);
    ctx.save();
    ctx.globalAlpha = sc.alpha;

    // Jagged soot outer blast halo
    ctx.fillStyle = '#070a10';
    ctx.beginPath();
    ctx.arc(x, y, sc.radius, 0, Math.PI * 2);
    ctx.fill();

    // Radial charred pixel blast marks
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + sc.seed;
      const distOut = sc.radius * 0.82;
      ctx.fillRect(
        Math.round(x + Math.cos(a) * distOut - 4),
        Math.round(y + Math.sin(a) * distOut - 4),
        8,
        8
      );
    }

    // Inner crater rim & pit
    ctx.fillStyle = '#181414';
    ctx.beginPath();
    ctx.arc(x, y, sc.radius * 0.62, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(x, y, sc.radius * 0.36, 0, Math.PI * 2);
    ctx.fill();

    // Hot flickering ember pixels inside fresh blast craters
    if (sc.burnTimer > 0) {
      const heat = Math.min(1, sc.burnTimer / 6);
      const flick = 0.55 + 0.45 * Math.sin(time * 15 + sc.seed);
      ctx.globalAlpha = heat * flick;
      ctx.fillStyle = '#f97316';
      ctx.fillRect(x - 6, y - 3, 5, 4);
      ctx.fillRect(x + 2, y + 1, 4, 4);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(x - 4, y - 2, 3, 2);
    }

    ctx.restore();
  }

  private drawNorthBreach(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const breach = engine.currentLevel.northBreach;
    if (!breach) return;
    const bx = breach.x;
    const bw = breach.w;
    ctx.save();

    if (engine.northBreachOpen) {
      const pulse = 0.5 + 0.5 * Math.sin(engine.time * 7);
      // Clear cut opening through north fence & grass strip
      ctx.fillStyle = '#6f7c72';
      ctx.fillRect(bx, 0, bw, 38);
      ctx.fillStyle = `rgba(34, 197, 94, ${0.24 + pulse * 0.2})`;
      ctx.fillRect(bx, 0, bw, 146);

      // Cut wire posts with bright green flare beacons
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx - 6, 6, 6, 10);
      ctx.fillRect(bx + bw, 6, 6, 10);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(bx - 5, 8, 4, 6);
      ctx.fillRect(bx + bw + 1, 8, 4, 6);

      // Animated upward green escape chevrons inside north breach corridor
      const cx = bx + bw / 2;
      for (let i = 0; i < 3; i++) {
        const yOff = ((engine.time * 48 + i * 38) % 114);
        const cy = 132 - yOff;
        const alpha = Math.sin((yOff / 114) * Math.PI) * 0.9;
        ctx.strokeStyle = `rgba(74, 222, 128, ${alpha})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - 12, cy + 6);
        ctx.lineTo(cx, cy - 5);
        ctx.lineTo(cx + 12, cy + 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawFuelDepotStencil(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    // Only show Level 4 aviation fuel depot hazard zone on airfield map
    if (engine.currentLevel.terrainStyle && engine.currentLevel.terrainStyle !== 'airfield') {
      return;
    }
    const hasDepotBarrel = engine.barrels.some((b) => b.isFuelDepot && b.state !== 'exploded');
    if (!hasDepotBarrel) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(926, 338, 38, 96);
    ctx.setLineDash([]);
    ctx.font = 'bold 10px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(916, 437, 58, 15);
    ctx.fillStyle = '#fde047';
    ctx.fillText('航空油库', 945, 448);
    ctx.restore();
  }

  private drawInteractRings(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 6.5);
    const rot = engine.time * 1.1;

    const drawRing = (cx: number, cy: number, r: number, color: string, fillAlpha = 0.1) => {
      ctx.save();
      ctx.translate(Math.round(cx), Math.round(cy));
      ctx.fillStyle = color.replace('1)', `${fillAlpha})`);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(rot);
      ctx.strokeStyle = color.replace('1)', `${0.58 + pulse * 0.36})`);
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, r + pulse * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    };

    // 1. Power Generator soft yellow dashed ring when player approaches
    if (engine.generator && !engine.generator.destroyed) {
      const gx = engine.generator.x + engine.generator.w / 2;
      const gy = engine.generator.y + engine.generator.h / 2;
      const d = dist(engine.player.x, engine.player.y, gx, gy);
      if (d < 130) {
        drawRing(gx, gy, engine.generatorCandidate ? 32 : 28, 'rgba(250, 204, 21, 1)', 0.14);
      }
    }

    // 1b. Recon Survey Points pulsing tactical rings
    for (const rp of engine.reconPoints) {
      if (rp.marked) continue;
      const d = dist(engine.player.x, engine.player.y, rp.x, rp.y);
      if (d < 170) {
        drawRing(rp.x, rp.y, engine.reconCandidate === rp ? 34 : 28, 'rgba(56, 189, 248, 1)', 0.14);
      }
    }

    // 2. Intact Aircraft yellow dashed ring when player approaches
    for (const a of engine.aircraft) {
      if (a.state !== 'intact') continue;
      const d = dist(engine.player.x, engine.player.y, a.x, a.y);
      if (d < 145) {
        drawRing(a.x, a.y, engine.plantCandidate === a ? 58 : 54, 'rgba(250, 204, 21, 1)', 0.08);
      }
    }

    // 3. Nearby Oil Barrel soft yellow dashed ring
    if (engine.barrelCandidate) {
      drawRing(engine.barrelCandidate.x, engine.barrelCandidate.y, 24, 'rgba(251, 191, 36, 1)', 0.16);
    }

    // 4. Dropped Officer Intel Clues soft green dashed ring
    for (const c of engine.clues) {
      if (c.collected) continue;
      drawRing(c.x, c.y, engine.clueCandidate === c ? 26 : 20, 'rgba(74, 222, 128, 1)', 0.16);
    }

    // 5. Optional High-Value Core Intel Box golden dashed ring when player approaches
    if (!engine.coreIntelBox.stolen) {
      const ix = engine.coreIntelBox.x + engine.coreIntelBox.w / 2;
      const iy = engine.coreIntelBox.y + engine.coreIntelBox.h / 2;
      const d = dist(engine.player.x, engine.player.y, ix, iy);
      if (d < 165) {
        drawRing(ix, iy, engine.coreIntelCandidate ? 29 : 24, 'rgba(250, 204, 21, 1)', 0.18);
      }
    }

    // 6. Level 3 Barbed-wire weak-point cutting rings
    for (const wb of engine.wireBreaches) {
      if (wb.cut) continue;
      const cx = wb.x + wb.w / 2;
      const cy = wb.y + wb.h / 2;
      const d = dist(engine.player.x, engine.player.y, cx, cy);
      if (d < 145) {
        drawRing(cx, cy, engine.wireCutCandidate === wb ? 32 : 26, 'rgba(250, 204, 21, 1)', 0.14);
      }
    }

    // 7. Level 3 MG Bunker flank/rear demolition rings
    for (const bk of engine.bunkers) {
      if (bk.state !== 'intact') continue;
      const cx = bk.x + bk.w / 2;
      const cy = bk.y + bk.h / 2;
      const d = dist(engine.player.x, engine.player.y, cx, cy);
      if (d < 145) {
        const ringColor =
          engine.bunkerFrontWarning === bk
            ? 'rgba(239, 68, 68, 1)'
            : 'rgba(250, 204, 21, 1)';
        drawRing(cx, cy, engine.bunkerPlantCandidate === bk ? 44 : 40, ringColor, 0.1);
      }
    }

    // 8. Level 6 Wounded Ally assist interaction ring
    if (engine.woundedAlly && engine.woundedAlly.hp > 0 && engine.woundedAlly.boostCooldown <= 0) {
      const a = engine.woundedAlly;
      const d = dist(engine.player.x, engine.player.y, a.x, a.y);
      if (d < 105) {
        drawRing(a.x, a.y, engine.allyAssistCandidate ? 27 : 22, 'rgba(74, 222, 128, 1)', 0.14);
      }
    }
  }

  private drawReconPoints(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (engine.reconPoints.length === 0) return;
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 4.5);

    for (const rp of engine.reconPoints) {
      this.drawSingleReconPoint(ctx, rp, pulse, engine.reconCandidate === rp);
    }
  }

  private drawSingleReconPoint(
    ctx: CanvasRenderingContext2D,
    rp: ReconPoint,
    pulse: number,
    isActive: boolean
  ): void {
    const x = Math.round(rp.x);
    const y = Math.round(rp.y);
    const r = rp.radius;

    ctx.save();
    if (rp.marked) {
      // Completed green survey stamp
      ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
      ctx.beginPath();
      ctx.arc(x, y, r - 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r - 4, 0, Math.PI * 2);
      ctx.stroke();

      // Checkmark pixel icon
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x - 2, y + 5);
      ctx.lineTo(x + 8, y - 6);
      ctx.stroke();

      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(x - 34, y + r - 2, 68, 14);
      ctx.fillStyle = '#86efac';
      ctx.fillText(`✓ ${rp.shortLabel}`, x, y + r + 8);
    } else {
      // Unmarked recon viewfinder box (sky-gold tactical survey frame)
      const box = 22 + (isActive ? 2 : 0);
      ctx.fillStyle = isActive
        ? `rgba(56, 189, 248, ${0.18 + pulse * 0.1})`
        : `rgba(250, 204, 21, ${0.12 + pulse * 0.08})`;
      ctx.fillRect(x - box, y - box, box * 2, box * 2);

      // Viewfinder corner brackets
      const cLen = 9;
      ctx.fillStyle = isActive ? '#38bdf8' : '#fde047';
      ctx.fillRect(x - box, y - box, cLen, 2);
      ctx.fillRect(x - box, y - box, 2, cLen);
      ctx.fillRect(x + box - cLen, y - box, cLen, 2);
      ctx.fillRect(x + box - 2, y - box, 2, cLen);
      ctx.fillRect(x - box, y + box - 2, cLen, 2);
      ctx.fillRect(x - box, y + box - cLen, 2, cLen);
      ctx.fillRect(x + box - cLen, y + box - 2, cLen, 2);
      ctx.fillRect(x + box - 2, y + box - cLen, 2, cLen);

      // Minimalist pixel camera / survey sight icon in center
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x - 8, y - 5, 16, 11);
      ctx.fillStyle = isActive ? '#7dd3fc' : '#fef08a';
      ctx.fillRect(x - 7, y - 4, 14, 9);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x - 3, y - 7, 6, 2);
      ctx.fillRect(x - 3, y - 2, 6, 5);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x - 1, y - 1, 2, 3);

      // Readable ground tag
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(x - 38, y + box + 3, 76, 14);
      ctx.fillStyle = isActive ? '#7dd3fc' : '#fef08a';
      ctx.fillText(rp.shortLabel, x, y + box + 13);
    }
    ctx.restore();
  }

  private drawRiverWaterAnimation(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const t = engine.time;
    ctx.save();
    for (const wz of engine.waterZones) {
      // Gentle eastward drifting moonlit water wave glints
      for (let row = 0; row < 6; row++) {
        const baseY = wz.y + 18 + row * Math.floor((wz.h - 32) / 5);
        for (let i = 0; i < 9; i++) {
          const speed = 16 + (row % 3) * 5;
          const rawX = (i * 142 + row * 53 + t * speed) % (wz.w + 40);
          const wx = wz.x + rawX - 20;
          if (wx < wz.x + 4 || wx > wz.x + wz.w - 28) continue;
          const shimmer = 0.22 + 0.22 * Math.sin(t * 2.8 + i * 1.9 + row);
          const len = 14 + ((i + row) % 3) * 7;
          ctx.fillStyle = `rgba(224, 242, 254, ${shimmer.toFixed(3)})`;
          ctx.fillRect(Math.round(wx), Math.round(baseY + Math.sin(t * 1.6 + i) * 1.5), len, 2);
        }
      }
    }
    ctx.restore();
  }

  private drawDogPost(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const dp = engine.dogPost;
    if (!dp) return;
    const x = Math.round(dp.x);
    const y = Math.round(dp.y);
    const barking = dp.barkAnimTimer > 0;
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * (barking ? 18 : 3.2));

    ctx.save();

    // Subtle circular warning radius ring (walkRadius + outer faint fastRadius)
    ctx.strokeStyle = barking
      ? `rgba(239, 68, 68, ${0.55 + pulse * 0.35})`
      : 'rgba(251, 191, 36, 0.24)';
    ctx.lineWidth = barking ? 2 : 1.25;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(x, y, dp.walkRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = barking
      ? 'rgba(248, 113, 113, 0.32)'
      : 'rgba(251, 191, 36, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, dp.fastRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Tether wooden post + slack rope
    ctx.fillStyle = '#452b16';
    ctx.fillRect(x - 16, y - 6, 5, 10);
    ctx.fillStyle = '#78502e';
    ctx.fillRect(x - 15, y - 5, 3, 8);
    ctx.strokeStyle = '#927955';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 13, y + 1);
    ctx.lineTo(x - 4, y + 1);
    ctx.stroke();

    // Contact shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x + 1, y + 6, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Minimalist brown pixel village dog silhouette (head lifts & ears perk when barking)
    const hop = barking ? Math.round(Math.abs(Math.sin(engine.time * 22)) * -3) : 0;
    const tailWag = Math.round(Math.sin(engine.time * (barking ? 20 : 5)) * 1.5);
    ctx.translate(x, y + hop);
    // Tail
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-9, -3 + tailWag, 4, 2);
    // Torso
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-6, -3, 11, 7);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-4, -2, 7, 4);
    // Four tiny legs
    ctx.fillStyle = '#5c280a';
    ctx.fillRect(-5, 3, 2, 4);
    ctx.fillRect(2, 3, 2, 4);
    // Head, snout & pointed ears facing east toward river
    ctx.fillStyle = '#92400e';
    ctx.fillRect(3, -6, 6, 6);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(8, -4, 3, 3);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(4, -8, 2, 2);
    ctx.fillRect(7, -8, 2, 2);
    ctx.fillRect(10, -4, 1, 1); // nose
    ctx.restore();

    // Ground label & active bark badge
    ctx.save();
    ctx.font = 'bold 10px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    if (barking) {
      ctx.fillStyle = 'rgba(127, 29, 29, 0.88)';
      ctx.fillRect(x - 24, y - 26, 48, 15);
      ctx.fillStyle = '#fef08a';
      ctx.fillText('汪汪!', x, y - 15);
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(x - 22, y + 10, 44, 13);
      ctx.fillStyle = '#fcd34d';
      ctx.fillText(dp.label, x, y + 19);
    }
    ctx.restore();
  }

  private drawSorghumSwayOverlay(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const t = engine.time;
    const isRiver = engine.currentLevel.terrainStyle === 'river_crossing';
    const tassel = isRiver
      ? (engine.currentLevel.terrain.reedTip ?? '#8fa87a')
      : (engine.currentLevel.terrain.sorghumTassel ?? '#a8bf6e');
    const leafTint = isRiver ? 'rgba(72, 102, 78, 0.36)' : 'rgba(77, 107, 71, 0.35)';
    ctx.save();
    for (const sg of engine.sorghumPatches) {
      // Gentle swaying top tassel/reed tufts so the player feels tucked inside tall cover
      for (let y = sg.y + 8; y < sg.y + sg.h - 6; y += 22) {
        for (let x = sg.x + 10; x < sg.x + sg.w - 8; x += 24) {
          const sway = Math.round(Math.sin(t * 2.1 + x * 0.04 + y * 0.03) * 1.6);
          ctx.fillStyle = leafTint;
          ctx.fillRect(x + sway - 1, y - 2, 4, 4);
          ctx.fillStyle = tassel;
          ctx.globalAlpha = 0.65;
          ctx.fillRect(x + sway, y - 4, 2, 3);
        }
      }
    }
    ctx.restore();
  }

  private drawGenerator(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const g = engine.generator;
    if (!g) return;
    const cx = Math.round(g.x + g.w / 2);
    const cy = Math.round(g.y + g.h / 2);
    ctx.save();

    // Soft elliptical contact shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx + 1, g.y + g.h + 1, g.w * 0.56, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Steel generator casing
    ctx.fillStyle = g.destroyed ? '#334155' : '#475569';
    ctx.fillRect(g.x, g.y, g.w, g.h);
    ctx.fillStyle = g.destroyed ? '#1e293b' : '#64748b';
    ctx.fillRect(g.x + 3, g.y + 3, g.w - 6, g.h - 6);

    // Cooling vents & copper coil detail
    ctx.fillStyle = '#1e293b';
    for (let vx = g.x + 6; vx < g.x + g.w - 14; vx += 4) {
      ctx.fillRect(vx, g.y + 6, 2, g.h - 12);
    }
    ctx.fillStyle = g.destroyed ? '#475569' : '#d97706';
    ctx.fillRect(g.x + g.w - 12, g.y + 6, 7, 10);

    // Status indicator LED (blinking green/amber when powered, dead dark-red when cut)
    if (!g.destroyed) {
      const blink = Math.floor(engine.time * 4) % 2 === 0;
      ctx.fillStyle = blink ? '#4ade80' : '#facc15';
      ctx.fillRect(g.x + g.w - 10, g.y + g.h - 9, 4, 4);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(g.x + g.w - 10, g.y + g.h - 9, 4, 4);
      // Small spark flicker while power is out
      if (engine.powerOutageTimer > 0 && Math.random() < 0.2) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(cx + (Math.random() - 0.5) * 14, cy + (Math.random() - 0.5) * 10, 3, 3);
      }
    }

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1);

    // Clean label beneath generator
    ctx.font = 'bold 10px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    const isPermanentOutage = engine.currentLevel.powerOutageDuration >= 9000;
    if (engine.powerOutageTimer > 0) {
      const text = isPermanentOutage ? '已断电' : `断电 ${Math.ceil(engine.powerOutageTimer)}s`;
      const bw = isPermanentOutage ? 42 : 56;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(cx - bw / 2, g.y + g.h + 3, bw, 14);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(text, cx, g.y + g.h + 13);
    } else if (!g.destroyed) {
      const label = g.label || '发电机';
      const bw = Math.max(48, label.length * 11 + 8);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(cx - bw / 2, g.y + g.h + 3, bw, 14);
      ctx.fillStyle = '#fde047';
      ctx.fillText(label, cx, g.y + g.h + 13);
    }

    ctx.restore();
  }

  private drawAmmoDepot(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const depot = engine.ammoDepot;
    if (!depot) return;
    const cx = Math.round(depot.x + depot.w / 2);
    const cy = Math.round(depot.y + depot.h / 2);
    const ready = depot.cooldown <= 0;
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 5.2);

    ctx.save();

    // Pulsing golden-green supply halo when ready
    if (ready) {
      const r = 28 + pulse * 6;
      const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      halo.addColorStop(0, `rgba(250, 204, 21, ${0.32 + pulse * 0.16})`);
      halo.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(253, 224, 71, ${0.42 + pulse * 0.35})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, 26 + pulse * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Contact shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
    ctx.fillRect(depot.x + 2, depot.y + 3, depot.w, depot.h);

    // Heavy olive military ammo & grenade supply crate
    ctx.fillStyle = ready ? '#3f6212' : '#334155';
    ctx.fillRect(depot.x, depot.y, depot.w, depot.h);
    ctx.fillStyle = ready ? '#4d7c0f' : '#475569';
    ctx.fillRect(depot.x + 3, depot.y + 3, depot.w - 6, depot.h - 6);

    // Brass corner reinforcements & lid strap
    ctx.strokeStyle = ready ? '#facc15' : '#64748b';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(depot.x + 0.5, depot.y + 0.5, depot.w - 1, depot.h - 1);
    ctx.fillStyle = '#1a2e05';
    ctx.fillRect(depot.x + 3, cy - 2, depot.w - 6, 3);

    // Pixel grenade + bullet emblem on crate lid
    ctx.fillStyle = ready ? '#fde047' : '#94a3b8';
    ctx.fillRect(cx - 8, cy - 9, 4, 7);
    ctx.fillRect(cx - 2, cy - 9, 4, 7);
    ctx.fillRect(cx + 5, cy - 9, 5, 6);
    ctx.fillStyle = ready ? '#fb923c' : '#64748b';
    ctx.fillRect(cx + 6, cy - 3, 3, 4);

    // Cooldown bar if recharging
    if (!ready) {
      const ratio = 1 - Math.max(0, depot.cooldown / depot.maxCooldown);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(depot.x, depot.y - 8, depot.w, 5);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(depot.x + 1, depot.y - 7, Math.round((depot.w - 2) * ratio), 3);
    }

    // Readable tag below
    ctx.font = 'bold 10px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    const text = ready ? '弹药补给箱' : `补给 ${Math.ceil(depot.cooldown)}s`;
    const bw = Math.max(58, text.length * 11 + 8);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.fillRect(cx - bw / 2, depot.y + depot.h + 4, bw, 14);
    ctx.fillStyle = ready ? '#fde047' : '#94a3b8';
    ctx.fillText(text, cx, depot.y + depot.h + 14);

    ctx.restore();
  }

  private drawRoadblockBridge(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const br = engine.roadblockBridge;
    if (!br) return;
    const cx = Math.round(br.x + br.w / 2);
    const cy = Math.round(br.y + br.h / 2);
    ctx.save();

    if (br.destroyed) {
      // Blasted-out collapsed timber bridge crater (slows enemy movement for 3s!)
      ctx.fillStyle = 'rgba(15, 13, 12, 0.62)';
      ctx.fillRect(br.x - 4, br.y + 4, br.w + 8, br.h - 8);

      // Ragged muddy blast craters
      ctx.fillStyle = '#29221d';
      ctx.beginPath();
      ctx.ellipse(cx, cy - 48, 34, 48, 0.1, 0, Math.PI * 2);
      ctx.ellipse(cx, cy + 44, 36, 52, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Splintered charred wooden bridge planks scattered across the pit
      ctx.fillStyle = '#4a311a';
      ctx.fillRect(br.x + 4, br.y + 12, 24, 6);
      ctx.fillRect(br.x + br.w - 28, br.y + 26, 24, 6);
      ctx.fillRect(br.x + 8, br.y + br.h - 32, 26, 6);
      ctx.fillRect(br.x + br.w - 30, br.y + br.h - 20, 24, 6);
      ctx.fillStyle = '#2b1b0e';
      ctx.fillRect(cx - 16, cy - 12, 32, 5);
      ctx.fillRect(cx - 12, cy + 8, 28, 5);

      // Subtle dashed amber slow-zone outline
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(br.x - 2, br.y + 2, br.w + 4, br.h - 4);
      ctx.setLineDash([]);

      // Subtle smoldering embers
      if (Math.sin(engine.time * 12) > 0) {
        ctx.fillStyle = '#f97316';
        ctx.fillRect(cx - 8, cy - 36, 4, 3);
        ctx.fillRect(cx + 6, cy + 32, 4, 3);
      }

      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(cx - 48, br.y - 18, 96, 15);
      ctx.fillStyle = '#fdba74';
      ctx.fillText('路桥已塌 · 敌军减速', cx, br.y - 7);
    } else {
      // Intact timber plank highway bridge spanning the gully
      ctx.fillStyle = 'rgba(15, 12, 10, 0.42)';
      ctx.fillRect(br.x + 3, br.y + 4, br.w, br.h);

      // Heavy dark timber underside beams
      ctx.fillStyle = '#4a311a';
      ctx.fillRect(br.x, br.y, br.w, br.h);

      // Transverse weathered wooden bridge planks
      for (let py = br.y + 4; py < br.y + br.h - 6; py += 12) {
        const shade = (Math.floor(py / 12) % 2 === 0) ? '#8a603a' : '#7a5432';
        ctx.fillStyle = shade;
        ctx.fillRect(br.x + 3, py, br.w - 6, 9);
        ctx.fillStyle = '#9e7249';
        ctx.fillRect(br.x + 5, py + 1, br.w - 10, 2);
      }

      // Twin heavy wheel-runner longitudinal timber tracks
      ctx.fillStyle = '#634326';
      ctx.fillRect(br.x + 12, br.y + 2, 10, br.h - 4);
      ctx.fillRect(br.x + br.w - 22, br.y + 2, 10, br.h - 4);

      // North & south wooden guardrails + iron bolts
      ctx.fillStyle = '#5c3c20';
      ctx.fillRect(br.x - 2, br.y, br.w + 4, 7);
      ctx.fillRect(br.x - 2, br.y + br.h - 7, br.w + 4, 7);
      ctx.fillStyle = '#cbd5e1';
      for (let bx = br.x + 8; bx < br.x + br.w - 4; bx += 22) {
        ctx.fillRect(bx, br.y + 2, 3, 3);
        ctx.fillRect(bx, br.y + br.h - 5, 3, 3);
      }

      ctx.strokeStyle = '#362211';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(br.x + 0.5, br.y + 0.5, br.w - 1, br.h - 1);

      // Tactical hint above intact bridge
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
      ctx.fillRect(cx - 56, br.y - 19, 112, 15);
      ctx.fillStyle = '#fde047';
      ctx.fillText('木质路桥 (炸油桶阻敌)', cx, br.y - 8);
    }

    ctx.restore();
  }

  private drawDefenseLine(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const lineX = engine.currentLevel.defenseLineX ?? 136;
    const h = engine.worldHeight;
    const maxBreaches = engine.currentLevel.defenseMaxBreaches ?? 5;
    const danger = engine.defenseBreaches >= maxBreaches - 2;
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * (danger ? 8 : 4.2));

    ctx.save();

    // Subtle protected retreat corridor tint to the west of the defense line
    const grad = ctx.createLinearGradient(0, 0, lineX, 0);
    grad.addColorStop(0, danger ? 'rgba(239, 68, 68, 0.14)' : 'rgba(34, 197, 94, 0.12)');
    grad.addColorStop(1, danger ? 'rgba(239, 68, 68, 0.04)' : 'rgba(34, 197, 94, 0.04)');
    ctx.fillStyle = grad;
    ctx.fillRect(10, 10, lineX - 10, h - 20);

    // Crisp dashed vertical defense line across the entire battlefield
    ctx.strokeStyle = danger
      ? `rgba(248, 113, 113, ${0.65 + pulse * 0.3})`
      : `rgba(74, 222, 128, ${0.55 + pulse * 0.25})`;
    ctx.lineWidth = danger ? 3 : 2.5;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.moveTo(lineX, 14);
    ctx.lineTo(lineX, h - 14);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small defensive shield markers along highway corridor
    ctx.fillStyle = danger ? '#ef4444' : '#22c55e';
    for (let y = 292; y <= 508; y += 54) {
      ctx.fillRect(lineX - 3, y - 3, 6, 6);
    }

    // Readable vertical/compact banner in the protected corridor
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(22, 370, 100, 44);
    ctx.strokeStyle = danger ? '#f87171' : '#4ade80';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(22.5, 370.5, 99, 43);

    ctx.font = 'bold 11px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = danger ? '#fca5a5' : '#86efac';
    ctx.fillText('撤离通道防线', 72, 388);
    ctx.font = 'bold 10px "Noto Sans SC", monospace';
    ctx.fillStyle = danger ? '#fef08a' : '#cbd5e1';
    ctx.fillText(`突破 ${engine.defenseBreaches}/${maxBreaches}`, 72, 405);

    ctx.restore();
  }

  private drawRightEdgeFireglow(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const w = engine.worldWidth;
    const h = engine.worldHeight;
    const flicker = 0.85 + 0.15 * Math.sin(engine.time * 6.3) + 0.08 * Math.sin(engine.time * 13.7);
    const glowWidth = 158;

    ctx.save();
    const grad = ctx.createLinearGradient(w - glowWidth, 0, w, 0);
    grad.addColorStop(0, 'rgba(251, 146, 60, 0)');
    grad.addColorStop(0.55, `rgba(249, 115, 22, ${(0.08 * flicker).toFixed(3)})`);
    grad.addColorStop(1, `rgba(251, 146, 60, ${(0.22 * flicker).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(w - glowWidth, 0, glowWidth, h);
    ctx.restore();
  }

  private drawBreakoutEdgeGlows(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const w = engine.worldWidth;
    const h = engine.worldHeight;
    const flicker = 0.85 + 0.15 * Math.sin(engine.time * 6.5) + 0.08 * Math.sin(engine.time * 14.1);

    ctx.save();
    // Left burning Yangmingbao airfield horizon glow (warm orange-amber)
    const leftGrad = ctx.createLinearGradient(0, 0, 210, 0);
    leftGrad.addColorStop(0, `rgba(251, 146, 60, ${(0.24 * flicker).toFixed(3)})`);
    leftGrad.addColorStop(0.55, `rgba(249, 115, 22, ${(0.09 * flicker).toFixed(3)})`);
    leftGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, 210, h);

    // Subtle pre-dawn cool emerald/cyan horizon tint over the Hutuo Riverbank reception zone
    const rightGrad = ctx.createLinearGradient(w - 190, 0, w, 0);
    rightGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    rightGrad.addColorStop(1, 'rgba(134, 239, 172, 0.11)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(w - 190, 0, 190, h);
    ctx.restore();
  }

  private drawBurningWrecks(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const t = engine.time;
    ctx.save();
    for (const wk of engine.burningWrecks) {
      const cx = Math.round(wk.x);
      const cy = Math.round(wk.y);
      const r = wk.radius;
      const flicker = 0.5 + 0.5 * Math.sin(t * 9.5 + wk.x * 0.13);

      // Scorched blast ring beneath wreckage
      ctx.fillStyle = 'rgba(20, 14, 12, 0.56)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, r + 8, r * 0.78 + 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Warm firelight pool around burning wreckage
      const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, r * 1.9);
      glow.addColorStop(0, `rgba(251, 146, 60, ${(0.34 + flicker * 0.16).toFixed(3)})`);
      glow.addColorStop(0.6, `rgba(234, 88, 12, ${(0.12 + flicker * 0.08).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Charred twisted metal fuselage / wing frame
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(wk.angle);
      ctx.fillStyle = '#292524';
      ctx.fillRect(-r + 4, -8, (r - 4) * 2, 16);
      ctx.fillStyle = '#44403c';
      ctx.fillRect(-8, -r + 5, 16, (r - 5) * 2);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(-r + 8, -4, r - 6, 4);
      // Red faded roundel scrap on broken wing
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(-5, -r + 10, 6, 6);
      ctx.restore();

      // Flickering pixel fire tongues
      const flameH = 7 + Math.round(flicker * 5);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(cx - 8, cy - flameH, 16, flameH + 3);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(cx - 5, cy - flameH + 3, 10, Math.max(4, flameH - 1));
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(cx - 2, cy - flameH + 5, 4, 4);
    }
    ctx.restore();
  }

  private drawWoundedAlly(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const a = engine.woundedAlly;
    if (!a || a.hp <= 0) return;

    const x = Math.round(a.x);
    const y = Math.round(a.y);
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 7.5);
    const lowHp = a.hp <= 2;
    const inWater = engine.waterZones.some(
      (wz) => a.x >= wz.x && a.x <= wz.x + wz.w && a.y >= wz.y && a.y <= wz.y + wz.h
    );

    ctx.save();

    // Boosted green speed aura when player just assisted him with [E]
    if (a.boostTimer > 0) {
      ctx.strokeStyle = `rgba(74, 222, 128, ${(0.55 + pulse * 0.35).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 16 + pulse * 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Kneeling / panting urgent rescue ring when wounded comrade drops to one knee!
    if (a.kneeling) {
      ctx.strokeStyle = `rgba(250, 204, 21, ${(0.65 + pulse * 0.35).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(x, y, 17 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (a.crouching) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Water wading ripple when ally steps into Hutuo River shallow water
    if (inWater) {
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(x, y + 3, 13, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Unified world-space bottom-right grounding shadow (drawn unrotated before sprite!)
    if (!inWater) {
      drawGroundShadowEllipse(
        ctx,
        x,
        y,
        a.kneeling ? 13.5 : 10.5,
        a.kneeling ? 9.5 : 7.8,
        a.kneeling ? 3 : 4,
        a.kneeling ? 4 : 5,
        a.kneeling ? 0.36 : 0.32
      );
    }

    // Render layered 2.5D wounded comrade sprite
    ctx.save();
    ctx.translate(x, y);
    if (a.kneeling) {
      // Side-lying wounded posture with gentle breathing heave & pulsing white bandage distress shimmer
      const breath = 1 + Math.sin(engine.time * 3.5) * 0.055;
      ctx.rotate(a.angle + 0.52);
      ctx.scale(0.94, 0.94 * breath);

      const hit = a.hitFlash > 0;
      // Curled bent legs & dark leather boots (one heavily bandaged)
      if (!inWater) {
        ctx.fillStyle = '#18212f';
        ctx.beginPath();
        ctx.ellipse(-11, -3.5, 4.2, 2.5, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.ellipse(-10, 3.8, 4.6, 2.8, 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(-9.5, 3.8, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Curled Eighth Route Army teal-blue cotton tunic torso on ground
      ctx.fillStyle = hit ? '#ffffff' : '#2a82ab';
      fillRoundedRect(ctx, -9, -7.5, 16, 15, 5.5);
      if (!hit) {
        ctx.fillStyle = '#6ec6ea';
        ctx.beginPath();
        ctx.ellipse(-1.5, -3.5, 5.5, 3.2, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#154d69';
        fillRoundedRect(ctx, -8.5, 2.5, 14.5, 4.5, 2.5);
        ctx.strokeStyle = '#0c2336';
        ctx.lineWidth = 1.2;
        strokeRoundedRect(ctx, -9, -7.5, 16, 15, 5.5);

        // Pulsing white distress chest/shoulder bandage
        const bandageGlow = 0.72 + pulse * 0.28;
        ctx.fillStyle = `rgba(255, 255, 255, ${bandageGlow.toFixed(3)})`;
        fillRoundedRect(ctx, -4, -6.8, 6.2, 13.6, 2.2);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(-0.8, 0.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // One arm braced forward, other clutching wounded chest
      ctx.fillStyle = hit ? '#ffffff' : '#3594bf';
      fillRoundedRect(ctx, 2, -9.5, 6.5, 4.2, 2);
      fillRoundedRect(ctx, 0, 4.2, 7.5, 4.2, 2);
      if (!hit) {
        ctx.fillStyle = '#e5bc9c';
        ctx.beginPath();
        ctx.arc(8.2, -7.3, 2, 0, Math.PI * 2);
        ctx.arc(7.5, 6.2, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tilted head with Eighth Route octagonal cap & white head bandage
      ctx.fillStyle = hit ? '#ffffff' : '#1f7099';
      ctx.beginPath();
      ctx.arc(6.5, -1, 5.8, 0, Math.PI * 2);
      ctx.fill();
      if (!hit) {
        ctx.strokeStyle = '#0c2336';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        fillRoundedRect(ctx, 3.2, -5.2, 4.4, 8.4, 1.8);
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(10.8, -1, 2.2, 3.8, 0, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.fill();
      }
    } else {
      // Standing / limping / crouching 2.5D layered comrade
      const limp = Math.sin(a.stepTimer) * 2.5;
      const sway = Math.sin(a.stepTimer) * 0.045;
      ctx.rotate(a.angle + sway);
      const scale = a.crouching ? 0.88 : 1.0;
      ctx.scale(scale, scale);

      const hit = a.hitFlash > 0;
      const recoil = a.muzzleFlash > 0 ? 2.2 : 0;

      // Alternating limping dark leather boot + bandaged right leg
      if (!inWater) {
        ctx.fillStyle = '#141d2b';
        ctx.beginPath();
        ctx.ellipse(-3.5 + limp, -6.8, 4.0, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.ellipse(-2.0 + limp, -7.1, 1.8, 1.0, 0, 0, Math.PI * 2);
        ctx.fill();

        // Bandaged wounded right boot/calf
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.ellipse(-2.8 - limp * 0.45, 6.8, 4.3, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(-2.2 - limp * 0.45, 6.8, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rear canvas field satchel
      ctx.fillStyle = hit ? '#ffffff' : '#6b5336';
      fillRoundedRect(ctx, -10.2, -5.5, 4.5, 11, 2);
      if (!hit) {
        ctx.strokeStyle = '#1f160c';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, -10.2, -5.5, 4.5, 11, 2);
      }

      // Rounded 2.5D padded shoulders & torso (Eighth Route Army teal-blue uniform)
      ctx.fillStyle = hit ? '#ffffff' : '#2d8bb8';
      fillRoundedRect(ctx, -7, -9.8, 12.8, 19.6, 5.2);
      if (!hit) {
        // Top-left moonlit shoulder highlight
        ctx.fillStyle = '#7cd1f5';
        ctx.beginPath();
        ctx.ellipse(-1.2, -4.8, 4.2, 4.5, -0.15, 0, Math.PI * 2);
        ctx.fill();
        // Bottom-right shaded side
        ctx.fillStyle = '#164d6b';
        fillRoundedRect(ctx, -6.5, 3.2, 11.8, 6.2, 3);
        ctx.strokeStyle = '#0c2336';
        ctx.lineWidth = 1.15;
        strokeRoundedRect(ctx, -7, -9.8, 12.8, 19.6, 5.2);

        // Leather cross-strap & white shoulder gauze bandage with crimson spot
        ctx.strokeStyle = '#5c3c22';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-4, -8);
        ctx.lineTo(3, 8);
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        fillRoundedRect(ctx, -3.6, -7.8, 4.6, 13.5, 1.8);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(-1.2, -1.2, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Left arm bracing wounded ribs, right arm extending pistol
      ctx.fillStyle = hit ? '#ffffff' : '#3596c4';
      fillRoundedRect(ctx, 1, -10.2, 6.5, 4.2, 2);
      fillRoundedRect(ctx, 1.5 - recoil * 0.5, 5.2, 8.2, 4.0, 2);
      if (!hit) {
        ctx.strokeStyle = '#0c2336';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, 1, -10.2, 6.5, 4.2, 2);
        strokeRoundedRect(ctx, 1.5 - recoil * 0.5, 5.2, 8.2, 4.0, 2);
        // Hands
        ctx.fillStyle = '#e6be9e';
        ctx.beginPath();
        ctx.arc(7.2, -7.8, 1.9, 0, Math.PI * 2);
        ctx.arc(9.4 - recoil * 0.5, 6.8, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Defensive pistol with metallic slide
      ctx.fillStyle = hit ? '#ffffff' : '#1e293b';
      fillRoundedRect(ctx, 7.2 - recoil, 4.6, 8.5, 2.8, 1);
      if (!hit) {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(10.5 - recoil, 5.0, 4.2, 1.1);
      }
      if (a.muzzleFlash > 0) {
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(17.5 - recoil, 6.0, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(16.2 - recoil, 6.0, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Forward-offset head with Eighth Route octagonal cap & white head bandage
      ctx.fillStyle = hit ? '#ffffff' : '#1c78a8';
      ctx.beginPath();
      ctx.arc(1.2, 0, 6.1, 0, Math.PI * 2);
      ctx.fill();
      if (!hit) {
        ctx.fillStyle = '#7dd3fc';
        ctx.beginPath();
        ctx.arc(-0.3, -1.6, 3.2, 0, Math.PI * 2);
        ctx.fill();
        // White gauze head wrap
        ctx.fillStyle = '#f8fafc';
        fillRoundedRect(ctx, -2.0, -4.6, 3.8, 9.2, 1.6);
        ctx.strokeStyle = '#0c2336';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(1.2, 0, 6.1, 0, Math.PI * 2);
        ctx.stroke();
        // Dark curved cap visor
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(6.2, 0, 2.4, 4.2, 0, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.fill();
      }
    }

    ctx.restore();

    // Minimal overhead ally status: compact name + green cross + HP bar (always crisp & readable)
    const barW = 34;
    const barH = 4;
    const topY = y - 28;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fillRect(x - barW / 2 - 2, topY - 12, barW + 4, 19);
    ctx.strokeStyle = a.kneeling ? '#fde047' : lowHp ? '#f87171' : a.boostTimer > 0 ? '#4ade80' : '#38bdf8';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - barW / 2 - 1.5, topY - 11.5, barW + 3, 18);

    // Tiny green medical cross left of name
    ctx.fillStyle = a.kneeling ? '#fde047' : lowHp ? '#f87171' : '#4ade80';
    ctx.fillRect(x - 15, topY - 9, 2, 6);
    ctx.fillRect(x - 17, topY - 7, 6, 2);

    ctx.font = 'bold 9px "Noto Sans SC", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = a.kneeling ? '#fef08a' : lowHp ? '#fecaca' : '#e0f2fe';
    ctx.fillText(a.name, x - 9, topY - 3);

    // HP bar
    const ratio = Math.max(0, a.hp / a.maxHp);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x - barW / 2, topY + 1, barW, barH);
    ctx.fillStyle = lowHp ? '#ef4444' : a.hp <= 3 ? '#facc15' : '#4ade80';
    ctx.fillRect(x - barW / 2, topY + 1, Math.round(barW * ratio), barH);

    // Overhead pulsing [E] 拉起 badge when wounded comrade is kneeling!
    if (a.kneeling) {
      const bobY = Math.round(Math.sin(engine.time * 8) * 2.5);
      ctx.fillStyle = 'rgba(24, 18, 6, 0.92)';
      ctx.fillRect(x - 30, topY - 30 + bobY, 60, 15);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x - 29.5, topY - 29.5 + bobY, 59, 14);
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText('[E] 拉起', x, topY - 19 + bobY);
    }

    ctx.restore();
  }

  private paintEndlessLastStandTerrain(ctx: CanvasRenderingContext2D, level: LevelConfig): void {
    const w = level.mapSize.width;
    const h = level.mapSize.height;
    const pal = level.terrain;

    // Bright scorched-earth battlefield floor (high contrast, zero dark vignette!)
    ctx.fillStyle = pal.soil;
    ctx.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const hv = hash2d(x * 1.13, y * 1.07);
        if (hv < 0.19) {
          ctx.fillStyle = pal.soilDark;
          ctx.fillRect(x, y, 8, 8);
        } else if (hv > 0.85) {
          ctx.fillStyle = pal.soilLight;
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }

    // Crossroad dirt approach tracks radiating from central last-stand command post
    ctx.fillStyle = pal.road ?? '#8a7a63';
    ctx.fillRect(0, h / 2 - 54, w, 108);
    ctx.fillRect(w / 2 - 54, 0, 108, h);
    ctx.fillStyle = pal.roadEdge ?? '#756651';
    ctx.fillRect(0, h / 2 - 58, w, 4);
    ctx.fillRect(0, h / 2 + 54, w, 4);
    ctx.fillRect(w / 2 - 58, 0, 4, h);
    ctx.fillRect(w / 2 + 54, 0, 4, h);

    // Central raised command stone apron
    ctx.fillStyle = '#736d65';
    ctx.fillRect(w / 2 - 120, h / 2 - 96, 240, 192);
    ctx.strokeStyle = '#9c9284';
    ctx.lineWidth = 3;
    ctx.strokeRect(w / 2 - 118, h / 2 - 94, 236, 188);

    // Subtle heroic red-gold painted command ring at center
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Outer perimeter grass/trench rim
    ctx.fillStyle = pal.grass;
    ctx.fillRect(0, 0, w, 24);
    ctx.fillRect(0, h - 24, w, 24);
    ctx.fillRect(0, 0, 22, h);
    ctx.fillRect(w - 22, 0, 22, h);
  }

  private drawDefenseBridge(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const br = engine.defenseBridge;
    if (!br) return;
    const x = Math.round(br.x);
    const y = Math.round(br.y);
    const w = Math.round(br.w);
    const h = Math.round(br.h);
    const ratio = Math.max(0, br.hp / br.maxHp);
    const lowHp = ratio <= 0.4;

    ctx.save();
    // Shallow drainage ditch beneath wooden evacuation bridge
    ctx.fillStyle = '#3d4c57';
    ctx.fillRect(x + 8, y - 10, w - 16, h + 20);
    ctx.fillStyle = '#536878';
    ctx.fillRect(x + 14, y - 6, w - 28, h + 12);

    // Bridge deck timber planks
    ctx.fillStyle = br.hitFlash > 0 ? '#fef08a' : '#9a7144';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = lowHp ? '#ef4444' : '#5c3f21';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

    // Horizontal plank seams & damage scorches
    for (let py = y + 10; py < y + h - 4; py += 12) {
      ctx.fillStyle = '#6f4e2a';
      ctx.fillRect(x + 3, py, w - 6, 2);
      if (ratio < 0.7 && (py * 7) % 3 === 0) {
        ctx.fillStyle = 'rgba(24, 24, 27, 0.45)';
        ctx.fillRect(x + 14, py - 4, w - 28, 6);
      }
    }

    // Timber guardrails along top and bottom edges of bridge
    ctx.fillStyle = '#c49a68';
    ctx.fillRect(x - 2, y - 4, w + 4, 6);
    ctx.fillRect(x - 2, y + h - 2, w + 4, 6);
    ctx.fillStyle = '#4a3118';
    for (let px = x + 4; px < x + w; px += 18) {
      ctx.fillRect(px, y - 5, 5, 8);
      ctx.fillRect(px, y + h - 3, 5, 8);
    }

    // Overhead bridge label & crisp durability bar
    const cx = x + w / 2;
    const barW = 78;
    const labelY = y - 24;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(cx - barW / 2 - 4, labelY - 12, barW + 8, 22);
    ctx.strokeStyle = lowHp ? '#ef4444' : '#f59e0b';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - barW / 2 - 3.5, labelY - 11.5, barW + 7, 21);

    ctx.font = 'bold 9px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = lowHp ? '#fca5a5' : '#fde68a';
    ctx.fillText(`撤离木桥 ${Math.round(br.hp)}%`, cx, labelY - 2);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - barW / 2, labelY + 2, barW, 5);
    ctx.fillStyle = lowHp ? '#ef4444' : ratio <= 0.7 ? '#f59e0b' : '#4ade80';
    ctx.fillRect(cx - barW / 2, labelY + 2, Math.round(barW * ratio), 5);
    ctx.restore();
  }

  private drawArmoredTruck(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const t = engine.armoredTruck;
    if (!t || !t.alive) return;
    const x = Math.round(t.x);
    const y = Math.round(t.y);
    const hw = Math.round(t.w / 2);
    const hh = Math.round(t.h / 2);
    const flashing = t.hitFlash > 0;
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 8);

    ctx.save();
    // Shadow beneath chassis
    ctx.fillStyle = 'rgba(10, 14, 22, 0.42)';
    ctx.fillRect(x - hw + 3, y - hh + 6, t.w, t.h);

    // Heavy rubber wheels protruding slightly at top & bottom
    ctx.fillStyle = '#18181b';
    ctx.fillRect(x - hw + 10, y - hh - 4, 18, 6);
    ctx.fillRect(x + hw - 26, y - hh - 4, 20, 6);
    ctx.fillRect(x - hw + 10, y + hh - 2, 18, 6);
    ctx.fillRect(x + hw - 26, y + hh - 2, 20, 6);

    // Main armored steel hull (facing WEST)
    ctx.fillStyle = flashing ? '#ffffff' : '#4b5548';
    ctx.fillRect(x - hw, y - hh, t.w, t.h);
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - hw, y - hh, t.w, t.h);

    if (!flashing) {
      // Rear cargo/engine bed (weak flank/rear zone!)
      ctx.fillStyle = '#3f473c';
      ctx.fillRect(x + 4, y - hh + 4, hw - 8, t.h - 8);
      ctx.strokeStyle = `rgba(251, 191, 36, ${(0.45 + pulse * 0.45).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 6, y - hh + 6, hw - 12, t.h - 12);

      // Sloped steel FRONTAL ARMOR SHIELD (ricochet bumper on west nose!)
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(x - hw - 3, y - hh + 2, 12, t.h - 4);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x - hw - 3, y - hh + 4, 4, t.h - 8);

      // Cab armored windshield slit & rising-sun hood badge
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x - hw + 18, y - hh + 8, 8, t.h - 16);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(x - hw + 11, y, 5, 0, Math.PI * 2);
      ctx.fill();

      // Roof MG turret cupola
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(x - 8, y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Turret MG barrel aiming toward player
      const ang = Math.atan2(engine.player.y - y, engine.player.x - (x - 8));
      ctx.save();
      ctx.translate(x - 8, y);
      ctx.rotate(ang);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(4, -2, 20, 4);
      if (t.muzzleFlash > 0) {
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(22, -4, 9, 8);
      }
      ctx.restore();
    }

    // Overhead Armored Truck health bar & weakspot tactical tip
    const barW = 86;
    const topY = y - hh - 20;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(x - barW / 2 - 4, topY - 12, barW + 8, 22);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x - barW / 2 - 3.5, topY - 11.5, barW + 7, 21);

    ctx.font = 'bold 9px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fecaca';
    ctx.fillText(`装甲卡车 ${Math.round(t.hp)}% (炸侧翼/油桶)`, x, topY - 2);

    const hpRatio = Math.max(0, t.hp / t.maxHp);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x - barW / 2, topY + 2, barW, 5);
    ctx.fillStyle = hpRatio > 0.5 ? '#ef4444' : '#f97316';
    ctx.fillRect(x - barW / 2, topY + 2, Math.round(barW * hpRatio), 5);
    ctx.restore();
  }

  private drawAdvancingFireFront(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const fx = engine.fireFrontX;
    const h = engine.worldHeight;
    const t = engine.time;

    ctx.save();
    // Charred scorched ember zone behind the advancing fire wall (0 .. fx)
    if (fx > 0) {
      const grad = ctx.createLinearGradient(Math.max(0, fx - 140), 0, fx + 18, 0);
      grad.addColorStop(0, 'rgba(69, 18, 8, 0.62)');
      grad.addColorStop(0.75, 'rgba(180, 45, 12, 0.48)');
      grad.addColorStop(1, 'rgba(251, 146, 60, 0.08)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, fx + 18, h);
    }

    // Animated jagged tongues of flame right along the advancing fire front
    for (let fy = 8; fy < h; fy += 18) {
      const wave = Math.sin(t * 9.5 + fy * 0.09) * 9 + Math.cos(t * 5.2 + fy * 0.17) * 5;
      const tipX = fx + wave;
      // Outer red-orange flame lick
      ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.fillRect(Math.round(tipX - 18), fy - 7, 22, 16);
      // Mid bright orange core
      ctx.fillStyle = 'rgba(249, 115, 22, 0.92)';
      ctx.fillRect(Math.round(tipX - 10), fy - 5, 16, 12);
      // Hot yellow-white flame tip
      ctx.fillStyle = 'rgba(254, 240, 138, 0.95)';
      ctx.fillRect(Math.round(tipX - 3), fy - 3, 9, 6);
    }

    // Crisp heat warning line & vertical label so player knows exact danger boundary
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(fx + 10, 0);
    ctx.lineTo(fx + 10, h);
    ctx.stroke();
    ctx.setLineDash([]);

    if (fx > 24) {
      ctx.fillStyle = 'rgba(28, 12, 6, 0.88)';
      ctx.fillRect(Math.round(fx + 16), 92, 66, 18);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(fx + 16.5), 92.5, 65, 17);
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fed7aa';
      ctx.fillText('🔥 烈焰火线', Math.round(fx + 20), 105);
    }

    ctx.restore();
  }

  private drawMortarStrikes(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();
    for (const m of engine.mortarStrikes) {
      const x = Math.round(m.x);
      const y = Math.round(m.y);
      const progress = Math.max(0, Math.min(1, 1 - m.fuseTimer / m.maxFuse));
      const blink = Math.floor(engine.time * 16) % 2 === 0;

      // Pulsing crimson blast hazard circle
      ctx.fillStyle = `rgba(220, 38, 38, ${(0.14 + progress * 0.24).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, m.radius, 0, Math.PI * 2);
      ctx.fill();

      // Outer dashed warning perimeter
      ctx.strokeStyle = blink ? '#fecaca' : '#ef4444';
      ctx.lineWidth = 2.25;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(x, y, m.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Shrinking inner impact ring closing toward center as shell descends
      const innerR = Math.max(4, m.radius * (1 - progress));
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, innerR, 0, Math.PI * 2);
      ctx.stroke();

      // Center impact crosshair & countdown warning tag
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x + 7, y);
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x, y + 7);
      ctx.stroke();

      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 10, 12, 0.84)';
      ctx.fillRect(x - 24, y - 22, 48, 13);
      ctx.fillStyle = blink ? '#fef08a' : '#fca5a5';
      ctx.fillText(`炮火 ${Math.max(0, m.fuseTimer).toFixed(1)}s`, x, y - 12);
    }
    ctx.restore();
  }

  private drawCoreIntelBox(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (!engine.coreIntelDropped) return;
    const box = engine.coreIntelBox;
    const cx = Math.round(box.x + box.w / 2);
    const cy = Math.round(box.y + box.h / 2);
    const shimmer = 0.5 + 0.5 * Math.sin(engine.time * 5.4);

    ctx.save();

    // Soft elliptical contact shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
    ctx.beginPath();
    ctx.ellipse(cx + 1, box.y + box.h + 1, box.w * 0.58, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const isSignalFlag = box.id === 'ferry_signal_flag';
    const isFirepowerMap = box.id === 'firepower_map';
    const isTelegram = box.id === 'reinforce_telegram';
    const isFilmReel = box.id === 'final_film_reel';

    if (!box.stolen) {
      // Shimmering golden aura halo so the optional risk-reward objective catches the eye
      const haloR = 24 + shimmer * 7;
      const halo = ctx.createRadialGradient(cx, cy, 3, cx, cy, haloR);
      halo.addColorStop(0, `rgba(254, 240, 138, ${0.42 + shimmer * 0.24})`);
      halo.addColorStop(0.55, `rgba(250, 204, 21, ${0.18 + shimmer * 0.14})`);
      halo.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
      ctx.fill();

      if (isSignalFlag) {
        // Golden military ferry signal flag planted in a wooden stand
        const flutter = Math.round(Math.sin(engine.time * 7.5) * 2);
        // Wooden stand base & mast
        ctx.fillStyle = '#451a03';
        ctx.fillRect(cx - 7, box.y + box.h - 4, 14, 5);
        ctx.fillStyle = '#a16207';
        ctx.fillRect(cx - 5, box.y - 8, 3, box.h + 6);
        // Fluttering triangular golden-bordered crimson signal pennant
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(cx - 2, box.y - 7);
        ctx.lineTo(cx + 15, box.y + 1 + flutter);
        ctx.lineTo(cx - 2, box.y + 8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = shimmer > 0.5 ? '#fef08a' : '#facc15';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // Golden center signal bar
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(cx, box.y - 1, 7, 3);
      } else if (isFirepowerMap || isTelegram) {
        // Unrolled golden tactical military firepower map / dispatch telegram scroll
        ctx.fillStyle = isTelegram ? '#78350f' : '#5c4022';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        // Parchment scroll body
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(box.x + 3, box.y + 2, box.w - 6, box.h - 4);
        // Brass scroll roller edges
        ctx.fillStyle = '#eab308';
        ctx.fillRect(box.x + 1, box.y + 1, 3, box.h - 2);
        ctx.fillRect(box.x + box.w - 4, box.y + 1, 3, box.h - 2);
        // Tactical markings / crimson dispatch seal inside parchment
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(box.x + 7, box.y + 6, 4, 3);
        ctx.fillRect(box.x + 16, box.y + 6, 4, 3);
        ctx.fillRect(box.x + 11, box.y + 13, 6, 2);
        ctx.fillStyle = isTelegram ? '#d97706' : '#2563eb';
        ctx.fillRect(box.x + 8, box.y + 10, 11, 2);
        ctx.strokeStyle = shimmer > 0.5 ? '#fef08a' : '#facc15';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
      } else if (isFilmReel) {
        // Vintage golden 35mm battle report film reel canister
        ctx.fillStyle = '#422006';
        ctx.beginPath();
        ctx.arc(cx, cy, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ca8a04';
        ctx.beginPath();
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = shimmer > 0.5 ? '#fef08a' : '#facc15';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        // Film reel sprocket holes
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(cx - 2, cy - 2, 4, 4);
        ctx.fillRect(cx - 6, cy - 5, 3, 3);
        ctx.fillRect(cx + 3, cy - 5, 3, 3);
        ctx.fillRect(cx - 6, cy + 2, 3, 3);
        ctx.fillRect(cx + 3, cy + 2, 3, 3);
        // Trailing film strip tail
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(cx + 8, cy + 4, 7, 4);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(cx + 10, cy + 5, 3, 2);
      } else {
        // Reinforced military intel strongbox (dark bronze + bright gilded trim)
        ctx.fillStyle = '#422006';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.fillStyle = '#713f12';
        ctx.fillRect(box.x + 2, box.y + 2, box.w - 4, box.h - 4);
        // Top lid bevel
        ctx.fillStyle = '#a16207';
        ctx.fillRect(box.x + 3, box.y + 3, box.w - 6, 6);
        // Bright gold border & brass lock clasps
        ctx.strokeStyle = shimmer > 0.5 ? '#fef08a' : '#facc15';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(box.x + 1, box.y + 1, 3, 3);
        ctx.fillRect(box.x + box.w - 4, box.y + 1, 3, 3);
        ctx.fillRect(box.x + 1, box.y + box.h - 4, 3, 3);
        ctx.fillRect(box.x + box.w - 4, box.y + box.h - 4, 3, 3);
        // Central classified red seal & brass clasp
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(cx - 3, cy - 2, 6, 5);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
      }

      // Twinkling 4-point golden pixel glints
      const glintA = Math.sin(engine.time * 7.5);
      if (glintA > 0.1) {
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(box.x + box.w - 2, box.y - 4, 2, 6);
        ctx.fillRect(box.x + box.w - 4, box.y - 2, 6, 2);
      }
      const glintB = Math.sin(engine.time * 7.5 + 2.4);
      if (glintB > 0.25) {
        ctx.fillStyle = '#fde047';
        ctx.fillRect(box.x + 2, box.y - 3, 2, 4);
        ctx.fillRect(box.x + 1, box.y - 2, 4, 2);
      }

      // Ground tag
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      const tagW = Math.max(56, box.label.length * 11 + 10);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(cx - tagW / 2, box.y + box.h + 3, tagW, 14);
      ctx.fillStyle = '#fde047';
      ctx.fillText(box.label, cx, box.y + box.h + 13);
    } else {
      if (isSignalFlag) {
        // Empty wooden flag socket after flag is captured
        ctx.fillStyle = '#334155';
        ctx.fillRect(cx - 7, box.y + box.h - 4, 14, 5);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(cx - 2, box.y + box.h - 5, 4, 4);
      } else if (isFirepowerMap) {
        // Empty field desk after firepower map is taken
        ctx.fillStyle = '#3f2e1c';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.fillStyle = '#291e12';
        ctx.fillRect(box.x + 3, box.y + 3, box.w - 6, box.h - 6);
        ctx.strokeStyle = '#5c462c';
        ctx.lineWidth = 1;
        ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
      } else {
        // Opened / emptied dark steel case after intel is stolen
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(box.x + 3, box.y + 4, box.w - 6, box.h - 7);
        // Flipped-open lid edge at top
        ctx.fillStyle = '#475569';
        ctx.fillRect(box.x + 1, box.y - 3, box.w - 2, 4);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1;
        ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
      }

      ctx.font = 'bold 9px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.fillRect(cx - 20, box.y + box.h + 3, 40, 13);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(
        isSignalFlag ? '已夺取' : isFilmReel ? '已缴获' : isFirepowerMap || isTelegram ? '已拾取' : '已窃取',
        cx,
        box.y + box.h + 12
      );
    }

    ctx.restore();
  }

  private drawIntelClues(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const c of engine.clues) {
      if (c.collected) continue;
      const x = Math.round(c.x);
      const y = Math.round(c.y);
      const bob = Math.sin(engine.time * 5 + c.spawnTime) * 2;
      ctx.save();

      // Soft contact shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y + 7, 9, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Pixel intel map scroll / golden officer pocket watch
      ctx.translate(x, Math.round(y + bob));
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-7, -5, 14, 10);
      ctx.strokeStyle = '#166534';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-7, -5, 14, 10);
      // Red tactical map markings inside
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-4, -2, 3, 2);
      ctx.fillRect(1, 0, 3, 2);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(-3, 1, 4, 1);

      // Tiny bright green glint star
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(5, -8, 2, 4);
      ctx.fillRect(4, -7, 4, 2);
      ctx.restore();

      // Label tag
      ctx.save();
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(x - 28, y + 11, 56, 14);
      ctx.fillStyle = '#4ade80';
      ctx.fillText(c.label, x, y + 21);
      ctx.restore();
    }
  }

  private drawExtractionZone(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const z = engine.currentLevel.extractionZone;
    const ready = engine.isExtractionReady();
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 5.2);

    ctx.save();
    ctx.fillStyle = ready
      ? `rgba(34, 197, 94, ${0.26 + pulse * 0.16})`
      : 'rgba(34, 197, 94, 0.14)';
    ctx.fillRect(z.x, z.y, z.w, z.h);

    // Dashed tactical border
    ctx.strokeStyle = ready ? '#22c55e' : 'rgba(34, 197, 94, 0.65)';
    ctx.lineWidth = ready ? 3 : 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(z.x + 1, z.y + 1, z.w - 2, z.h - 2);
    ctx.setLineDash([]);

    // Solid pixel corner brackets
    ctx.fillStyle = ready ? '#4ade80' : '#22c55e';
    const b = 12;
    ctx.fillRect(z.x, z.y, b, 3);
    ctx.fillRect(z.x, z.y, 3, b);
    ctx.fillRect(z.x + z.w - b, z.y, b, 3);
    ctx.fillRect(z.x + z.w - 3, z.y, 3, b);
    ctx.fillRect(z.x, z.y + z.h - 3, b, 3);
    ctx.fillRect(z.x, z.y + z.h - b, 3, b);
    ctx.fillRect(z.x + z.w - b, z.y + z.h - 3, b, 3);
    ctx.fillRect(z.x + z.w - 3, z.y + z.h - b, 3, b);

    // Readable dark pill backing behind labels on bright moonlit ground
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(z.x + 18, z.y + 8, z.w - 36, 18);
    ctx.font = 'bold 12px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = ready ? '#86efac' : '#dcfce7';
    ctx.fillText(z.label, z.x + z.w / 2, z.y + 21);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(z.x + 12, z.y + z.h - 22, z.w - 24, 16);
    ctx.font = 'bold 10px "Noto Sans SC", monospace';
    ctx.fillStyle = ready ? '#4ade80' : '#cbd5e1';
    const lockedText = engine.currentLevel.extractionLockedLabel ?? '摧毁3机后解锁';
    let readyText: string;
    if (engine.isEscortLevel()) {
      const inZone = (px: number, py: number) =>
        px >= z.x && px <= z.x + z.w && py >= z.y && py <= z.y + z.h;
      const pIn = inZone(engine.player.x, engine.player.y);
      const aIn =
        engine.woundedAlly !== null &&
        engine.woundedAlly.hp > 0 &&
        inZone(engine.woundedAlly.x, engine.woundedAlly.y);
      readyText =
        pIn && !aIn
          ? '掩护林小栓入区'
          : !pIn && aIn
            ? '林小栓已到位，快进区'
            : '护送战友共同归队';
    } else if (engine.currentLevel.requireExtractionSignal) {
      readyText = engine.extractionSignalSent ? '绿光信号已发出' : '按E发绿光信号';
    } else if (engine.currentLevel.extractionTimeLimit > 0) {
      readyText = `立即撤离 ${Math.ceil(engine.extractionCountdown)}s`;
    } else {
      readyText = '立即撤离归队';
    }
    ctx.fillText(ready ? readyText : lockedText, z.x + z.w / 2, z.y + z.h - 10);

    // Level 6 Hutuo Riverbank friendly reception flag & pulsing green signal beacon
    if (engine.isEscortLevel()) {
      const fx = z.x + z.w - 30;
      const fy = z.y + 52;
      const flutter = Math.round(Math.sin(engine.time * 7) * 3);
      // Flagpole
      ctx.fillStyle = '#78350f';
      ctx.fillRect(fx, fy - 18, 3, 40);
      // Waving crimson reception flag with gold trim
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(fx + 3, fy - 17);
      ctx.lineTo(fx + 24, fy - 10 + flutter);
      ctx.lineTo(fx + 3, fy - 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Pulsing emerald reception signal lamp on shore below flag
      const lx = z.x + z.w - 30;
      const ly = z.y + z.h - 52;
      const lampGlow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 24 + pulse * 10);
      lampGlow.addColorStop(0, `rgba(74, 222, 128, ${(0.72 + pulse * 0.25).toFixed(3)})`);
      lampGlow.addColorStop(0.5, 'rgba(34, 197, 94, 0.26)');
      lampGlow.addColorStop(1, 'rgba(34, 197, 94, 0)');
      ctx.fillStyle = lampGlow;
      ctx.beginPath();
      ctx.arc(lx, ly, 24 + pulse * 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(lx - 4, ly - 4, 8, 9);
      ctx.fillStyle = '#bbf7d0';
      ctx.fillRect(lx - 2, ly - 2, 4, 4);
    }

    // Animated green pixel chevron inside zone when unlocked
    if (ready) {
      const shift = Math.sin(engine.time * 7) * 3;
      const cx = z.x + z.w / 2;
      const cy = z.y + z.h / 2 + 2 + shift;
      ctx.strokeStyle = `rgba(134, 239, 172, ${0.7 + pulse * 0.3})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (engine.isEscortLevel()) {
        // Rightward chevron pointing into Hutuo River reception point
        ctx.moveTo(cx - 5, cy - 10);
        ctx.lineTo(cx + 6, cy);
        ctx.lineTo(cx - 5, cy + 10);
      } else {
        ctx.moveTo(cx - 10, cy + 4);
        ctx.lineTo(cx, cy - 6);
        ctx.lineTo(cx + 10, cy + 4);
      }
      ctx.stroke();
    }

    // Dynamic green guiding arrow around player pointing to extraction breach
    if (ready && engine.phase === 'PLAYING') {
      const cx = z.x + z.w / 2;
      const cy = z.y + z.h / 2;
      const d = dist(engine.player.x, engine.player.y, cx, cy);
      if (d > 140) {
        const a = Math.atan2(cy - engine.player.y, cx - engine.player.x);
        const ax = engine.player.x + Math.cos(a) * 38;
        const ay = engine.player.y + Math.sin(a) * 38;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(a);
        ctx.fillStyle = `rgba(34, 197, 94, ${0.8 + pulse * 0.2})`;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, -7);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-6, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawEnemyVisionCone(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    blockers: Array<{ x: number; y: number; w: number; h: number }>,
    isFlashlight = false
  ): void {
    const effectiveFov = e.vigilantTimer > 0 ? e.visionFov * 1.45 : e.visionFov;
    const poly = buildVisionPolygon(
      e.x,
      e.y,
      e.angle,
      effectiveFov,
      e.visionRange,
      blockers,
      26
    );
    if (poly.length < 3) return;

    const isAlert = e.state === 'alert';
    const isSuspicious = !isAlert && e.suspicion > 0.02;
    const isVigilant = !isAlert && !isSuspicious && e.vigilantTimer > 0;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) {
      ctx.lineTo(poly[i].x, poly[i].y);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(e.x, e.y, 8, e.x, e.y, e.visionRange);
    if (isAlert) {
      grad.addColorStop(0, 'rgba(239, 68, 68, 0.32)');
      grad.addColorStop(0.75, 'rgba(239, 68, 68, 0.16)');
      grad.addColorStop(1, 'rgba(239, 68, 68, 0.04)');
    } else if (isSuspicious) {
      const s = e.suspicion;
      grad.addColorStop(0, `rgba(250, 204, 21, ${0.26 + s * 0.16})`);
      grad.addColorStop(0.75, `rgba(245, 158, 11, ${0.14 + s * 0.1})`);
      grad.addColorStop(1, 'rgba(245, 158, 11, 0.04)');
    } else if (isVigilant) {
      grad.addColorStop(0, 'rgba(251, 146, 60, 0.30)');
      grad.addColorStop(0.75, 'rgba(249, 115, 22, 0.14)');
      grad.addColorStop(1, 'rgba(249, 115, 22, 0.03)');
    } else if (isFlashlight) {
      // Clear warm-white patrol flashlight beam for Level 1 dusk recon
      grad.addColorStop(0, 'rgba(254, 249, 195, 0.34)');
      grad.addColorStop(0.7, 'rgba(253, 224, 71, 0.16)');
      grad.addColorStop(1, 'rgba(253, 224, 71, 0.03)');
    } else {
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
      grad.addColorStop(0.75, 'rgba(241, 245, 249, 0.12)');
      grad.addColorStop(1, 'rgba(241, 245, 249, 0.03)');
    }
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = isAlert
      ? 'rgba(239, 68, 68, 0.5)'
      : isSuspicious
        ? `rgba(250, 204, 21, ${0.48 + e.suspicion * 0.32})`
        : isVigilant
          ? 'rgba(251, 146, 60, 0.56)'
          : isFlashlight
            ? 'rgba(254, 240, 138, 0.48)'
            : 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  private drawBunkerVisionCones(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    visionBlockers: Rect[]
  ): void {
    for (const bk of engine.bunkers) {
      if (bk.state === 'destroyed') continue;
      const bx = bk.x + bk.w / 2;
      const by = bk.y + bk.h / 2;
      const blockersWithoutSelf = visionBlockers.filter(
        (r) => !(r.x === bk.x && r.y === bk.y && r.w === bk.w && r.h === bk.h)
      );
      const poly = buildVisionPolygon(
        bx,
        by,
        bk.currentAngle,
        bk.fov,
        bk.range,
        blockersWithoutSelf,
        26
      );
      if (poly.length < 3) continue;

      const firing = bk.alertTimer > 0;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.closePath();

      const grad = ctx.createRadialGradient(bx, by, 14, bx, by, bk.range);
      if (firing) {
        grad.addColorStop(0, 'rgba(239, 68, 68, 0.42)');
        grad.addColorStop(0.7, 'rgba(239, 68, 68, 0.22)');
        grad.addColorStop(1, 'rgba(239, 68, 68, 0.04)');
      } else {
        grad.addColorStop(0, 'rgba(249, 115, 22, 0.28)');
        grad.addColorStop(0.72, 'rgba(245, 158, 11, 0.14)');
        grad.addColorStop(1, 'rgba(245, 158, 11, 0.03)');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = firing ? 'rgba(248, 113, 113, 0.72)' : 'rgba(251, 146, 60, 0.48)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  private drawWireBreaches(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 5.2);
    for (const wb of engine.wireBreaches) {
      this.drawSingleWireBreach(ctx, wb, pulse, engine.wireCutCandidate === wb);
    }
  }

  private drawSingleWireBreach(
    ctx: CanvasRenderingContext2D,
    wb: WireBreachNode,
    pulse: number,
    isActive: boolean
  ): void {
    const cx = Math.round(wb.x + wb.w / 2);
    const cy = Math.round(wb.y + wb.h / 2);
    ctx.save();

    if (wb.cut) {
      // Passable cut opening: subtle footpath + splayed severed barbed-wire coils at both edges
      ctx.fillStyle = 'rgba(134, 239, 172, 0.12)';
      ctx.fillRect(wb.x + 6, wb.y - 6, wb.w - 12, wb.h + 12);

      // Left & right severed wire coil curls
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(wb.x, cy - 3);
      ctx.lineTo(wb.x + 9, cy - 8);
      ctx.moveTo(wb.x, cy + 3);
      ctx.lineTo(wb.x + 11, cy + 7);
      ctx.moveTo(wb.x + wb.w, cy - 3);
      ctx.lineTo(wb.x + wb.w - 9, cy - 8);
      ctx.moveTo(wb.x + wb.w, cy + 3);
      ctx.lineTo(wb.x + wb.w - 11, cy + 7);
      ctx.stroke();

      // Glinting severed wire tips
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(wb.x + 8, cy - 9, 2, 2);
      ctx.fillRect(wb.x + 10, cy + 6, 2, 2);
      ctx.fillRect(wb.x + wb.w - 10, cy - 9, 2, 2);
      ctx.fillRect(wb.x + wb.w - 12, cy + 6, 2, 2);

      // Small green breach tag
      ctx.font = 'bold 9px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.fillRect(cx - 20, wb.y + wb.h + 2, 40, 12);
      ctx.fillStyle = '#86efac';
      ctx.fillText('已剪开', cx, wb.y + wb.h + 11);
    } else {
      // Uncut weak-point section: subtle pulsing amber highlight & crisp pixel scissor icon
      ctx.fillStyle = isActive
        ? `rgba(250, 204, 21, ${0.26 + pulse * 0.14})`
        : `rgba(250, 204, 21, ${0.12 + pulse * 0.12})`;
      ctx.fillRect(wb.x - 2, wb.y - 4, wb.w + 4, wb.h + 8);

      ctx.strokeStyle = isActive
        ? '#fde047'
        : `rgba(253, 224, 71, ${0.42 + pulse * 0.38})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(wb.x - 1.5, wb.y - 3.5, wb.w + 3, wb.h + 7);
      ctx.setLineDash([]);

      // Pixel wire-cutter / scissors badge centered over weak section
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(cx - 10, cy - 8, 20, 16);
      ctx.strokeStyle = isActive ? '#38bdf8' : '#fde047';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(cx - 9.5, cy - 7.5, 19, 15);
      // Crossed scissor blades
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy - 4);
      ctx.lineTo(cx + 5, cy + 4);
      ctx.moveTo(cx + 5, cy - 4);
      ctx.lineTo(cx - 5, cy + 4);
      ctx.stroke();
      // Scissor handle loops
      ctx.fillStyle = '#facc15';
      ctx.fillRect(cx - 7, cy + 2, 3, 3);
      ctx.fillRect(cx + 4, cy + 2, 3, 3);

      // Subtle readable tag below
      ctx.font = 'bold 9px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
      ctx.fillRect(cx - 24, wb.y + wb.h + 4, 48, 12);
      ctx.fillStyle = isActive ? '#7dd3fc' : '#fef08a';
      ctx.fillText('剪网缺口', cx, wb.y + wb.h + 13);
    }

    ctx.restore();
  }

  private drawBunkers(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const bk of engine.bunkers) {
      this.drawSingleBunker(ctx, bk, engine.time);
    }
  }

  private drawSingleBunker(ctx: CanvasRenderingContext2D, bk: Bunker, time: number): void {
    const cx = Math.round(bk.x + bk.w / 2);
    const cy = Math.round(bk.y + bk.h / 2);

    ctx.save();
    if (bk.state === 'destroyed') {
      // Scorched radial blast crater beneath blasted bunker
      const scGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(bk.w, bk.h) * 0.78);
      scGrad.addColorStop(0, 'rgba(10, 12, 18, 0.72)');
      scGrad.addColorStop(0.65, 'rgba(20, 22, 28, 0.36)');
      scGrad.addColorStop(1, 'rgba(20, 22, 28, 0)');
      ctx.fillStyle = scGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(bk.w, bk.h) * 0.78, 0, Math.PI * 2);
      ctx.fill();

      // Shattered concrete masonry slabs with top-left catch-light & bottom-right shadow
      const slabs = [
        { x: bk.x + 2, y: bk.y + 4, w: 22, h: 16 },
        { x: bk.x + bk.w - 24, y: bk.y + 8, w: 20, h: 18 },
        { x: bk.x + 14, y: bk.y + bk.h - 16, w: 26, h: 12 },
      ];
      for (const s of slabs) {
        drawCastRectShadow(ctx, s.x, s.y, s.w, s.h, 3, 4, 0.34);
        ctx.fillStyle = '#3f4b5c';
        fillRoundedRect(ctx, s.x, s.y, s.w, s.h, 2);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(s.x + 1, s.y + 1, s.w - 4, 3);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        strokeRoundedRect(ctx, s.x, s.y, s.w, s.h, 2);
      }

      // Splintered burnt roof timbers
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.18);
      ctx.fillStyle = '#3d1c08';
      fillRoundedRect(ctx, -22, -6, 44, 5, 1.5);
      ctx.rotate(0.42);
      ctx.fillStyle = '#4f240a';
      fillRoundedRect(ctx, -18, 3, 36, 4.5, 1.5);
      ctx.restore();

      // Flickering ember core
      const flick = 0.5 + 0.5 * Math.sin(time * 15 + bk.x);
      ctx.fillStyle = `rgba(249, 115, 22, ${(0.75 + flick * 0.25).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(cx - 1, cy, 8 + flick * 2, 5.5 + flick, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.ellipse(cx - 1, cy, 4, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(cx - 24, bk.y + bk.h + 4, 48, 13);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('已摧毁', cx, bk.y + bk.h + 14);
      ctx.restore();
      return;
    }

    // 1. Deep oblique bottom-right cast shadow grounding the 2.5D pillbox
    drawCastRectShadow(ctx, bk.x, bk.y, bk.w, bk.h, 8, 9, 0.38);

    // 2. Visible 2.5D extruded concrete/masonry outer walls (south & east wall thickness!)
    const wallH = 10;
    const roofH = Math.max(16, bk.h - wallH);
    const roofW = bk.w - 4;

    // Shaded eastern concrete side face
    ctx.fillStyle = '#3b4654';
    ctx.fillRect(bk.x + bk.w - 6, bk.y + 3, 6, bk.h - 3);
    // Visible southern front concrete wall (faces player / river)
    const wallGrad = ctx.createLinearGradient(0, bk.y + roofH - 2, 0, bk.y + bk.h);
    wallGrad.addColorStop(0, '#556272');
    wallGrad.addColorStop(1, '#3b4554');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(bk.x, bk.y + roofH - 2, bk.w, wallH + 2);
    // Concrete block vertical joints on south wall
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    for (let jx = bk.x + 12; jx < bk.x + bk.w - 6; jx += 14) {
      ctx.fillRect(jx, bk.y + roofH, 1.5, wallH);
    }

    // Stacked rounded sandbag collar protecting the south bunker skirt (leaving center firing slit clear)
    for (let sx = bk.x + 2; sx < bk.x + bk.w - 8; sx += 11) {
      if (sx > cx - 15 && sx < cx + 7) continue;
      ctx.fillStyle = '#8b754c';
      fillRoundedRect(ctx, sx, bk.y + bk.h - 7, 10, 6.5, 2.5);
      ctx.fillStyle = '#cbb68a';
      fillRoundedRect(ctx, sx + 1.5, bk.y + bk.h - 6.2, 6.5, 2.3, 1);
      ctx.strokeStyle = '#473a24';
      ctx.lineWidth = 0.8;
      strokeRoundedRect(ctx, sx, bk.y + bk.h - 7, 10, 6.5, 2.5);
    }

    // 3. Recessed pitch-black firing embrasure slit (射击孔黑洞) with concrete bevel frame
    ctx.fillStyle = '#27303d';
    fillRoundedRect(ctx, cx - 16, bk.y + bk.h - 11.5, 32, 9, 2);
    ctx.fillStyle = '#04060a';
    fillRoundedRect(ctx, cx - 13.5, bk.y + bk.h - 9.8, 27, 6.2, 1.5);
    // Subtle moonlit lower sill catch-light under firing slit
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(cx - 13, bk.y + bk.h - 3.6, 26, 1.1);

    // 4. Overhanging heavy 2.5D concrete-and-log roof slab with eave shadow
    ctx.fillStyle = 'rgba(8, 12, 20, 0.48)';
    ctx.fillRect(bk.x + 1, bk.y + roofH - 1, bk.w - 1, 3.5);

    const roofGrad = ctx.createLinearGradient(bk.x, bk.y, bk.x + bk.w, bk.y + roofH);
    roofGrad.addColorStop(0, '#8593a3');
    roofGrad.addColorStop(0.55, '#647282');
    roofGrad.addColorStop(1, '#475363');
    ctx.fillStyle = roofGrad;
    fillRoundedRect(ctx, bk.x, bk.y, roofW + 4, roofH, 3);

    // Top-left cold moonlight rim highlight on roof slab
    ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.fillRect(bk.x + 2, bk.y + 1, bk.w - 5, 2.2);
    ctx.fillRect(bk.x + 1, bk.y + 1, 2.2, roofH - 4);

    // Heavy reinforcement log timber deck set into roof top
    const logX = bk.x + 6;
    const logY = bk.y + 5;
    const logW = bk.w - 12;
    const logH = Math.max(10, roofH - 10);
    ctx.fillStyle = '#4e321a';
    fillRoundedRect(ctx, logX, logY, logW, logH, 2);
    for (let ly = logY + 1; ly < logY + logH - 2; ly += 5.5) {
      ctx.fillStyle = '#7c522d';
      fillRoundedRect(ctx, logX + 1, ly, logW - 2, 4.2, 1.5);
      // Rounded log top highlight
      ctx.fillStyle = '#a37142';
      ctx.fillRect(logX + 2, ly + 0.6, logW - 4, 1.3);
      // Crevice line
      ctx.fillStyle = '#2e1c0e';
      ctx.fillRect(logX + 1, ly + 4.1, logW - 2, 1);
    }
    // Iron cross-straps bolting roof logs
    ctx.fillStyle = '#272f3b';
    ctx.fillRect(logX + 6, logY, 3.5, logH);
    ctx.fillRect(logX + logW - 9.5, logY, 3.5, logH);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(logX + 7, logY + 2, 1.5, 1.5);
    ctx.fillRect(logX + logW - 8.5, logY + 2, 1.5, 1.5);

    // Subtle rear access hatch (visual clue that flanks/rear are vulnerable to satchels!)
    ctx.fillStyle = '#1e293b';
    fillRoundedRect(ctx, cx - 9, bk.y + 1, 18, 5, 1.5);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(cx - 2.5, bk.y + 2.2, 5, 2);

    // Crisp outer dark contour
    ctx.strokeStyle = '#131b26';
    ctx.lineWidth = 1.4;
    strokeRoundedRect(ctx, bk.x + 0.5, bk.y + 0.5, bk.w - 1, bk.h - 1, 3);

    // 5. Swiveling heavy machine-gun barrel emerging from front embrasure
    ctx.save();
    ctx.translate(cx, bk.y + bk.h - 7);
    ctx.rotate(bk.currentAngle);
    ctx.fillStyle = 'rgba(8, 12, 20, 0.45)';
    ctx.fillRect(-2, 0.5, 24, 5);
    ctx.fillStyle = '#1e293b';
    fillRoundedRect(ctx, -4, -3.2, 22, 6.4, 1.5);
    // Cooling jacket metallic highlight
    ctx.fillStyle = '#64748b';
    ctx.fillRect(4, -2.3, 11, 2.2);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(16, -1.8, 7, 3.6);
    if (bk.muzzleFlash > 0) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.ellipse(27, 0, 7, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.ellipse(31, 0, 4.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Armed timed satchel charge blinking on bunker roof/rear + 124px blast danger circle
    if (bk.state === 'armed') {
      const blink = Math.floor(time * 16) % 2 === 0;
      const pulse = 0.5 + 0.5 * Math.sin(time * 18);

      // Satchel charge stuck on rear-center roof
      ctx.fillStyle = '#78350f';
      fillRoundedRect(ctx, cx - 7, bk.y + 4, 14, 11, 2);
      ctx.strokeStyle = '#291506';
      ctx.lineWidth = 1;
      strokeRoundedRect(ctx, cx - 7, bk.y + 4, 14, 11, 2);
      ctx.fillStyle = blink ? '#ef4444' : '#fde047';
      ctx.fillRect(cx - 4, bk.y + 7, 8, 5);

      // Pulsing blast radius ring (124px)
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.55 + pulse * 0.4})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, 124, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Countdown badge above bunker
      ctx.fillStyle = 'rgba(127, 29, 29, 0.9)';
      ctx.fillRect(cx - 40, bk.y - 24, 80, 18);
      ctx.strokeStyle = blink ? '#fef08a' : '#ef4444';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(cx - 39.5, bk.y - 23.5, 79, 17);
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`起爆 ${Math.max(0, bk.fuseTimer).toFixed(1)}s`, cx, bk.y - 11);
    } else {
      // Clean label beneath intact bunker
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      const labelW = Math.max(66, bk.label.length * 11 + 8);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(cx - labelW / 2, bk.y - 18, labelW, 14);
      ctx.fillStyle = bk.alertTimer > 0 ? '#fca5a5' : '#fdba74';
      ctx.fillText(bk.label, cx, bk.y - 8);
    }

    ctx.restore();
  }

  private drawMoonlightTint(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    // Strictly lightweight pre-dawn moonlight atmosphere (<= 0.11 alpha, 0 in dusk Level 1!)
    const { width: w, height: h } = engine.currentLevel.mapSize;
    const pal = engine.currentLevel.terrain;
    const alpha = engine.powerOutageTimer > 0 ? pal.outageTintAlpha : pal.nightTintAlpha;
    if (alpha <= 0 && engine.powerFlickerTimer <= 0) return;

    ctx.save();
    if (alpha > 0) {
      ctx.fillStyle = `rgba(18, 34, 58, ${alpha})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Brief subtle power-cut flicker glint when cutting or restoring generator power
    if (engine.powerFlickerTimer > 0 && Math.floor(engine.time * 24) % 2 === 0) {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.08)';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  private drawSearchlightBeam(
    ctx: CanvasRenderingContext2D,
    sl: Searchlight,
    poly: Vec2[],
    exposure: number,
    time: number
  ): void {
    if (poly.length < 3) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) {
      ctx.lineTo(poly[i].x, poly[i].y);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(sl.x, sl.y, 10, sl.x, sl.y, sl.range);
    const boost = exposure > 0.04 ? 0.16 : 0;
    grad.addColorStop(0, `rgba(255, 240, 170, ${0.44 + boost})`);
    grad.addColorStop(0.55, `rgba(250, 204, 75, ${0.22 + boost * 0.6})`);
    grad.addColorStop(1, 'rgba(245, 175, 40, 0.03)');

    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle dusty beam core ray
    const coreEndX = sl.x + Math.cos(sl.angle) * (sl.range * 0.85);
    const coreEndY = sl.y + Math.sin(sl.angle) * (sl.range * 0.85);
    ctx.strokeStyle = `rgba(254, 249, 195, ${0.14 + 0.05 * Math.sin(time * 5)})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(sl.x, sl.y);
    ctx.lineTo(coreEndX, coreEndY);
    ctx.stroke();

    ctx.strokeStyle =
      exposure > 0.04 ? 'rgba(254, 240, 138, 0.78)' : 'rgba(253, 224, 110, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  private drawAircraftBeaconsGlow(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const a of engine.aircraft) {
      if (a.state === 'destroyed') {
        // Warm firelight glow over burning wreckage
        const flick = 0.22 + 0.1 * Math.sin(engine.time * 16 + a.x);
        const fg = ctx.createRadialGradient(a.x, a.y, 4, a.x, a.y, 72);
        fg.addColorStop(0, `rgba(251, 146, 60, ${flick})`);
        fg.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 72, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      // Rhythmic blinking red wingtip warning strobe lights (敌机警示灯)
      const pulse = Math.sin(engine.time * 4.2 + a.x * 0.02);
      if (pulse > 0.15) {
        const strength = (pulse - 0.15) / 0.85;
        const tips = [
          { x: a.x, y: a.y - 44 },
          { x: a.x, y: a.y + 44 },
        ];
        for (const tip of tips) {
          const g = ctx.createRadialGradient(tip.x, tip.y, 1, tip.x, tip.y, 24);
          g.addColorStop(0, `rgba(255, 120, 120, ${0.85 * strength})`);
          g.addColorStop(0.45, `rgba(239, 68, 68, ${0.35 * strength})`);
          g.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(tip.x, tip.y, 24, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#fecaca';
          ctx.fillRect(Math.round(tip.x) - 1, Math.round(tip.y) - 1, 3, 3);
        }
      }
    }

    // Warm firelight glow over destroyed MG bunkers (Level 3 ruins)
    for (const bk of engine.bunkers) {
      if (bk.state !== 'destroyed') continue;
      const bx = bk.x + bk.w / 2;
      const by = bk.y + bk.h / 2;
      const flick = 0.2 + 0.09 * Math.sin(engine.time * 15 + bx);
      const fg = ctx.createRadialGradient(bx, by, 4, bx, by, 68);
      fg.addColorStop(0, `rgba(251, 146, 60, ${flick})`);
      fg.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(bx, by, 68, 0, Math.PI * 2);
      ctx.fill();
    }

    // Muzzle flash warm halo
    if (engine.player.muzzleFlash > 0) {
      const mx = engine.player.x + Math.cos(engine.player.angle) * 20;
      const my = engine.player.y + Math.sin(engine.player.angle) * 20;
      const g = ctx.createRadialGradient(mx, my, 2, mx, my, 64);
      g.addColorStop(0, 'rgba(254, 249, 195, 0.72)');
      g.addColorStop(0.4, 'rgba(251, 146, 60, 0.3)');
      g.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(mx, my, 64, 0, Math.PI * 2);
      ctx.fill();
    }

    // Explosion fireball warm bloom
    for (const el of engine.explosionLights) {
      const t = el.life / el.maxLife;
      const g = ctx.createRadialGradient(el.x, el.y, 6, el.x, el.y, el.radius * 0.75);
      g.addColorStop(0, `rgba(254, 240, 138, ${0.55 * t})`);
      g.addColorStop(0.45, `rgba(249, 115, 22, ${0.28 * t})`);
      g.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(el.x, el.y, el.radius * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }

    // Level 2 Crossing Landing Zone green double-flash signal lantern bloom
    if (engine.extractionSignalSent && engine.extractionSignalAnimTimer > 0) {
      const t = engine.extractionSignalAnimTimer;
      // Two distinct soft green pulses over 1.15s: Flash #1 (1.15..0.72) and Flash #2 (0.52..0.10)
      let intensity = 0;
      if (t > 0.72) {
        intensity = Math.sin(((t - 0.72) / 0.43) * Math.PI);
      } else if (t > 0.1 && t < 0.54) {
        intensity = Math.sin(((t - 0.1) / 0.44) * Math.PI);
      }
      if (intensity > 0.02) {
        const z = engine.currentLevel.extractionZone;
        const sx = z.x + z.w / 2;
        const sy = z.y + z.h / 2;
        const r = 110 + intensity * 75;
        const sg = ctx.createRadialGradient(sx, sy, 6, sx, sy, r);
        sg.addColorStop(0, `rgba(187, 247, 208, ${(0.88 * intensity).toFixed(3)})`);
        sg.addColorStop(0.4, `rgba(74, 222, 128, ${(0.45 * intensity).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(34, 197, 94, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawSearchlightLamp(
    ctx: CanvasRenderingContext2D,
    sl: Searchlight,
    powered: boolean
  ): void {
    ctx.save();
    ctx.translate(Math.round(sl.x), Math.round(sl.y));
    ctx.rotate(sl.angle);
    // Swivel searchlight housing
    ctx.fillStyle = '#334155';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.fillStyle = powered ? '#fef08a' : '#475569';
    ctx.fillRect(5, -5, 4, 10);
    ctx.fillStyle = powered ? '#f59e0b' : '#1e293b';
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  }

  private drawObstacle(
    ctx: CanvasRenderingContext2D,
    o: Obstacle,
    isRiverStyle = false
  ): void {
    ctx.save();

    if (o.kind === 'sandbag') {
      const damaged = o.hp < o.maxHp * 0.5;
      const flash = o.hitFlash > 0;
      const horizontal = o.w >= o.h;

      // Grounding bottom-right oblique shadow under sandbag breastwork
      drawCastRectShadow(ctx, o.x, o.y, o.w, o.h, damaged ? 3 : 5, damaged ? 4 : 6, 0.32);

      // Helper to render one plump rounded 2.5D burlap sandbag with crevice outline, top-left highlight & bottom-right shade
      const drawBag = (bx: number, by: number, bw: number, bh: number, isTopTier: boolean) => {
        if (bw < 4 || bh < 4) return;
        const rad = Math.min(4.2, bw * 0.35, bh * 0.35);
        // Dark burlap underside / thickness
        ctx.fillStyle = flash
          ? '#f5ecd7'
          : isTopTier
            ? damaged
              ? '#8f784f'
              : '#bda474'
            : damaged
              ? '#78633f'
              : '#a28a5d';
        fillRoundedRect(ctx, bx, by, bw, bh, rad);

        if (!flash) {
          // Bottom-right shaded belly
          ctx.fillStyle = 'rgba(54, 42, 24, 0.34)';
          fillRoundedRect(ctx, bx + 1.5, by + bh * 0.58, bw - 2, bh * 0.38, rad * 0.6);

          // Top-left moonlit highlight crest
          ctx.fillStyle = isTopTier ? 'rgba(244, 232, 202, 0.55)' : 'rgba(226, 210, 174, 0.38)';
          fillRoundedRect(ctx, bx + 1.8, by + 1.2, Math.max(2, bw - 4.5), Math.max(1.8, bh * 0.32), rad * 0.5);

          // Stitched burlap tie creases near ends
          ctx.fillStyle = 'rgba(68, 52, 28, 0.45)';
          if (bw >= bh) {
            ctx.fillRect(bx + 2.2, by + bh * 0.3, 1.2, bh * 0.4);
            ctx.fillRect(bx + bw - 3.4, by + bh * 0.3, 1.2, bh * 0.4);
          } else {
            ctx.fillRect(bx + bw * 0.3, by + 2.2, bw * 0.4, 1.2);
            ctx.fillRect(bx + bw * 0.3, by + bh - 3.4, bw * 0.4, 1.2);
          }
        }

        // Deep crevice outline separating individual sandbags
        ctx.strokeStyle = damaged ? '#3f321e' : '#524127';
        ctx.lineWidth = 1.05;
        strokeRoundedRect(ctx, bx, by, bw, bh, rad);
      };

      if (damaged) {
        // Spilled loose sand halo around compromised bags
        ctx.fillStyle = 'rgba(150, 128, 88, 0.52)';
        for (let i = 0; i < 7; i++) {
          const sx = o.x - 3 + hash2d(o.damageSeed + i * 2.3, 4.1) * (o.w + 6);
          const sy = o.y - 3 + hash2d(8.7, o.damageSeed + i * 4.5) * (o.h + 6);
          ctx.beginPath();
          ctx.ellipse(sx, sy, 4.5, 3, i * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Dark earthen mortar / crevice bed underneath staggered courses
      ctx.fillStyle = damaged ? '#53442c' : '#635133';
      fillRoundedRect(ctx, o.x + 0.5, o.y + 1, o.w - 1, o.h - 1, 3.5);

      if (horizontal) {
        const bagW = 17;
        const rowH = Math.max(7.5, Math.min(11, o.h * 0.54));
        // Bottom/rear course
        let idx = 0;
        for (let bx = o.x; bx < o.x + o.w - 4; bx += bagW - 1, idx++) {
          const bw = Math.min(bagW, o.x + o.w - bx);
          if (damaged && idx % 4 === 2) continue;
          drawBag(bx, o.y + o.h - rowH, bw, rowH, false);
        }
        // Staggered overlapping top course
        idx = 0;
        for (let bx = o.x - 5; bx < o.x + o.w - 4; bx += bagW - 1, idx++) {
          const x0 = Math.max(o.x, bx);
          const bw = Math.min(bx + bagW, o.x + o.w) - x0;
          if (damaged && idx % 3 === 1) {
            // Torn sandbag crater spilling dark sand
            ctx.fillStyle = '#473923';
            ctx.beginPath();
            ctx.ellipse(x0 + bw * 0.5, o.y + rowH * 0.55, Math.max(3, bw * 0.36), 3.4, 0, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          drawBag(x0, o.y, bw, rowH, true);
        }
      } else {
        const bagH = 17;
        const colW = Math.max(7.5, Math.min(11, o.w * 0.54));
        // East shaded course
        let idx = 0;
        for (let by = o.y; by < o.y + o.h - 4; by += bagH - 1, idx++) {
          const bh = Math.min(bagH, o.y + o.h - by);
          if (damaged && idx % 4 === 2) continue;
          drawBag(o.x + o.w - colW, by, colW, bh, false);
        }
        // Staggered overlapping west/top lit course
        idx = 0;
        for (let by = o.y - 5; by < o.y + o.h - 4; by += bagH - 1, idx++) {
          const y0 = Math.max(o.y, by);
          const bh = Math.min(by + bagH, o.y + o.h) - y0;
          if (damaged && idx % 3 === 1) {
            ctx.fillStyle = '#473923';
            ctx.beginPath();
            ctx.ellipse(o.x + colW * 0.55, y0 + bh * 0.5, 3.4, Math.max(3, bh * 0.36), 0, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          drawBag(o.x, y0, colW, bh, true);
        }
      }

      // Subtle durability hairline only when damaged (<100%)
      if (o.hp < o.maxHp) {
        const ratio = Math.max(0, o.hp / o.maxHp);
        const bx = Math.round(o.x + o.w / 2 - 12);
        const by = o.y - 6;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(bx, by, 24, 3);
        ctx.fillStyle = ratio < 0.5 ? '#f97316' : '#e5c687';
        ctx.fillRect(bx, by, Math.round(24 * ratio), 3);
      }
    } else if (o.kind === 'crate') {
      // 2.5D Military Munitions Crate: oblique shadow + south/east wooden wall thickness + plank seams + iron corner brackets
      drawCastRectShadow(ctx, o.x, o.y, o.w, o.h, 5, 6, 0.34);

      const sideDepth = Math.min(6, Math.max(4, Math.floor(Math.min(o.w, o.h) * 0.16)));
      const topW = o.w - sideDepth * 0.55;
      const topH = o.h - sideDepth;

      // Visible south dark wood wall face
      ctx.fillStyle = '#5c4327';
      ctx.fillRect(o.x, o.y + topH, o.w, sideDepth);
      // Visible east darkest wood side edge
      ctx.fillStyle = '#46321b';
      ctx.fillRect(o.x + topW, o.y + 1, o.w - topW, o.h - 1);

      // Top lid lit plank surface
      const lidGrad = ctx.createLinearGradient(o.x, o.y, o.x + topW, o.y + topH);
      lidGrad.addColorStop(0, '#ba9768');
      lidGrad.addColorStop(0.65, '#9d7b50');
      lidGrad.addColorStop(1, '#82633d');
      ctx.fillStyle = lidGrad;
      ctx.fillRect(o.x, o.y, topW, topH);

      // Recessed inner plank slats
      const innerPad = 3;
      if (topW > 12 && topH > 12) {
        ctx.fillStyle = '#8b6a42';
        ctx.fillRect(o.x + innerPad, o.y + innerPad, topW - innerPad * 2, topH - innerPad * 2);
        ctx.strokeStyle = 'rgba(62, 43, 22, 0.55)';
        ctx.lineWidth = 1;
        const plankStep = 6;
        for (let py = o.y + innerPad + plankStep; py < o.y + topH - innerPad; py += plankStep) {
          ctx.beginPath();
          ctx.moveTo(o.x + innerPad, py);
          ctx.lineTo(o.x + topW - innerPad, py);
          ctx.stroke();
        }
        // Diagonal timber cross-brace
        ctx.strokeStyle = '#6c4f2e';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(o.x + innerPad + 1, o.y + innerPad + 1);
        ctx.lineTo(o.x + topW - innerPad - 1, o.y + topH - innerPad - 1);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(232, 209, 169, 0.35)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(o.x + innerPad + 1, o.y + innerPad);
        ctx.lineTo(o.x + topW - innerPad - 1, o.y + topH - innerPad - 2);
        ctx.stroke();
      }

      // Top-left moonlight bevel edge on lid
      ctx.fillStyle = 'rgba(246, 232, 200, 0.42)';
      ctx.fillRect(o.x + 1, o.y + 1, topW - 2, 1.5);
      ctx.fillRect(o.x + 1, o.y + 1, 1.5, topH - 2);

      // Heavy iron corner brackets with tiny bright steel rivets (铁皮包角)
      const bkSz = Math.min(6, Math.max(4, Math.floor(Math.min(topW, topH) * 0.22)));
      ctx.fillStyle = '#27303c';
      ctx.fillRect(o.x, o.y, bkSz, 2.5);
      ctx.fillRect(o.x, o.y, 2.5, bkSz);
      ctx.fillRect(o.x + topW - bkSz, o.y, bkSz, 2.5);
      ctx.fillRect(o.x + topW - 2.5, o.y, 2.5, bkSz);
      ctx.fillRect(o.x, o.y + topH - 2.5, bkSz, 2.5);
      ctx.fillRect(o.x, o.y + topH - bkSz, 2.5, bkSz);
      ctx.fillRect(o.x + topW - bkSz, o.y + topH - 2.5, bkSz, 2.5);
      ctx.fillRect(o.x + topW - 2.5, o.y + topH - bkSz, 2.5, bkSz);
      // Rivet glints
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(o.x + 1, o.y + 1, 1.2, 1.2);
      ctx.fillRect(o.x + topW - 2.2, o.y + 1, 1.2, 1.2);
      ctx.fillRect(o.x + 1, o.y + topH - 2.2, 1.2, 1.2);

      // Outer dark contour
      ctx.strokeStyle = '#2c1e0f';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1);
    } else if (o.kind === 'tower') {
      // 2.5D Watchtower / Barracks / Guardhouse: tall oblique shadow + visible south/east wall thickness + overhanging roof + dark firing slits
      drawCastRectShadow(ctx, o.x, o.y, o.w, o.h, 9, 10, 0.38);

      const wallThick = Math.min(11, Math.max(7, Math.floor(o.h * 0.24)));
      const eastThick = Math.min(7, Math.max(4, Math.floor(o.w * 0.14)));
      const roofW = o.w - eastThick;
      const roofH = o.h - wallThick;

      if (isRiverStyle) {
        // Rustic riverside wooden watchtower (2.5D timber walls + pitched log roof)
        ctx.fillStyle = '#472e18';
        ctx.fillRect(o.x, o.y + roofH, o.w, wallThick);
        ctx.fillStyle = '#332010';
        ctx.fillRect(o.x + roofW, o.y + 2, eastThick, o.h - 2);

        // Dark south firing embrasure slit on wooden tower wall
        ctx.fillStyle = '#070a0f';
        fillRoundedRect(ctx, o.x + roofW * 0.26, o.y + roofH + 2.5, roofW * 0.48, Math.max(3.5, wallThick - 5), 1);

        // Eave shadow cast onto south wall
        ctx.fillStyle = 'rgba(8, 12, 20, 0.45)';
        ctx.fillRect(o.x, o.y + roofH, roofW + 2, 2.5);

        // Pitched overhanging wooden roof (lit top-left slope, darker bottom-right slope)
        const rGrad = ctx.createLinearGradient(o.x, o.y, o.x + roofW, o.y + roofH);
        rGrad.addColorStop(0, '#96683e');
        rGrad.addColorStop(0.55, '#774f2c');
        rGrad.addColorStop(1, '#58381d');
        ctx.fillStyle = rGrad;
        fillRoundedRect(ctx, o.x - 1, o.y - 1, roofW + 3, roofH + 2, 2.5);

        // Roof timber plank seams
        ctx.fillStyle = 'rgba(42, 24, 10, 0.42)';
        for (let py = o.y + 5; py < o.y + roofH - 2; py += 6) {
          ctx.fillRect(o.x + 1, py, roofW - 1, 1.3);
        }
        // Central roof ridge beam with top-left highlight
        const midY = o.y + roofH * 0.5;
        ctx.fillStyle = '#3a2210';
        ctx.fillRect(o.x + 1, midY - 1, roofW, 3);
        ctx.fillStyle = '#c4905c';
        ctx.fillRect(o.x + 1, midY - 1.5, roofW, 1.3);

        // Four beveled corner timber posts
        ctx.fillStyle = '#2d1a0b';
        const ps = 6;
        ctx.fillRect(o.x, o.y, ps, ps);
        ctx.fillRect(o.x + roofW - ps + 1, o.y, ps, ps);
        ctx.fillRect(o.x, o.y + roofH - ps + 1, ps, ps);
        ctx.fillRect(o.x + roofW - ps + 1, o.y + roofH - ps + 1, ps, ps);
        ctx.fillStyle = '#b7824e';
        ctx.fillRect(o.x + 1, o.y + 1, 2.5, 2.5);
        ctx.fillRect(o.x + roofW - ps + 2, o.y + 1, 2.5, 2.5);

        ctx.strokeStyle = '#1f1207';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1);
      } else {
        // Reinforced concrete military watchtower / guardhouse / barracks block (2.5D extruded)
        // South concrete wall (mid-dark) + East concrete wall (deepest shade)
        const sWall = ctx.createLinearGradient(0, o.y + roofH, 0, o.y + o.h);
        sWall.addColorStop(0, '#4d5b6d');
        sWall.addColorStop(1, '#333e4d');
        ctx.fillStyle = sWall;
        ctx.fillRect(o.x, o.y + roofH, o.w, wallThick);

        ctx.fillStyle = '#2b3544';
        ctx.fillRect(o.x + roofW, o.y + 2, eastThick, o.h - 2);

        // Recessed pitch-black firing slits / barracks windows along south wall
        const slitCount = Math.max(1, Math.floor(roofW / 28));
        const slitSpacing = roofW / (slitCount + 1);
        for (let i = 1; i <= slitCount; i++) {
          const sx = o.x + slitSpacing * i - 6;
          const sy = o.y + roofH + Math.max(2, wallThick * 0.28);
          ctx.fillStyle = '#070a10';
          fillRoundedRect(ctx, sx, sy, 12, Math.max(3.5, wallThick * 0.42), 1);
          ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
          ctx.fillRect(sx, sy + Math.max(3.5, wallThick * 0.42), 12, 0.9);
        }

        // Eave shadow cast by roof lip onto south & east walls
        ctx.fillStyle = 'rgba(7, 11, 18, 0.5)';
        ctx.fillRect(o.x + 1, o.y + roofH, roofW + 2, 2.5);
        ctx.fillRect(o.x + roofW, o.y + 2, 2.2, roofH);

        // Elevated concrete roof slab (top-left moonlit -> bottom-right shadowed)
        const rGrad = ctx.createLinearGradient(o.x, o.y, o.x + roofW, o.y + roofH);
        rGrad.addColorStop(0, '#8d9cad');
        rGrad.addColorStop(0.55, '#687687');
        rGrad.addColorStop(1, '#4c596a');
        ctx.fillStyle = rGrad;
        fillRoundedRect(ctx, o.x, o.y, roofW + 1, roofH + 1, 2);

        // Parapet inner recessed roof deck
        if (roofW > 18 && roofH > 16) {
          ctx.fillStyle = '#566373';
          ctx.fillRect(o.x + 4, o.y + 4, roofW - 8, roofH - 8);
          // Inner top-left parapet drop shadow
          ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
          ctx.fillRect(o.x + 4, o.y + 4, roofW - 8, 2.2);
          ctx.fillRect(o.x + 4, o.y + 4, 2.2, roofH - 8);
          // Subtle roof concrete panel seam
          ctx.strokeStyle = 'rgba(30, 41, 59, 0.32)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(o.x + roofW * 0.5, o.y + 4);
          ctx.lineTo(o.x + roofW * 0.5, o.y + roofH - 4);
          ctx.stroke();
        }

        // Crisp top-left cold-moonlight parapet catch-light
        ctx.fillStyle = 'rgba(226, 232, 240, 0.52)';
        ctx.fillRect(o.x + 1, o.y + 1, roofW - 2, 2);
        ctx.fillRect(o.x + 1, o.y + 1, 2, roofH - 2);

        // Reinforced corner buttress blocks
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(o.x + 1, o.y + 1, 5, 5);
        ctx.fillRect(o.x + roofW - 5, o.y + 1, 5, 5);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(o.x + 1, o.y + roofH - 5, 5, 5);
        ctx.fillRect(o.x + roofW - 5, o.y + roofH - 5, 5, 5);

        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1);
      }
    } else if (o.kind === 'rock') {
      // Faceted 2.5D river boulder with bottom-right grounding shadow, wet water rim & moonlit top-left ridge
      const rcx = Math.round(o.x + o.w / 2);
      const rcy = Math.round(o.y + o.h / 2);
      drawGroundShadowEllipse(ctx, rcx, rcy, o.w * 0.5, o.h * 0.45, 4, 5, 0.3);

      // Subtle wet ripple rim
      ctx.fillStyle = 'rgba(219, 234, 254, 0.24)';
      ctx.beginPath();
      ctx.ellipse(rcx, rcy + 1, o.w * 0.56, o.h * 0.53, 0, 0, Math.PI * 2);
      ctx.fill();

      // Main rock gradient body
      const rockGrad = ctx.createLinearGradient(o.x, o.y, o.x + o.w, o.y + o.h);
      rockGrad.addColorStop(0, '#8596a3');
      rockGrad.addColorStop(0.55, '#596772');
      rockGrad.addColorStop(1, '#36414b');
      ctx.fillStyle = rockGrad;
      ctx.beginPath();
      ctx.ellipse(rcx, rcy, o.w * 0.5, o.h * 0.47, 0, 0, Math.PI * 2);
      ctx.fill();

      // Faceted upper-left moonlit rock crest
      ctx.fillStyle = '#9db0bd';
      ctx.beginPath();
      ctx.ellipse(rcx - o.w * 0.11, rcy - o.h * 0.12, o.w * 0.28, o.h * 0.22, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
      ctx.beginPath();
      ctx.ellipse(rcx - o.w * 0.15, rcy - o.h * 0.17, o.w * 0.14, o.h * 0.09, -0.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(rcx, rcy, o.w * 0.5, o.h * 0.47, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (o.kind === 'fence') {
      // Barbed-wire & wooden stake airfield perimeter fence with cast pole shadows
      const midY = Math.round(o.y + o.h / 2);

      // Soft cast shadow on ground to bottom-right
      ctx.fillStyle = 'rgba(10, 16, 28, 0.22)';
      ctx.fillRect(o.x + 3, midY + 2, o.w, 5);

      // Tension wires
      ctx.strokeStyle = '#293545';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(o.x, midY - 3);
      ctx.lineTo(o.x + o.w, midY - 3);
      ctx.moveTo(o.x, midY + 3);
      ctx.lineTo(o.x + o.w, midY + 3);
      ctx.stroke();

      // Coiled barbed-wire loops & metallic moonlit glints
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.1;
      for (let bx = o.x + 6; bx < o.x + o.w - 6; bx += 13) {
        ctx.beginPath();
        ctx.ellipse(bx + 4, midY, 5.5, 4.5, 0.35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(bx + 2, midY - 2, 1.8, 1.8);
      }

      // 2.5D wooden stakes with cast shadows & lit top caps
      for (let px = o.x + 2; px <= o.x + o.w - 4; px += 28) {
        ctx.fillStyle = 'rgba(10, 16, 28, 0.32)';
        ctx.fillRect(px + 3, o.y + 3, 5, o.h + 2);
        ctx.fillStyle = '#3d2410';
        fillRoundedRect(ctx, px, o.y, 5.5, o.h, 1.2);
        ctx.fillStyle = '#7c522d';
        ctx.fillRect(px + 1, o.y + 1, 3, o.h - 2);
        ctx.fillStyle = '#b7824e';
        ctx.fillRect(px + 1, o.y + 1, 2.5, 2.5);
      }
    }
    ctx.restore();
  }

  private drawAircraft(ctx: CanvasRenderingContext2D, a: Aircraft, time: number): void {
    const ax = Math.round(a.x);
    const ay = Math.round(a.y);

    if (a.state === 'destroyed') {
      ctx.save();
      // Scorched blast crater beneath destroyed aircraft (world space)
      const crater = ctx.createRadialGradient(ax, ay, 8, ax, ay, 58);
      crater.addColorStop(0, 'rgba(12, 10, 10, 0.72)');
      crater.addColorStop(0.6, 'rgba(28, 22, 18, 0.38)');
      crater.addColorStop(1, 'rgba(28, 22, 18, 0)');
      ctx.fillStyle = crater;
      ctx.beginPath();
      ctx.ellipse(ax + 3, ay + 4, 60, 48, 0.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(ax, ay);
      ctx.rotate(a.angle);

      // Broken twisted wing stubs with exposed charred ribs
      ctx.fillStyle = '#1f262e';
      ctx.beginPath();
      ctx.moveTo(8, -8);
      ctx.lineTo(4, -39);
      ctx.lineTo(-12, -35);
      ctx.lineTo(-14, -7);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(9, 7);
      ctx.lineTo(2, 34);
      ctx.lineTo(-11, 28);
      ctx.lineTo(-10, 8);
      ctx.closePath();
      ctx.fill();

      // Twisted scorched fuselage frame
      ctx.fillStyle = '#262d36';
      fillRoundedRect(ctx, -44, -9, 86, 18, 5);
      ctx.strokeStyle = '#0f141a';
      ctx.lineWidth = 1.4;
      strokeRoundedRect(ctx, -44, -9, 86, 18, 5);

      // Torn curled aluminum skin & scorched structural ribs
      ctx.fillStyle = '#525f6d';
      ctx.fillRect(-30, -6, 18, 5);
      ctx.fillRect(10, -4, 17, 8);
      ctx.fillRect(-8, -31, 6, 15);
      ctx.fillRect(-5, 16, 8, 12);
      // Exposed blackened rib bars
      ctx.fillStyle = '#0f172a';
      for (let rx = -14; rx <= 8; rx += 5) {
        ctx.fillRect(rx, -7, 2, 14);
      }
      // Charred faded Hinomaru remnant on broken port wing
      ctx.fillStyle = 'rgba(127, 29, 29, 0.72)';
      ctx.beginPath();
      ctx.arc(-2, -25, 6.5, 0, Math.PI * 2);
      ctx.fill();

      // Glowing fire pocket & pulsing coals inside breached fuselage
      const flick = 0.5 + 0.5 * Math.sin(time * 16 + a.x);
      ctx.fillStyle = `rgba(234, 88, 12, ${(0.8 + flick * 0.2).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(-4, -1, 10 + flick * 2.5, 6.5 + flick * 1.5, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.ellipse(-4, -1, 5, 3.2, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 1. Unified WORLD-SPACE bottom-right cast aircraft shadow (drawn BEFORE aircraft rotation!)
    ctx.save();
    ctx.translate(ax + 7, ay + 9);
    ctx.rotate(a.angle);
    ctx.fillStyle = 'rgba(8, 13, 24, 0.34)';
    // Wing shadow
    ctx.beginPath();
    ctx.moveTo(14, -10);
    ctx.lineTo(8, -46);
    ctx.lineTo(-9, -46);
    ctx.lineTo(-15, -10);
    ctx.lineTo(-15, 10);
    ctx.lineTo(-9, 46);
    ctx.lineTo(8, 46);
    ctx.lineTo(14, 10);
    ctx.closePath();
    ctx.fill();
    // Fuselage & tail shadow
    fillRoundedRect(ctx, -48, -9, 98, 18, 8);
    fillRoundedRect(ctx, -46, -18, 13, 36, 4);
    ctx.restore();

    // 2. Detailed 2.5D Japanese Airfield Bomber/Fighter body
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a.angle);

    // Tapered thick main wings with metallic bevel shading
    const wingGrad = ctx.createLinearGradient(-15, -46, 15, 46);
    wingGrad.addColorStop(0, '#e2e8f0');
    wingGrad.addColorStop(0.45, '#cbd5e1');
    wingGrad.addColorStop(0.85, '#94a3b8');
    wingGrad.addColorStop(1, '#788699');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(14, -9);
    ctx.lineTo(8, -46);
    ctx.quadraticCurveTo(0, -49, -8, -46);
    ctx.lineTo(-15, -9);
    ctx.lineTo(-15, 9);
    ctx.lineTo(-8, 46);
    ctx.quadraticCurveTo(0, 49, 8, 46);
    ctx.lineTo(14, 9);
    ctx.closePath();
    ctx.fill();

    // Wing leading-edge bright highlight & trailing-edge dark flap shadow
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(13, -10);
    ctx.lineTo(8, -45);
    ctx.moveTo(13, 10);
    ctx.lineTo(8, 45);
    ctx.stroke();

    // Trailing aileron / flap seams & structural wing panel ribs
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-9, -43);
    ctx.lineTo(-9, -11);
    ctx.moveTo(-9, 11);
    ctx.lineTo(-9, 43);
    ctx.moveTo(-12, -24);
    ctx.lineTo(10, -24);
    ctx.moveTo(-12, 24);
    ctx.lineTo(10, 24);
    ctx.stroke();

    // Crisp wing contour
    ctx.strokeStyle = '#273445';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(14, -9);
    ctx.lineTo(8, -46);
    ctx.quadraticCurveTo(0, -49, -8, -46);
    ctx.lineTo(-15, -9);
    ctx.lineTo(-15, 9);
    ctx.lineTo(-8, 46);
    ctx.quadraticCurveTo(0, 49, 8, 46);
    ctx.lineTo(14, 9);
    ctx.closePath();
    ctx.stroke();

    // Tail horizontal stabilizer wings
    const tailGrad = ctx.createLinearGradient(0, -18, 0, 18);
    tailGrad.addColorStop(0, '#e2e8f0');
    tailGrad.addColorStop(0.55, '#cbd5e1');
    tailGrad.addColorStop(1, '#8595a8');
    ctx.fillStyle = tailGrad;
    ctx.beginPath();
    ctx.moveTo(-32, -5);
    ctx.lineTo(-36, -18);
    ctx.lineTo(-45, -17);
    ctx.lineTo(-47, -5);
    ctx.lineTo(-47, 5);
    ctx.lineTo(-45, 17);
    ctx.lineTo(-36, 18);
    ctx.lineTo(-32, 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#273445';
    ctx.lineWidth = 1.15;
    ctx.stroke();

    // Cylindrical tapered fuselage with top-to-bottom specular highlight-to-shadow gradient
    const fuseGrad = ctx.createLinearGradient(0, -10, 0, 10);
    fuseGrad.addColorStop(0, '#f8fafc');
    fuseGrad.addColorStop(0.28, '#e2e8f0');
    fuseGrad.addColorStop(0.62, '#aebcc9');
    fuseGrad.addColorStop(1, '#5d6b7c');
    ctx.fillStyle = fuseGrad;
    ctx.beginPath();
    ctx.moveTo(45, -7);
    ctx.quadraticCurveTo(22, -10.5, -14, -8.5);
    ctx.lineTo(-48, -4.5);
    ctx.lineTo(-48, 4.5);
    ctx.lineTo(-14, 8.5);
    ctx.quadraticCurveTo(22, 10.5, 45, 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#273445';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Fuselage panel rings & subtle dorsal spine highlight
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
    ctx.lineWidth = 0.9;
    for (const rx of [-32, -18, -2, 28]) {
      ctx.beginPath();
      ctx.moveTo(rx, -7.5);
      ctx.lineTo(rx, 7.5);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillRect(-36, -5.2, 66, 2.2);

    // Vertical tail fin ridge + slight side shadow
    ctx.fillStyle = '#94a3b8';
    fillRoundedRect(ctx, -47, -2, 15, 4, 1.5);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(-45, -1.3, 12, 1.4);

    // Dark armored radial engine cowling nose
    const cowlGrad = ctx.createLinearGradient(0, -8, 0, 8);
    cowlGrad.addColorStop(0, '#475569');
    cowlGrad.addColorStop(0.45, '#1e293b');
    cowlGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = cowlGrad;
    fillRoundedRect(ctx, 40, -7.5, 11, 15, 3);
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 1.1;
    strokeRoundedRect(ctx, 40, -7.5, 11, 15, 3);

    // Nose spinner cone + propeller blades & subtle idle shimmer arc
    ctx.fillStyle = 'rgba(226, 232, 240, 0.16)';
    ctx.beginPath();
    ctx.ellipse(53, 0, 2.2, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    fillRoundedRect(ctx, 51.5, -16, 2.8, 32, 1.2);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(51.5, -16, 2.8, 3.8);
    ctx.fillRect(51.5, 12.2, 2.8, 3.8);
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(52.5, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.arc(52.2, -1, 1.2, 0, Math.PI * 2);
    ctx.fill();

    // Framed teardrop glazed cockpit canopy with curved sky reflection
    const glassGrad = ctx.createLinearGradient(2, -5.5, 22, 5.5);
    glassGrad.addColorStop(0, '#38bdf8');
    glassGrad.addColorStop(0.35, '#1d4ed8');
    glassGrad.addColorStop(0.75, '#172554');
    glassGrad.addColorStop(1, '#0c1836');
    ctx.fillStyle = glassGrad;
    fillRoundedRect(ctx, 1, -5.2, 21, 10.4, 4.5);
    // Crisp specular glass streak
    ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
    fillRoundedRect(ctx, 4.5, -3.5, 11, 2.4, 1.2);
    // Metal canopy frame ribs
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.1;
    strokeRoundedRect(ctx, 1, -5.2, 21, 10.4, 4.5);
    ctx.beginPath();
    ctx.moveTo(9, -5);
    ctx.lineTo(9, 5);
    ctx.moveTo(16, -4.8);
    ctx.lineTo(16, 4.8);
    ctx.stroke();

    // Vivid Japanese Hinomaru red wing roundels + smaller fuselage insignia with subtle curved highlight
    const drawRoundel = (rx: number, ry: number, rad: number) => {
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(rx - 0.5, ry - 0.5, rad * 0.86, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 202, 202, 0.42)';
      ctx.beginPath();
      ctx.ellipse(rx - rad * 0.28, ry - rad * 0.3, rad * 0.34, rad * 0.2, -0.4, 0, Math.PI * 2);
      ctx.fill();
    };
    drawRoundel(-1, -29, 8.2);
    drawRoundel(-1, 29, 8.2);
    drawRoundel(-25, 0, 4.2);

    // Armed explosive satchel blinking on fuselage
    if (a.state === 'armed') {
      const blink = Math.floor(time * 14) % 2 === 0;
      ctx.fillStyle = '#78350f';
      fillRoundedRect(ctx, -9, -6, 13, 12, 2);
      ctx.strokeStyle = '#291506';
      ctx.lineWidth = 1;
      strokeRoundedRect(ctx, -9, -6, 13, 12, 2);
      ctx.fillStyle = blink ? '#ef4444' : '#fde047';
      ctx.fillRect(-5.5, -3, 6, 6);
    }

    ctx.restore();

    // Armed fuse warning blast ring & countdown text (unrotated)
    if (a.state === 'armed') {
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(time * 18);
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.55 + pulse * 0.4})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(a.x, a.y, 76, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.fillRect(a.x - 36, a.y - 57, 72, 18);
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`引爆 ${Math.max(0, a.fuseTimer).toFixed(1)}s`, a.x, a.y - 44);
      ctx.restore();
    }
  }

  private drawBarrel(ctx: CanvasRenderingContext2D, b: Barrel, time: number): void {
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    const r = b.radius;
    ctx.save();

    // 1. Unified bottom-right elliptical cast shadow grounding the steel drum
    drawGroundShadowEllipse(ctx, x, y + 2, r * 1.02, r * 0.72, 4.5, 5.5, 0.36);

    const ignitingFlash = b.state === 'igniting' && Math.floor(time * 24) % 2 === 0;

    // 2. 2.5D upright cylindrical drum lower wall thickness (gives clear standing height!)
    const sideGrad = ctx.createLinearGradient(x - r, y, x + r, y);
    if (ignitingFlash) {
      sideGrad.addColorStop(0, '#fef9c3');
      sideGrad.addColorStop(1, '#facc15');
    } else {
      sideGrad.addColorStop(0, '#b91c1c');
      sideGrad.addColorStop(0.35, '#991b1b');
      sideGrad.addColorStop(1, '#580d0d');
    }
    ctx.fillStyle = sideGrad;
    ctx.beginPath();
    ctx.ellipse(x, y + 3.2, r, r * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#380808';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Metallic rolled-steel reinforcement hoop stripe along cylinder belly
    if (!ignitingFlash) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.ellipse(x, y + 3.5, r - 0.8, r * 0.78, 0, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }

    // 3. Raised circular drum top lid (offset slightly upward for 2.5D perspective)
    const lidY = y - 2.2;
    const lidGrad = ctx.createRadialGradient(x - r * 0.35, lidY - r * 0.35, 1, x, lidY, r);
    if (ignitingFlash) {
      lidGrad.addColorStop(0, '#ffffff');
      lidGrad.addColorStop(1, '#fde047');
    } else {
      lidGrad.addColorStop(0, '#f87171');
      lidGrad.addColorStop(0.55, '#dc2626');
      lidGrad.addColorStop(1, '#991b1b');
    }
    ctx.fillStyle = lidGrad;
    ctx.beginPath();
    ctx.ellipse(x, lidY, r * 0.96, r * 0.84, 0, 0, Math.PI * 2);
    ctx.fill();

    // Raised crimped steel rim around lid + top-left specular crescent highlight
    ctx.strokeStyle = ignitingFlash ? '#ca8a04' : '#580d0d';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(254, 226, 226, 0.62)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(x, lidY, r * 0.8, r * 0.68, 0, Math.PI * 1.05, Math.PI * 1.85);
    ctx.stroke();

    // Vivid yellow hazard ring & crisp hazard exclamation emblem on top lid
    if (!ignitingFlash) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(x, lidY, r * 0.56, r * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny recessed steel bung cap (upper-right) & hazard mark center
      ctx.fillStyle = '#450a0a';
      ctx.beginPath();
      ctx.arc(x + r * 0.34, lidY - r * 0.25, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(x + r * 0.32, lidY - r * 0.27, 1, 0, Math.PI * 2);
      ctx.fill();

      // Bold hazard "!" icon
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(x - 1, lidY - 3.6, 2.1, 4.4);
      ctx.fillRect(x - 1, lidY + 1.8, 2.1, 1.8);
    }

    // Sputtering fuse spark when ignited via E
    if (b.state === 'igniting') {
      ctx.fillStyle = ignitingFlash ? '#ffffff' : '#f97316';
      ctx.beginPath();
      ctx.arc(x, lidY - r - 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`${Math.max(0, b.igniteTimer).toFixed(1)}s`, x, lidY - r - 7);
    }

    ctx.restore();
  }

  private drawDownedEnemy(ctx: CanvasRenderingContext2D, e: Enemy): void {
    const x = Math.round(e.x);
    const y = Math.round(e.y);
    ctx.save();
    ctx.globalAlpha = 0.8;

    // Ground contact shadow beneath fallen soldier
    drawGroundShadowEllipse(ctx, x, y, 13.5, 8.5, 2.5, 3, 0.28);

    ctx.translate(x, y);
    ctx.rotate(e.angle + 0.45);

    // Subtle dark crimson pool beneath gunfire/blast casualties
    if (!e.assassinated) {
      ctx.fillStyle = 'rgba(127, 29, 29, 0.56)';
      ctx.beginPath();
      ctx.ellipse(-2, 1.5, 13.5, 8.2, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Slumped dark military boots & legs
    ctx.fillStyle = '#1b222c';
    ctx.beginPath();
    ctx.ellipse(-12.5, -3.5, 4.2, 2.3, -0.2, 0, Math.PI * 2);
    ctx.ellipse(-11.5, 3.6, 4.2, 2.3, 0.25, 0, Math.PI * 2);
    ctx.fill();

    // Low-saturation rounded slumped torso silhouette per soldier class
    const isGunner = e.kind === 'gunner';
    const torsoColor =
      isGunner
        ? '#5c4b2b'
        : e.kind === 'officer'
          ? '#615133'
          : e.kind === 'grenadier'
            ? '#3e4d30'
            : e.kind === 'sapper'
              ? '#6e4526'
              : '#685834';
    const torsoH = isGunner ? 16 : 13;
    ctx.fillStyle = torsoColor;
    fillRoundedRect(ctx, -9, -torsoH / 2, 18.5, torsoH, 5);
    ctx.strokeStyle = '#151b24';
    ctx.lineWidth = 1;
    strokeRoundedRect(ctx, -9, -torsoH / 2, 18.5, torsoH, 5);

    if (isGunner) {
      ctx.fillStyle = '#3d321c';
      fillRoundedRect(ctx, -12, -5.5, 4.5, 11, 2);
    } else if (e.kind === 'officer') {
      // Desaturated dark-red collar tabs remain subtly recognizable
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(1.5, -4.8, 3.8, 2.2);
      ctx.fillRect(1.5, 2.6, 3.8, 2.2);
    } else if (e.kind === 'grenadier') {
      ctx.fillStyle = '#57432a';
      fillRoundedRect(ctx, -11.5, -4.8, 4, 9.6, 1.6);
    }

    // Fallen rounded steel helmet / cap with subtle highlight
    ctx.fillStyle = '#3f3a2c';
    ctx.beginPath();
    ctx.arc(8.5, -0.5, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#171a20';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(203, 213, 225, 0.22)';
    ctx.beginPath();
    ctx.arc(7.2, -1.8, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Dropped rifle / weapon lying beside body
    ctx.fillStyle = '#4a321c';
    fillRoundedRect(ctx, -4, 8.2, 7.5, 2.4, 1);
    ctx.fillStyle = '#202733';
    fillRoundedRect(ctx, 2, 8.5, 11, 1.9, 0.8);

    ctx.restore();
  }

  private drawEnemy(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    isTakedownTarget: boolean,
    time: number
  ): void {
    const x = Math.round(e.x);
    const y = Math.round(e.y);
    const isGunner = e.kind === 'gunner';
    const isOfficer = e.kind === 'officer';
    const isGrenadier = e.kind === 'grenadier';
    const isBayonet = e.kind === 'bayonet';
    const isSapper = e.kind === 'sapper';
    const flashing = e.hitFlash > 0;

    // Crimson rush aura when bayonet trooper / close infantry charges a reloading player!
    if (e.reloadRushTimer > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 18);
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.55 + pulse * 0.45).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(x, y, e.radius + 5 + pulse * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Target brackets if player is in backstab or "?" counter-kill range
    if (isTakedownTarget) {
      ctx.save();
      const pulse = 1 + Math.sin(time * 12) * 1.5;
      const r = e.radius + 7 + pulse;
      const isCounter = e.state === 'patrol' && e.suspicion > 0 && e.suspicion < 1;
      ctx.strokeStyle = isCounter ? '#fde047' : '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }

    // Unified world-space bottom-right grounding shadow (drawn BEFORE rotation)
    drawGroundShadowEllipse(
      ctx,
      x,
      y,
      isGunner ? e.radius * 1.12 : e.radius * 0.96,
      isGunner ? e.radius * 0.82 : e.radius * 0.72,
      4.2,
      5.2,
      0.34
    );

    ctx.save();
    ctx.translate(x, y);
    const stride = Math.sin(e.stepTimer) * 3.1;
    const walkSway = Math.sin(e.stepTimer) * 0.04;
    ctx.rotate(e.angle + walkSway);

    const recoil = e.muzzleFlash > 0 ? 2.8 : 0;

    // Alternating rounded dark leather military boots
    const bootY = isGunner ? 8.6 : 7.0;
    ctx.fillStyle = '#151c28';
    ctx.beginPath();
    ctx.ellipse(-2.5 + stride, -bootY, 4.2, 2.3, 0, 0, Math.PI * 2);
    ctx.ellipse(-2.5 - stride, bootY, 4.2, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(-1.0 + stride, -bootY - 0.3, 1.7, 0.9, 0, 0, Math.PI * 2);
    ctx.ellipse(-1.0 - stride, bootY - 0.3, 1.7, 0.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Class-specific rear backpacks / slung katana / field gear behind shoulders
    if (isGunner) {
      // Heavy steel ammo box backpack with brass cartridge feed
      ctx.fillStyle = flashing ? '#ffffff' : '#573619';
      fillRoundedRect(ctx, -14.2, -9.2, 7.2, 18.4, 2.5);
      if (!flashing) {
        ctx.fillStyle = '#784c24';
        fillRoundedRect(ctx, -13.2, -7.8, 4.6, 15.6, 1.6);
        ctx.strokeStyle = '#1c140c';
        ctx.lineWidth = 1;
        strokeRoundedRect(ctx, -14.2, -9.2, 7.2, 18.4, 2.5);
        // Brass belt rounds visible along pack
        ctx.fillStyle = '#facc15';
        for (let by = -5.5; by <= 5.5; by += 2.8) {
          ctx.fillRect(-11.8, by, 2.4, 1.4);
        }
      }
    } else if (isSapper) {
      // Heavy red-orange TNT demolition satchel pack on sapper's back
      ctx.fillStyle = flashing ? '#ffffff' : '#991b1b';
      fillRoundedRect(ctx, -14.2, -8.2, 7.8, 16.4, 2.6);
      if (!flashing) {
        ctx.fillStyle = '#ea580c';
        fillRoundedRect(ctx, -13.0, -6.8, 5.5, 13.6, 1.8);
        ctx.strokeStyle = '#290d07';
        ctx.lineWidth = 1;
        strokeRoundedRect(ctx, -14.2, -8.2, 7.8, 16.4, 2.6);
        // Bound dynamite bands
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-12.5, -4.5, 4.5, 2.2);
        ctx.fillRect(-12.5, 2.2, 4.5, 2.2);
      }
    } else if (isGrenadier) {
      // Field pack with 2 unmistakable green cylindrical grenades clipped on sides
      ctx.fillStyle = flashing ? '#ffffff' : '#5e4326';
      fillRoundedRect(ctx, -13.0, -8.2, 6.6, 16.4, 2.4);
      if (!flashing) {
        ctx.strokeStyle = '#1c140c';
        ctx.lineWidth = 1;
        strokeRoundedRect(ctx, -13.0, -8.2, 6.6, 16.4, 2.4);
        // Left & right side-mounted grenades
        ctx.fillStyle = '#4d7c0f';
        fillRoundedRect(ctx, -12.0, -7.2, 4.2, 5.2, 1.8);
        fillRoundedRect(ctx, -12.0, 2.0, 4.2, 5.2, 1.8);
        ctx.fillStyle = '#bef264';
        ctx.fillRect(-11.4, -6.2, 1.5, 3.0);
        ctx.fillRect(-11.4, 3.0, 1.5, 3.0);
      }
    } else if (isOfficer) {
      // Slung officer katana scabbard + gold tsuba + wrapped hilt on left hip
      ctx.fillStyle = flashing ? '#ffffff' : '#334155';
      fillRoundedRect(ctx, -14.5, -12.6, 17.5, 2.5, 1.1);
      if (!flashing) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-13.5, -12.1, 14.5, 0.8);
        // Gold guard (tsuba) & red-wrapped hilt
        ctx.fillStyle = '#facc15';
        fillRoundedRect(ctx, 1.2, -13.8, 2.2, 4.8, 0.8);
        ctx.fillStyle = '#b91c1c';
        fillRoundedRect(ctx, 3.2, -12.5, 4.8, 2.3, 0.9);
      }
    } else {
      // Standard IJA khaki canvas rucksack & rolled blanket behind infantry/bayonet
      ctx.fillStyle = flashing ? '#ffffff' : '#736038';
      fillRoundedRect(ctx, -11.5, -6.5, 5.2, 13.0, 2.2);
      if (!flashing) {
        ctx.strokeStyle = '#241d11';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, -11.5, -6.5, 5.2, 13.0, 2.2);
        ctx.fillStyle = '#998250';
        ctx.fillRect(-10.4, -5.0, 2.2, 10.0);
      }
    }

    // Layered 2.5D rounded shoulders & torso (IJA earthy khaki-ochre / olive-tan / deep brown)
    const tx = isGunner ? -8.8 : -7.2;
    const ty = isGunner ? -13.0 : -10.2;
    const tw = isGunner ? 16.4 : 13.4;
    const th = isGunner ? 26.0 : 20.4;
    const tr = isGunner ? 6.5 : 5.4;

    const baseFill = flashing
      ? '#ffffff'
      : isGunner
        ? '#b87624' // Heavy khaki-bronze armored tunic
        : isOfficer
          ? '#8c7238' // Tailored IJA officer olive-brown coat
          : isBayonet
            ? '#b33828' // Assault crimson-accented khaki coat
            : isSapper
              ? '#b86222' // Demolition ochre-brown coat
              : isGrenadier
                ? '#4f6b30' // Tactical olive-green coat
                : '#b5993b'; // Classic IJA khaki-ochre infantry tunic

    ctx.fillStyle = baseFill;
    fillRoundedRect(ctx, tx, ty, tw, th, tr);

    if (!flashing) {
      // Top-left moonlit shoulder lit face
      const litColor = isGunner
        ? '#e3a64c'
        : isOfficer
          ? '#ba9e5b'
          : isBayonet
            ? '#e0634f'
            : isSapper
              ? '#e39049'
              : isGrenadier
                ? '#7ea14c'
                : '#dfd078';
      ctx.fillStyle = litColor;
      ctx.beginPath();
      ctx.ellipse(-1.4, ty + th * 0.27, tw * 0.34, th * 0.24, -0.15, 0, Math.PI * 2);
      ctx.fill();

      // Bottom-right shaded side
      const shadeColor = isGunner
        ? '#734510'
        : isOfficer
          ? '#52411c'
          : isBayonet
            ? '#701a14'
            : isSapper
              ? '#70380e'
              : isGrenadier
                ? '#2f4219'
                : '#6e5a1d';
      ctx.fillStyle = shadeColor;
      fillRoundedRect(ctx, tx + 0.8, ty + th * 0.62, tw - 1.6, th * 0.36, 3.2);

      // Crisp dark military contour
      ctx.strokeStyle = '#141923';
      ctx.lineWidth = 1.2;
      strokeRoundedRect(ctx, tx, ty, tw, th, tr);

      // Class-specific webbing, cross-straps, collar tabs & sashes
      if (isGunner) {
        // Armored shoulder plates + diagonal brass ammo bandolier
        ctx.strokeStyle = '#452811';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-5, -10);
        ctx.lineTo(4, 10);
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        for (let i = -2; i <= 2; i++) {
          ctx.fillRect(-1.5 + i * 1.9, i * 4.0 - 1, 2.2, 1.8);
        }
      } else if (isOfficer) {
        // Sam Browne leather cross-belt + unmistakable RED COLLAR TABS (红领章) with gold pip
        ctx.strokeStyle = '#4a2b13';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-4.5, -8.5);
        ctx.lineTo(3.5, 8.5);
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        fillRoundedRect(ctx, 0.8, -8.0, 4.8, 3.6, 1);
        fillRoundedRect(ctx, 0.8, 4.4, 4.8, 3.6, 1);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(2.6, -6.8, 1.6, 1.3);
        ctx.fillRect(2.6, 5.5, 1.6, 1.3);
      } else if (isBayonet) {
        // Bold white assault cross-sash & ochre shoulder trim
        ctx.strokeStyle = '#fef2f2';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(-4.5, -8.5);
        ctx.lineTo(4.0, 8.5);
        ctx.stroke();
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-5.8, -8.2);
        ctx.lineTo(-5.8, 8.2);
        ctx.stroke();
      } else if (isSapper) {
        // High-visibility demolition webbing harness
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-4.5, -8);
        ctx.lineTo(3.2, 8);
        ctx.moveTo(-4.5, 8);
        ctx.lineTo(3.2, -8);
        ctx.stroke();
      } else if (isGrenadier) {
        // Leather shoulder harness & olive-lime ammo pouches
        ctx.fillStyle = '#6b421c';
        fillRoundedRect(ctx, -4.6, -9.2, 8.2, 3.4, 1.2);
        fillRoundedRect(ctx, -4.6, 5.8, 8.2, 3.4, 1.2);
        ctx.fillStyle = '#84cc16';
        fillRoundedRect(ctx, -3.5, -3.5, 5.5, 7.0, 1.8);
      } else {
        // Infantry leather Y-straps & brass belt buckle
        ctx.strokeStyle = '#5c411d';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-4.5, -8.2);
        ctx.lineTo(3.2, 8.2);
        ctx.moveTo(-4.5, 8.2);
        ctx.lineTo(3.2, -8.2);
        ctx.stroke();
      }
    }

    // Dynamic left & right arms + class weapons (with firing recoil kickback!)
    const sleeveFill = flashing ? '#ffffff' : baseFill;
    if (isGunner) {
      // Thick sleeves gripping heavy machine gun with circular ammo drum
      ctx.fillStyle = sleeveFill;
      fillRoundedRect(ctx, 1.5 - recoil * 0.5, -11.5, 9.5, 4.6, 2.2);
      fillRoundedRect(ctx, 1.0 - recoil * 0.5, 6.2, 10.5, 4.8, 2.2);
      if (!flashing) {
        ctx.strokeStyle = '#141923';
        ctx.lineWidth = 1;
        strokeRoundedRect(ctx, 1.5 - recoil * 0.5, -11.5, 9.5, 4.6, 2.2);
        strokeRoundedRect(ctx, 1.0 - recoil * 0.5, 6.2, 10.5, 4.8, 2.2);
        ctx.fillStyle = '#ddb493';
        ctx.beginPath();
        ctx.arc(10.8 - recoil * 0.5, -8.6, 2.1, 0, Math.PI * 2);
        ctx.arc(11.4 - recoil * 0.5, 8.2, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Heavy MG receiver, cooling barrel, bipod & prominent circular ammo drum
      ctx.fillStyle = flashing ? '#ffffff' : '#1e293b';
      fillRoundedRect(ctx, 3.0 - recoil, 0.2, 22.5, 5.2, 1.6);
      if (!flashing) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(6.5 - recoil, 1.0, 13.5, 1.8);
        // Circular pan ammo drum on top-left of receiver
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(12.2 - recoil, -2.0, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(11.4 - recoil, -2.7, 1.6, 0, Math.PI * 2);
        ctx.fill();
        // Muzzle shroud / bipod arms
        ctx.fillStyle = '#64748b';
        ctx.fillRect(20.0 - recoil, -2.2, 2.6, 10.0);
      }
    } else if (isOfficer) {
      // Left arm braced near katana hilt, right arm extended firing Nambu pistol
      ctx.fillStyle = sleeveFill;
      fillRoundedRect(ctx, -0.5, -10.4, 7.2, 3.8, 1.8);
      fillRoundedRect(ctx, 1.8 - recoil * 0.5, 5.6, 9.6, 4.0, 1.9);
      if (!flashing) {
        ctx.strokeStyle = '#141923';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, -0.5, -10.4, 7.2, 3.8, 1.8);
        strokeRoundedRect(ctx, 1.8 - recoil * 0.5, 5.6, 9.6, 4.0, 1.9);
        ctx.fillStyle = '#e0b795';
        ctx.beginPath();
        ctx.arc(6.6, -8.5, 1.9, 0, Math.PI * 2);
        ctx.arc(11.2 - recoil * 0.5, 7.4, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Nambu pistol
      ctx.fillStyle = flashing ? '#ffffff' : '#1e293b';
      fillRoundedRect(ctx, 8.8 - recoil, 5.2, 9.6, 2.8, 1);
      if (!flashing) {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(12.2 - recoil, 5.6, 4.8, 1.1);
      }
    } else if (isBayonet) {
      // Forward-lunging arms thrusting rifle + gleaming silver fixed bayonet
      const thrust = e.reloadRushTimer > 0 ? Math.sin(time * 20) * 1.8 + 1.5 : 0;
      ctx.fillStyle = sleeveFill;
      fillRoundedRect(ctx, 1.2 + thrust * 0.5, -9.8, 9.2, 3.8, 1.8);
      fillRoundedRect(ctx, 0.6 + thrust * 0.5, 5.2, 8.8, 3.9, 1.8);
      if (!flashing) {
        ctx.strokeStyle = '#141923';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, 1.2 + thrust * 0.5, -9.8, 9.2, 3.8, 1.8);
        strokeRoundedRect(ctx, 0.6 + thrust * 0.5, 5.2, 8.8, 3.9, 1.8);
        ctx.fillStyle = '#e0b795';
        ctx.beginPath();
        ctx.arc(10.2 + thrust * 0.5, -6.8, 1.9, 0, Math.PI * 2);
        ctx.arc(9.2 + thrust * 0.5, 6.8, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
      // Wooden stock + steel rifle barrel
      ctx.fillStyle = flashing ? '#ffffff' : '#6b3e19';
      fillRoundedRect(ctx, -0.5 + thrust, 2.2, 9.5, 3.2, 1.2);
      ctx.fillStyle = flashing ? '#ffffff' : '#1e293b';
      fillRoundedRect(ctx, 7.5 + thrust, 2.4, 12.2, 2.7, 1);
      // Long gleaming silver bayonet blade with bright top highlight
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(19.2 + thrust, 2.2);
      ctx.lineTo(31.8 + thrust, 3.4);
      ctx.lineTo(19.2 + thrust, 4.9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(19.8 + thrust, 2.5, 9.2, 0.9);
    } else if (isSapper) {
      // Both arms cradling red-orange demolition bundle charge
      ctx.fillStyle = sleeveFill;
      fillRoundedRect(ctx, 1.0, -9.6, 8.2, 3.9, 1.8);
      fillRoundedRect(ctx, 1.0, 5.7, 8.2, 3.9, 1.8);
      if (!flashing) {
        ctx.strokeStyle = '#141923';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, 1.0, -9.6, 8.2, 3.9, 1.8);
        strokeRoundedRect(ctx, 1.0, 5.7, 8.2, 3.9, 1.8);
        ctx.fillStyle = '#e0b795';
        ctx.beginPath();
        ctx.arc(9.0, -6.5, 1.9, 0, Math.PI * 2);
        ctx.arc(9.0, 6.5, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = flashing ? '#ffffff' : '#dc2626';
      fillRoundedRect(ctx, 5.2, -4.2, 9.2, 8.4, 2);
      if (!flashing) {
        ctx.strokeStyle = '#290d07';
        ctx.lineWidth = 1;
        strokeRoundedRect(ctx, 5.2, -4.2, 9.2, 8.4, 2);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(7.6, -2.0, 4.4, 4.0);
      }
    } else if (isGrenadier) {
      // Left hand primed with live green grenade, right arm holding carbine
      ctx.fillStyle = sleeveFill;
      fillRoundedRect(ctx, 0.8, -10.2, 7.6, 3.8, 1.8);
      fillRoundedRect(ctx, 1.0 - recoil * 0.5, 5.4, 8.6, 3.8, 1.8);
      if (!flashing) {
        ctx.strokeStyle = '#141923';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, 0.8, -10.2, 7.6, 3.8, 1.8);
        strokeRoundedRect(ctx, 1.0 - recoil * 0.5, 5.4, 8.6, 3.8, 1.8);
        ctx.fillStyle = '#e0b795';
        ctx.beginPath();
        ctx.arc(8.4, -7.8, 1.9, 0, Math.PI * 2);
        ctx.arc(9.4 - recoil * 0.5, 7.0, 1.9, 0, Math.PI * 2);
        ctx.fill();
        // Live grenade in left hand
        ctx.fillStyle = '#65a30d';
        ctx.beginPath();
        ctx.ellipse(9.5, -8.2, 2.5, 3.1, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(11.4, -8.5, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = flashing ? '#ffffff' : '#6b3e19';
      fillRoundedRect(ctx, 0.5 - recoil, 3.2, 7.5, 3.0, 1.1);
      ctx.fillStyle = flashing ? '#ffffff' : '#1e293b';
      fillRoundedRect(ctx, 6.2 - recoil, 3.4, 11.4, 2.5, 1);
    } else {
      // Standard infantry: both arms gripping Arisaka bolt-action rifle
      ctx.fillStyle = sleeveFill;
      fillRoundedRect(ctx, 1.4 - recoil * 0.5, -9.8, 8.8, 3.8, 1.8);
      fillRoundedRect(ctx, 0.8 - recoil * 0.5, 5.2, 8.6, 3.8, 1.8);
      if (!flashing) {
        ctx.strokeStyle = '#141923';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, 1.4 - recoil * 0.5, -9.8, 8.8, 3.8, 1.8);
        strokeRoundedRect(ctx, 0.8 - recoil * 0.5, 5.2, 8.6, 3.8, 1.8);
        ctx.fillStyle = '#e0b795';
        ctx.beginPath();
        ctx.arc(10.0 - recoil * 0.5, -6.5, 1.9, 0, Math.PI * 2);
        ctx.arc(9.2 - recoil * 0.5, 6.6, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
      // Wooden rifle stock + metallic receiver & long barrel
      ctx.fillStyle = flashing ? '#ffffff' : '#71421b';
      fillRoundedRect(ctx, -0.5 - recoil, 2.1, 10.2, 3.2, 1.1);
      ctx.fillStyle = flashing ? '#ffffff' : '#1e293b';
      fillRoundedRect(ctx, 7.8 - recoil, 2.4, 14.5, 2.5, 1);
      if (!flashing) {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(9.2 - recoil, 2.7, 5.0, 1.0);
      }
    }

    // Crisp multi-layered muzzle flash
    if (e.muzzleFlash > 0) {
      const muzzleX = isGunner ? 26 - recoil : isOfficer ? 19 - recoil : 22.5 - recoil;
      const muzzleY = isOfficer ? 6.4 : 3.6;
      ctx.fillStyle = 'rgba(251, 146, 60, 0.85)';
      ctx.beginPath();
      ctx.ellipse(muzzleX + 3, muzzleY, 6.5, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.ellipse(muzzleX + 1.2, muzzleY, 4.0, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Forward-offset rounded head + class-specific IJA helmet / Officer peaked cap (大檐帽)
    const headX = 1.4;
    if (isOfficer) {
      // Officer Peaked Cap (大檐帽): glossy dark visor + wide round crown + gold band + red star
      if (!flashing) {
        ctx.fillStyle = '#0b111c';
        ctx.beginPath();
        ctx.ellipse(headX + 5.6, 0, 3.2, 5.2, 0, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.fill();
        ctx.fillStyle = 'rgba(226, 232, 240, 0.32)';
        ctx.beginPath();
        ctx.ellipse(headX + 6.4, -1.6, 1.2, 2.0, -0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = flashing ? '#ffffff' : '#785f2c';
      ctx.beginPath();
      ctx.arc(headX, 0, 6.8, 0, Math.PI * 2);
      ctx.fill();
      if (!flashing) {
        ctx.fillStyle = '#b59753';
        ctx.beginPath();
        ctx.arc(headX - 1.5, -1.8, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#141923';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(headX, 0, 6.8, 0, Math.PI * 2);
        ctx.stroke();
        // Gold cap band & red star emblem
        ctx.fillStyle = '#facc15';
        ctx.fillRect(headX + 2.4, -4.8, 2.0, 9.6);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(headX + 4.4, 0, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Wide-brimmed IJA Type-90 steel helmet with top-left moonlight specular crescent
      const helmR = isGunner ? 7.8 : 6.7;
      const helmBase = flashing
        ? '#ffffff'
        : isGunner
          ? '#6e5c31'
          : isBayonet
            ? '#7d3024'
            : isSapper
              ? '#8c4b1e'
              : isGrenadier
                ? '#3d5422'
                : '#7c7036';
      const helmHighlight = isGunner
        ? '#b59a57'
        : isBayonet
          ? '#b85c4c'
          : isSapper
            ? '#cc7b3b'
            : isGrenadier
              ? '#6a8a3d'
              : '#bfb05c';

      // Dark outer steel brim
      ctx.fillStyle = flashing ? '#ffffff' : '#26231a';
      ctx.beginPath();
      ctx.ellipse(headX + 0.3, 0, helmR + 0.9, helmR + 0.7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Main rounded helmet dome
      ctx.fillStyle = helmBase;
      ctx.beginPath();
      ctx.arc(headX, 0, helmR, 0, Math.PI * 2);
      ctx.fill();

      if (!flashing) {
        // Curved top-left cold-moonlight highlight dome
        ctx.fillStyle = helmHighlight;
        ctx.beginPath();
        ctx.ellipse(headX - 1.6, -2.0, helmR * 0.54, helmR * 0.38, -0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(241, 245, 249, 0.38)';
        ctx.beginPath();
        ctx.ellipse(headX - 2.3, -2.6, helmR * 0.28, helmR * 0.16, -0.5, 0, Math.PI * 2);
        ctx.fill();

        if (isBayonet) {
          // White assault headband + red sun dot
          ctx.fillStyle = '#f8fafc';
          fillRoundedRect(ctx, headX + 1.4, -5.4, 2.8, 10.8, 1.2);
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(headX + 3.0, 0, 1.4, 0, Math.PI * 2);
          ctx.fill();
        } else if (isSapper) {
          // Yellow demolition hazard band
          ctx.fillStyle = '#facc15';
          fillRoundedRect(ctx, headX + 1.2, -4.8, 3.0, 9.6, 1.2);
        } else if (isGrenadier) {
          // Camouflage helmet netting lines
          ctx.strokeStyle = 'rgba(30, 41, 18, 0.7)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(headX - 4, -4);
          ctx.lineTo(headX + 4, 4);
          ctx.moveTo(headX - 4, 4);
          ctx.lineTo(headX + 4, -4);
          ctx.stroke();
        } else {
          // Subtle front IJA brass star emblem on steel helmet
          ctx.fillStyle = '#eab308';
          ctx.beginPath();
          ctx.arc(headX + helmR - 2.2, 0, 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();

    const showSuspicion = e.state === 'patrol' && e.suspicion > 0.02;

    // Crater slow dust ring beneath enemy feet when slowed by destroyed wooden roadblock bridge!
    if (e.slowTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.ellipse(x, y + 6, e.radius + 4, e.radius * 0.65, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Priority class badges: Courier / Sapper / Bayonet Rush / Officer chevron
    if (e.isCourier) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 7);
      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, e.radius + 6 + pulse * 2, 0, Math.PI * 2);
      ctx.stroke();
      const gy = y - e.radius - (e.hp < e.maxHp ? 22 : 16);
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(x - 30, gy - 11, 60, 14);
      ctx.fillStyle = '#fde047';
      ctx.fillText('★ 传令军官', x, gy);
      ctx.restore();
    } else if (isSapper) {
      const gy = y - e.radius - (e.hp < e.maxHp ? 22 : 16);
      ctx.save();
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(67, 20, 7, 0.9)';
      ctx.fillRect(x - 24, gy - 11, 48, 14);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 23.5, gy - 10.5, 47, 13);
      ctx.fillStyle = '#fed7aa';
      ctx.fillText('💣 工兵', x, gy);
      ctx.restore();
    } else if (e.overheatTimer > 0) {
      // Heavy machine gunner overheat / reload pause — clear counter-attack window
      const gy = y - e.radius - (e.hp < e.maxHp ? 24 : 18);
      const ratio = Math.min(1, Math.max(0, e.overheatTimer / 2.2));
      ctx.save();
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(12, 42, 68, 0.92)';
      ctx.fillRect(x - 27, gy - 12, 54, 17);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 26.5, gy - 11.5, 53, 16);
      ctx.fillStyle = '#bae6fd';
      ctx.fillText('散热换弹', x, gy - 2);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x - 22, gy + 1, 44, 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x - 22, gy + 1, Math.round(44 * ratio), 3);
      ctx.restore();
    } else if (e.panicDodgeTimer > 0) {
      const gy = y - e.radius - (e.hp < e.maxHp ? 22 : 16);
      ctx.save();
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
      ctx.fillRect(x - 22, gy - 11, 44, 14);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 21.5, gy - 10.5, 43, 13);
      ctx.fillStyle = '#fef08a';
      ctx.fillText('! 散开', x, gy);
      ctx.restore();
    } else if (e.reloadRushTimer > 0) {
      const gy = y - e.radius - (e.hp < e.maxHp ? 22 : 16);
      ctx.save();
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
      ctx.fillRect(x - 26, gy - 11, 52, 14);
      ctx.fillStyle = '#fecaca';
      ctx.fillText('突刺猛扑!', x, gy);
      ctx.restore();
    } else if (e.suppressTimer > 0) {
      const gy = y - e.radius - (e.hp < e.maxHp ? 22 : 16);
      ctx.save();
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(124, 45, 18, 0.9)';
      ctx.fillRect(x - 26, gy - 11, 52, 14);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 25.5, gy - 10.5, 51, 13);
      ctx.fillStyle = '#fed7aa';
      ctx.fillText('火力压制', x, gy);
      ctx.restore();
    } else if (e.coverHoldTimer > 0) {
      const gy = y - e.radius - (e.hp < e.maxHp ? 22 : 16);
      ctx.save();
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(x - 22, gy - 11, 44, 14);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('掩体躲避', x, gy);
      ctx.restore();
    } else if (isOfficer && e.alertPopTimer <= 0 && !showSuspicion) {
      // Subtle priority chevron above Officers so players spot whistle-callers instantly
      ctx.save();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x - 3, y - e.radius - 8, 6, 2);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x - 1, y - e.radius - 10, 2, 2);
      ctx.restore();
    }

    // Health bar above damaged enemy (especially gunners & officers)
    if (e.hp < e.maxHp) {
      const bw = 24;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(x - bw / 2 - 1, y - e.radius - 14, bw + 2, 5);
      ctx.fillStyle = e.isCourier ? '#facc15' : '#ef4444';
      ctx.fillRect(x - bw / 2, y - e.radius - 13, Math.round((bw * e.hp) / e.maxHp), 3);
    }

    // Overhead Stealth Suspicion Gauge ("?" filling up -> red "!")
    if (showSuspicion) {
      const ratio = Math.min(1, Math.max(0, e.suspicion));
      const gw = 22;
      const gy = y - e.radius - (e.hp < e.maxHp ? 21 : 15);
      const fillColor = ratio > 0.72 ? '#fb923c' : '#facc15';

      ctx.save();
      // Compact horizontal fill bar
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(x - gw / 2 - 1, gy, gw + 2, 5);
      ctx.fillStyle = fillColor;
      ctx.fillRect(x - gw / 2, gy + 1, Math.max(2, Math.round(gw * ratio)), 3);

      // Bold "?" symbol rising slightly as suspicion climbs
      const popLift = Math.round(ratio * 3);
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090d14';
      ctx.fillText('?', x + 1, gy - 3 - popLift + 1);
      ctx.fillStyle = ratio > 0.78 ? '#fdba74' : '#fde047';
      ctx.fillText('?', x, gy - 3 - popLift);
      ctx.restore();
    } else if (e.alertPopTimer > 0) {
      // Full alert red "!" popup
      ctx.save();
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090d14';
      ctx.fillText('!', x + 1, y - e.radius - 15);
      ctx.fillStyle = '#ef4444';
      ctx.fillText('!', x, y - e.radius - 16);
      ctx.restore();
    } else if (e.state === 'alert' && e.chaseTimer > 0) {
      // Local chase de-escalation indicator (Level 1 / Level 2 search countdown)
      ctx.save();
      const gy = y - e.radius - (e.hp < e.maxHp ? 21 : 16);
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(x - 24, gy - 10, 48, 13);
      ctx.fillStyle = '#fca5a5';
      ctx.fillText(`追击 ${e.chaseTimer.toFixed(1)}s`, x, gy);
      ctx.restore();
    } else if (
      e.state === 'patrol' &&
      (e.lookAtTimer > 0 || e.investigateScanTimer > 0 || e.investigatePos !== null)
    ) {
      // Sentry investigating gunshot/footstep/explosion or scanning around last sound
      ctx.save();
      const gy = y - e.radius - (e.hp < e.maxHp ? 21 : 16);
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(x - 20, gy - 10, 40, 13);
      ctx.fillStyle = '#fde047';
      ctx.fillText(
        e.investigateScanTimer > 0 || e.lookAtTimer > 0 ? '? 张望' : '? 搜查',
        x,
        gy
      );
      ctx.restore();
    }
  }

  private drawEnemyTelegraphs(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    visionBlockers: Rect[]
  ): void {
    ctx.save();

    for (const e of engine.enemies) {
      if (!e.alive) continue;

      // 1. Infantry 0.4s red aiming line telegraph before bolt-action shot
      if (e.kind === 'infantry' && e.aimTimer > 0) {
        const progress = 1 - Math.max(0, e.aimTimer / INFANTRY_AIM_DURATION);
        const startX = e.x + Math.cos(e.angle) * (e.radius + 8);
        const startY = e.y + Math.sin(e.angle) * (e.radius + 8);
        const rawEndX = startX + Math.cos(e.angle) * 420;
        const rawEndY = startY + Math.sin(e.angle) * 420;
        let bestT = 1;
        for (const r of visionBlockers) {
          const hitT = rayRectIntersectT(startX, startY, rawEndX, rawEndY, r);
          if (hitT !== null && hitT < bestT) {
            bestT = hitT;
          }
        }
        const endX = startX + (rawEndX - startX) * bestT;
        const endY = startY + (rawEndY - startY) * bestT;

        // Outer soft red glow line
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.22 + progress * 0.45})`;
        ctx.lineWidth = 4 - progress * 1.5;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        // Crisp core aiming laser (turns bright crimson-white right before firing)
        ctx.strokeStyle =
          progress > 0.78
            ? 'rgba(254, 226, 226, 0.95)'
            : `rgba(248, 113, 113, ${0.55 + progress * 0.4})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash(progress > 0.6 ? [] : [6, 4]);
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Muzzle glint dot
        ctx.fillStyle = progress > 0.72 ? '#ffffff' : '#f87171';
        ctx.fillRect(Math.round(startX) - 2, Math.round(startY) - 2, 4, 4);
      }

      // 2. Officer / alerting sentry whistle expanding golden-red acoustic rings
      if (e.whistleRingTimer > 0) {
        const p = 1 - e.whistleRingTimer / 0.75;
        for (let i = 0; i < 2; i++) {
          const phase = Math.min(1, p * 1.15 - i * 0.25);
          if (phase <= 0) continue;
          const r = 12 + phase * 62;
          ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - phase) * 0.85})`;
          ctx.lineWidth = 2.5 * (1 - phase) + 0.8;
          ctx.beginPath();
          ctx.arc(Math.round(e.x), Math.round(e.y), r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  private drawGrenades(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (engine.grenades.length === 0) return;
    ctx.save();

    for (const g of engine.grenades) {
      const ratio = Math.max(0, Math.min(1, g.fuseTimer / g.maxFuse));
      const urgency = 1 - ratio;
      const blink = Math.floor(engine.time * (10 + urgency * 18)) % 2 === 0;
      const tx = Math.round(g.targetX);
      const ty = Math.round(g.targetY);
      const isPlayer = Boolean(g.fromPlayer);

      // 1. Ground blast zone fill (golden-amber for friendly player grenades, red for enemy grenades)
      ctx.fillStyle = isPlayer
        ? `rgba(250, 204, 21, ${0.12 + urgency * 0.16})`
        : `rgba(220, 38, 38, ${0.1 + urgency * 0.2})`;
      ctx.beginPath();
      ctx.arc(tx, ty, g.blastRadius, 0, Math.PI * 2);
      ctx.fill();

      // 2. Fixed outer dashed blast boundary
      ctx.strokeStyle = isPlayer
        ? `rgba(253, 224, 71, ${0.62 + urgency * 0.32})`
        : `rgba(248, 113, 113, ${0.58 + urgency * 0.35})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(tx, ty, g.blastRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 3. Continuously shrinking countdown circle
      const innerR = Math.max(4, g.blastRadius * ratio);
      ctx.strokeStyle = isPlayer
        ? blink
          ? '#ffffff'
          : '#facc15'
        : blink
          ? '#fef08a'
          : '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(tx, ty, innerR, 0, Math.PI * 2);
      ctx.stroke();

      // Center impact crosshair
      ctx.fillStyle = isPlayer ? '#fef08a' : '#fca5a5';
      ctx.fillRect(tx - 3, ty - 1, 6, 2);
      ctx.fillRect(tx - 1, ty - 3, 2, 6);

      // 4. Parabolic airborne pixel hand grenade + shadow
      const gx = Math.round(g.x);
      const gy = Math.round(g.y);
      ctx.fillStyle = 'rgba(4, 7, 13, 0.55)';
      ctx.beginPath();
      ctx.ellipse(gx, gy + 2, 5, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      const drawY = Math.round(gy - g.height);
      ctx.save();
      ctx.translate(gx, drawY);
      ctx.rotate(engine.time * 9 + g.id);
      if (isPlayer) {
        // Eighth Route Army wooden-handle stick grenade (木柄手榴弹)
        ctx.fillStyle = '#92400e';
        ctx.fillRect(-2, 1, 4, 8);
        ctx.fillStyle = '#475569';
        ctx.fillRect(-4, -6, 8, 7);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-3, -5, 3, 5);
        ctx.fillStyle = blink ? '#ffffff' : '#fde047';
        ctx.fillRect(-2, 8, 4, 3);
      } else {
        // Enemy olive steel canister + top fuse cap
        ctx.fillStyle = '#3f6212';
        ctx.fillRect(-4, -5, 8, 10);
        ctx.fillStyle = '#65a30d';
        ctx.fillRect(-3, -3, 3, 6);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-2, -7, 4, 2);
        // Sparkling red/yellow fuse tip
        ctx.fillStyle = blink ? '#fef08a' : '#ef4444';
        ctx.fillRect(-2, -9, 4, 3);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private drawReinforcementWarning(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const pending = engine.pendingReinforcement;
    if (!pending || engine.phase !== 'PLAYING') return;

    const gate = pending.gate;
    const blink = Math.floor(engine.time * 10) % 2 === 0;
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 16);

    // Position the flashing warning box cleanly inside the map/viewport border near the spawn gate
    let wx = gate.x;
    let wy = gate.y;
    if (gate.edge === 'east') {
      wx = Math.min(engine.worldWidth - 46, Math.round(engine.cameraX + engine.viewWidth - 46));
      wy = Math.max(
        engine.cameraY + 46,
        Math.min(engine.cameraY + engine.viewHeight - 46, wy)
      );
    } else if (gate.edge === 'west') {
      wx = Math.max(46, Math.round(engine.cameraX + 46));
      wy = Math.max(
        engine.cameraY + 46,
        Math.min(engine.cameraY + engine.viewHeight - 46, wy)
      );
    } else if (gate.edge === 'north') {
      wy = Math.max(42, Math.round(engine.cameraY + 42));
      wx = Math.max(
        engine.cameraX + 46,
        Math.min(engine.cameraX + engine.viewWidth - 46, wx)
      );
    } else {
      wy = Math.min(engine.worldHeight - 44, Math.round(engine.cameraY + engine.viewHeight - 44));
      wx = Math.max(
        engine.cameraX + 46,
        Math.min(engine.cameraX + engine.viewWidth - 46, wx)
      );
    }

    ctx.save();

    // Pulsing crimson halo at the perimeter entry
    const halo = ctx.createRadialGradient(gate.x, gate.y, 4, gate.x, gate.y, 68);
    halo.addColorStop(0, `rgba(239, 68, 68, ${0.42 + pulse * 0.3})`);
    halo.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(gate.x, gate.y, 68, 0, Math.PI * 2);
    ctx.fill();

    // Expanding red alert ring
    const ringR = 16 + ((engine.time * 42) % 34);
    ctx.strokeStyle = `rgba(248, 113, 113, ${Math.max(0, 1 - (ringR - 16) / 34) * 0.9})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wx, wy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Pixel red warning badge with bold "!"
    ctx.fillStyle = 'rgba(15, 10, 14, 0.92)';
    ctx.fillRect(wx - 15, wy - 15, 30, 30);
    ctx.strokeStyle = blink ? '#fca5a5' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(wx - 14, wy - 14, 28, 28);

    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = blink ? '#ffffff' : '#ef4444';
    ctx.fillText('!', wx, wy + 7);

    // Gate name + countdown below/above the icon
    const labelY = gate.edge === 'south' ? wy - 22 : wy + 30;
    ctx.font = 'bold 11px "Noto Sans SC", monospace';
    ctx.fillStyle = '#090d14';
    ctx.fillText(
      `${gate.label} ${Math.max(0, pending.countdown).toFixed(1)}s`,
      wx + 1,
      labelY + 1
    );
    ctx.fillStyle = '#fca5a5';
    ctx.fillText(`${gate.label} ${Math.max(0, pending.countdown).toFixed(1)}s`, wx, labelY);

    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const p = engine.player;

    // Rounded 2.5D roll afterimages
    for (const img of p.afterimages) {
      ctx.save();
      ctx.globalAlpha = img.alpha * 0.52;
      ctx.translate(Math.round(img.x), Math.round(img.y));
      ctx.rotate(img.angle);
      ctx.fillStyle = '#7dd3fc';
      fillRoundedRect(ctx, -8, -9.5, 16, 19, 6);
      ctx.restore();
    }

    // Subtle golden rim aura when Ammo Box rapid-fire boost is active
    if (p.rapidFireTimer > 0 && engine.phase === 'PLAYING') {
      const pulse = 0.5 + 0.5 * Math.sin(engine.time * 10);
      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.42 + pulse * 0.35})`;
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.arc(Math.round(p.x), Math.round(p.y), 15 + pulse * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Sorghum Field Stealth Concealment Ring (ultra-thin dark-green ring beneath feet)
    if (p.inSorghum) {
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      ctx.save();
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Shallow river wading ring around player feet when crossing Hutuo River
    if (p.inWater) {
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      const ripple = 0.5 + 0.5 * Math.sin(engine.time * 6.5);
      ctx.save();
      ctx.fillStyle = 'rgba(186, 230, 253, 0.16)';
      ctx.beginPath();
      ctx.ellipse(px, py + 2, 14 + ripple * 2, 10 + ripple * 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(224, 242, 254, ${0.42 + ripple * 0.25})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(px, py + 2, 14 + ripple * 2.5, 10 + ripple * 1.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Blink softly during post-hit invulnerability, and render at 0.6 opacity when hidden in sorghum/reeds
    const baseAlpha = p.inSorghum ? 0.6 : 1.0;
    const invulnBlink = p.invulnTimer > 0 && !p.rolling && Math.floor(engine.time * 22) % 2 === 0;
    const finalAlpha = invulnBlink ? baseAlpha * 0.55 : baseAlpha;
    const combatMode =
      engine.currentLevel.combatMode ??
      (engine.currentLevel.allowShooting === false ? 'recon_only' : 'firearm');

    if (finalAlpha < 0.99) {
      ctx.save();
      ctx.globalAlpha = finalAlpha;
      this.drawPlayerSprite(ctx, p, combatMode, engine.time);
      ctx.restore();
    } else {
      this.drawPlayerSprite(ctx, p, combatMode, engine.time);
    }

    // Melee silent takedown / blade defense slash arc with crisp afterimage trail
    if (p.meleeFlash > 0) {
      const alpha = Math.max(0, Math.min(1, p.meleeFlash / Math.max(0.01, p.meleeDuration)));
      const dir = p.meleeSwingDir >= 0 ? 1 : -1;
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y));
      ctx.rotate(p.meleeAngle);
      ctx.scale(1, dir);

      if (p.meleeIsAssassination) {
        // Assassination finisher: crisp dark-crimson + razor-white curved crescent afterimage
        ctx.lineCap = 'round';
        // Dark crimson outer afterimage sweep
        ctx.strokeStyle = `rgba(127, 29, 29, ${(alpha * 0.82).toFixed(2)})`;
        ctx.lineWidth = 8.5;
        ctx.beginPath();
        ctx.arc(10, 0, 24, -1.28, 1.24);
        ctx.stroke();

        // Vivid crimson mid-trail
        ctx.strokeStyle = `rgba(220, 38, 38, ${(alpha * 0.72).toFixed(2)})`;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(11, 0, 22, -1.16, 1.18);
        ctx.stroke();

        // Pure white razor blade flash core
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(10, 0, 20, -1.02, 1.08);
        ctx.stroke();
      } else {
        // Standard melee counterattack: curved white blade trail
        ctx.lineCap = 'round';
        ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.48).toFixed(2)})`;
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.arc(10, 0, 21, -1.15, 1.15);
        ctx.stroke();

        ctx.strokeStyle = `rgba(224, 242, 254, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(8, 0, 18, -0.95, 0.95);
        ctx.stroke();
      }

      ctx.restore();
    }

    // Tactical Roll / Stamina curved arc gauge beneath player's feet
    if (engine.phase === 'PLAYING') {
      const ratio =
        p.rollCooldown <= 0 ? 1 : Math.max(0, 1 - p.rollCooldown / ROLL_COOLDOWN);
      const startA = Math.PI * 0.22;
      const endA = Math.PI * 0.78;
      const span = endA - startA;
      const r = 19;
      const px = Math.round(p.x);
      const py = Math.round(p.y);

      ctx.save();
      ctx.lineCap = 'butt';
      // Background arc track
      ctx.strokeStyle = ratio < 1 ? 'rgba(15, 23, 42, 0.85)' : 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(px, py, r, startA, endA);
      ctx.stroke();

      // Active stamina fill arc
      if (ratio > 0.01) {
        if (p.rollReadyFlash > 0) {
          ctx.strokeStyle = '#ffffff';
        } else if (ratio < 1) {
          ctx.strokeStyle = '#38bdf8';
        } else {
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
        }
        ctx.lineWidth = ratio < 1 || p.rollReadyFlash > 0 ? 2.5 : 2;
        ctx.beginPath();
        ctx.arc(px, py, r, startA, startA + span * ratio);
        ctx.stroke();
      }

      // Minimalist overhead reload progress bar when player is reloading magazine
      if (p.reloadTimer > 0) {
        const prog = Math.max(0, Math.min(1, 1 - p.reloadTimer / Math.max(0.01, p.reloadDuration)));
        const barW = 34;
        const barH = 4;
        const bx = px - barW / 2;
        const by = py - 24;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(bx, by, Math.round(barW * prog), barH);

        ctx.font = 'bold 9px "Noto Sans SC", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#090d14';
        ctx.fillText('换弹', px + 1, by - 3);
        ctx.fillStyle = '#fef08a';
        ctx.fillText('换弹', px, by - 4);
      }

      ctx.restore();
    }
  }

  private drawPlayerSprite(
    ctx: CanvasRenderingContext2D,
    p: GameEngine['player'],
    combatMode: 'firearm' | 'recon_only' | 'stealth_blade' = 'firearm',
    time = 0
  ): void {
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const hit = p.hitFlash > 0;

    // Unified world-space bottom-right grounding shadow (unrotated, muted subtly in river)
    drawGroundShadowEllipse(
      ctx,
      x,
      y,
      p.rolling ? 11.5 : 11.2,
      p.rolling ? 8.5 : 8.2,
      4.2,
      5.2,
      p.inWater ? 0.17 : 0.34
    );

    ctx.save();
    ctx.translate(x, y);

    if (p.rolling) {
      // Dynamic tucked 2.5D tactical shoulder-roll silhouette with spinning motion arc
      ctx.rotate(p.angle + time * 18);
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.88)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 11.8, -0.8, 1.9);
      ctx.stroke();

      ctx.fillStyle = hit ? '#ffffff' : '#4d84c2';
      fillRoundedRect(ctx, -8.5, -8.5, 17, 17, 7);
      if (!hit) {
        ctx.fillStyle = '#93c5fd';
        ctx.beginPath();
        ctx.ellipse(-2.2, -2.5, 4.5, 3.2, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f2138';
        ctx.lineWidth = 1.2;
        strokeRoundedRect(ctx, -8.5, -8.5, 17, 17, 7);
        // Tucked octagonal cap center
        ctx.fillStyle = '#2c5d99';
        ctx.beginPath();
        ctx.arc(2.5, 0, 4.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    const stride = Math.sin(p.stepTimer) * 3.1;
    const walkSway = Math.sin(p.stepTimer) * 0.04;
    ctx.rotate(p.angle + walkSway);

    // Alternating dark military leather boots (submerged subtly in shallow river)
    if (!p.inWater) {
      ctx.fillStyle = '#141c28';
      ctx.beginPath();
      ctx.ellipse(-2.8 + stride, -7.2, 4.3, 2.3, 0, 0, Math.PI * 2);
      ctx.ellipse(-2.8 - stride, 7.2, 4.3, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.ellipse(-1.2 + stride, -7.5, 1.8, 0.9, 0, 0, Math.PI * 2);
      ctx.ellipse(-1.2 - stride, 6.9, 1.8, 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rear canvas mission backpack / ration satchel (mission-adaptive)
    if (!hit) {
      if (p.explosivesLeft > 0) {
        // Canvas demolition pack with strapped yellow explosive charge
        ctx.fillStyle = '#7c4a1d';
        fillRoundedRect(ctx, -11.6, -6.2, 5.4, 12.4, 2.2);
        ctx.strokeStyle = '#1f1308';
        ctx.lineWidth = 1;
        strokeRoundedRect(ctx, -11.6, -6.2, 5.4, 12.4, 2.2);
        ctx.fillStyle = '#fde047';
        fillRoundedRect(ctx, -10.5, -3.0, 2.8, 6.0, 1);
      } else if (combatMode === 'recon_only') {
        // Recon leather map case & canvas satchel
        ctx.fillStyle = '#78502e';
        fillRoundedRect(ctx, -11.4, -6.0, 5.2, 12.0, 2.2);
        ctx.strokeStyle = '#1f1308';
        ctx.lineWidth = 1;
        strokeRoundedRect(ctx, -11.4, -6.0, 5.2, 12.0, 2.2);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(-10.2, -3.5, 2.4, 7.0);
      } else if (combatMode === 'stealth_blade') {
        // Waterproof river-crossing pack & green signal lamp
        ctx.fillStyle = '#334155';
        fillRoundedRect(ctx, -11.4, -6.0, 5.2, 12.0, 2.2);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        strokeRoundedRect(ctx, -11.4, -6.0, 5.2, 12.0, 2.2);
        ctx.fillStyle = '#4ade80';
        fillRoundedRect(ctx, -10.2, -2.4, 2.5, 4.8, 1);
      } else {
        // Eighth Route Army cloth ration bag & canvas field pack
        ctx.fillStyle = '#6c5a3d';
        fillRoundedRect(ctx, -11.2, -6.0, 5.0, 12.0, 2.2);
        ctx.strokeStyle = '#1f1a12';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, -11.2, -6.0, 5.0, 12.0, 2.2);
      }
    }

    // Layered 2.5D rounded padded shoulders & torso (Eighth Route Army slate-blue cotton tunic)
    ctx.fillStyle = hit ? '#ffffff' : '#4e84c2';
    fillRoundedRect(ctx, -7.2, -10.4, 13.4, 20.8, 5.6);
    if (!hit) {
      // Top-left moonlit shoulder lit highlight
      ctx.fillStyle = '#93c5fd';
      ctx.beginPath();
      ctx.ellipse(-1.4, -4.8, 4.4, 4.8, -0.15, 0, Math.PI * 2);
      ctx.fill();
      // Bottom-right shaded underside
      ctx.fillStyle = '#224775';
      fillRoundedRect(ctx, -6.5, 3.0, 12.0, 7.0, 3.2);
      // Dark crisp outline
      ctx.strokeStyle = '#0e2038';
      ctx.lineWidth = 1.2;
      strokeRoundedRect(ctx, -7.2, -10.4, 13.4, 20.8, 5.6);

      // Brown leather cross-belt & brass buckle across chest
      ctx.strokeStyle = '#6b4222';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-4.5, -8.5);
      ctx.lineTo(3.4, 8.5);
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-1.2, -0.8, 2.2, 2.2);
    }

    // Dynamic left & right arms + weapon with recoil kickback & tucked reload animation
    const sleeveColor = hit ? '#ffffff' : '#588ec9';
    if (combatMode === 'recon_only') {
      // Both arms raised holding twin field binoculars with blue lens glint
      ctx.fillStyle = sleeveColor;
      fillRoundedRect(ctx, 1.0, -9.8, 7.4, 3.8, 1.8);
      fillRoundedRect(ctx, 1.0, 6.0, 7.4, 3.8, 1.8);
      if (!hit) {
        ctx.strokeStyle = '#0e2038';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, 1.0, -9.8, 7.4, 3.8, 1.8);
        strokeRoundedRect(ctx, 1.0, 6.0, 7.4, 3.8, 1.8);
        ctx.fillStyle = '#e8be9e';
        ctx.beginPath();
        ctx.arc(8.2, -6.2, 1.9, 0, Math.PI * 2);
        ctx.arc(8.2, 6.2, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1e293b';
      fillRoundedRect(ctx, 5.2, -4.6, 6.6, 3.4, 1.2);
      fillRoundedRect(ctx, 5.2, 1.2, 6.6, 3.4, 1.2);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(10.6, -3.8, 1.8, 2.0);
      ctx.fillRect(10.6, 1.8, 1.8, 2.0);
    } else if (combatMode === 'stealth_blade') {
      // Stealth close-quarters stance: left arm braced, right arm holding gleaming combat dagger
      ctx.fillStyle = sleeveColor;
      fillRoundedRect(ctx, 1.0, -9.8, 7.6, 3.8, 1.8);
      fillRoundedRect(ctx, 1.2, 5.4, 8.8, 3.8, 1.8);
      if (!hit) {
        ctx.strokeStyle = '#0e2038';
        ctx.lineWidth = 0.9;
        strokeRoundedRect(ctx, 1.0, -9.8, 7.6, 3.8, 1.8);
        strokeRoundedRect(ctx, 1.2, 5.4, 8.8, 3.8, 1.8);
        ctx.fillStyle = '#e8be9e';
        ctx.beginPath();
        ctx.arc(8.4, -7.6, 1.9, 0, Math.PI * 2);
        ctx.arc(9.8, 7.0, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
      // Wrapped wooden handle + bright silver blade
      ctx.fillStyle = '#78350f';
      fillRoundedRect(ctx, 6.8, 5.2, 4.6, 2.6, 1);
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(11.2, 5.1);
      ctx.lineTo(20.6, 6.3);
      ctx.lineTo(11.2, 7.7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(11.6, 5.5, 6.6, 0.9);
    } else {
      const isReloading = p.reloadTimer > 0;
      const recoil = p.muzzleFlash > 0 ? 3.2 : p.fireCooldown > 0.14 ? 1.4 : 0;

      if (isReloading) {
        // Reload animation: weapon angled slightly inward while left hand cycles magazine/bolt
        const cycle = Math.sin(time * 13) * 2.2;
        ctx.fillStyle = sleeveColor;
        fillRoundedRect(ctx, 0.8 + cycle * 0.4, -9.4 + Math.max(0, cycle), 7.8, 3.8, 1.8);
        fillRoundedRect(ctx, 0.5, 5.0, 8.2, 3.8, 1.8);
        if (!hit) {
          ctx.strokeStyle = '#0e2038';
          ctx.lineWidth = 0.9;
          strokeRoundedRect(ctx, 0.8 + cycle * 0.4, -9.4 + Math.max(0, cycle), 7.8, 3.8, 1.8);
          strokeRoundedRect(ctx, 0.5, 5.0, 8.2, 3.8, 1.8);
          ctx.fillStyle = '#e8be9e';
          ctx.beginPath();
          ctx.arc(7.8 + cycle * 0.4, -3.5 + cycle * 0.5, 1.9, 0, Math.PI * 2);
          ctx.arc(8.4, 6.2, 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.translate(4.5, 2.5);
        ctx.rotate(-0.38);
        ctx.fillStyle = '#78421a';
        fillRoundedRect(ctx, -4.0, -1.5, 8.5, 3.1, 1);
        ctx.fillStyle = '#1e293b';
        fillRoundedRect(ctx, 3.2, -1.2, 12.2, 2.5, 1);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(5.2, -0.9, 4.2, 1.0);
        ctx.restore();
      } else {
        // Combat ready / firing stance with crisp weapon recoil kickback
        ctx.fillStyle = sleeveColor;
        fillRoundedRect(ctx, 1.5 - recoil * 0.5, -9.8, 8.8, 3.8, 1.8);
        fillRoundedRect(ctx, 0.8 - recoil * 0.5, 5.2, 8.6, 3.8, 1.8);
        if (!hit) {
          ctx.strokeStyle = '#0e2038';
          ctx.lineWidth = 0.9;
          strokeRoundedRect(ctx, 1.5 - recoil * 0.5, -9.8, 8.8, 3.8, 1.8);
          strokeRoundedRect(ctx, 0.8 - recoil * 0.5, 5.2, 8.6, 3.8, 1.8);
          ctx.fillStyle = '#e8be9e';
          ctx.beginPath();
          ctx.arc(10.0 - recoil * 0.5, -6.2, 1.9, 0, Math.PI * 2);
          ctx.arc(9.2 - recoil * 0.5, 6.6, 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
        // Wooden-stock Mauser carbine / rifle with steel receiver & highlight
        ctx.fillStyle = hit ? '#ffffff' : '#7c471d';
        fillRoundedRect(ctx, -0.2 - recoil, 2.1, 8.8, 3.2, 1.1);
        ctx.fillStyle = hit ? '#ffffff' : '#1e293b';
        fillRoundedRect(ctx, 6.6 - recoil, 2.3, 13.6, 2.6, 1);
        if (!hit) {
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(9.2 - recoil, 2.7, 5.0, 1.0);
        }

        // Multi-layer muzzle flash
        if (p.muzzleFlash > 0) {
          const mx = 21.0 - recoil;
          ctx.fillStyle = 'rgba(251, 146, 60, 0.88)';
          ctx.beginPath();
          ctx.ellipse(mx + 3.5, 3.6, 7.2, 4.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef9c3';
          ctx.beginPath();
          ctx.ellipse(mx + 1.5, 3.6, 4.4, 2.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(mx + 0.5, 3.6, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Forward-offset rounded head + Eighth Route Army octagonal cap (八角帽) with visor shadow
    const headX = 1.4;
    if (!hit) {
      // Soft visor shadow cast onto brow
      ctx.fillStyle = 'rgba(10, 18, 32, 0.42)';
      ctx.beginPath();
      ctx.ellipse(headX + 5.8, 0.6, 2.8, 4.4, 0, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.fill();
      // Curved dark cap visor
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(headX + 5.4, 0, 2.8, 4.4, 0, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.fill();
    }

    // Octagonal cap crown (subtle 8-sided military cap shape)
    ctx.fillStyle = hit ? '#ffffff' : '#356bb3';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const rx = 6.7;
      const ry = 6.5;
      const vx = headX + Math.cos(a) * rx;
      const vy = Math.sin(a) * ry;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();

    if (!hit) {
      // Top-left moonlit highlight arc on octagonal cap crown
      ctx.fillStyle = '#93c5fd';
      ctx.beginPath();
      ctx.ellipse(headX - 1.5, -1.9, 3.4, 2.4, -0.45, 0, Math.PI * 2);
      ctx.fill();
      // Subtle rear shaded edge
      ctx.fillStyle = '#1e3f6e';
      ctx.beginPath();
      ctx.ellipse(headX - 1.2, 3.6, 3.2, 1.5, 0.2, 0, Math.PI * 2);
      ctx.fill();
      // Crisp dark cap contour
      ctx.strokeStyle = '#0e2038';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const vx = headX + Math.cos(a) * 6.7;
        const vy = Math.sin(a) * 6.5;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.stroke();
      // Tiny iconic double cap buttons on front crown
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(headX + 3.4, -1.6, 1.2, 1.2);
      ctx.fillRect(headX + 3.4, 0.5, 1.2, 1.2);
    }

    ctx.restore();
  }

  private drawBullets(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();
    for (const b of engine.bullets) {
      // Glowing pixel tracer line
      ctx.strokeStyle = b.fromPlayer ? 'rgba(254, 240, 138, 0.75)' : 'rgba(248, 113, 113, 0.72)';
      ctx.lineWidth = b.fromPlayer ? 2.5 : 2;
      ctx.beginPath();
      ctx.moveTo(b.prevX, b.prevY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Bright pixel bullet tip
      ctx.fillStyle = b.fromPlayer ? '#ffffff' : '#fca5a5';
      ctx.fillRect(Math.round(b.x) - 2, Math.round(b.y) - 2, 4, 4);
    }
    ctx.restore();
  }

  private drawWavesAndParticles(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();
    for (const w of engine.waves) {
      const alpha = Math.max(0, w.life / w.maxLife);
      if (w.filled) {
        ctx.fillStyle = w.color;
        ctx.globalAlpha = alpha * 0.88;
        ctx.beginPath();
        ctx.arc(Math.round(w.x), Math.round(w.y), w.radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = w.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = (w.lineWidth ?? 5) * alpha + 1;
        ctx.beginPath();
        ctx.arc(Math.round(w.x), Math.round(w.y), w.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    for (const pt of engine.particles) {
      ctx.globalAlpha = pt.alpha;
      ctx.fillStyle = pt.color;
      const sz = Math.max(2, Math.round(pt.size));
      ctx.fillRect(Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
    }
    ctx.restore();
  }

  private drawWorldPrompts(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();
    ctx.textAlign = 'center';
    const bob = Math.round(Math.sin(engine.time * 6) * 2);

    // 0. Level 2 Landing Zone Green Signal [E] prompt
    if (engine.extractionSignalCandidate && !engine.extractionSignalSent) {
      this.drawPixelKeycapE(
        ctx,
        Math.round(engine.player.x),
        Math.round(engine.player.y - 26 + bob),
        '#4ade80',
        '发绿光信号'
      );
    }

    // 1. Dropped Officer Intel Clue [E] prompt (highest priority)
    if (engine.clueCandidate) {
      const c = engine.clueCandidate;
      this.drawPixelKeycapE(ctx, Math.round(c.x), Math.round(c.y - 18 + bob), '#4ade80', '拾取线索·回血');
    }

    // 2. Prominent pulsing red dagger/assassination icon above eligible rear stealth target (120° cone, <= 65px)
    if (engine.assassinationCandidate && engine.assassinationCandidate.alive) {
      const e = engine.assassinationCandidate;
      const hasSuspicionBadge = e.state === 'patrol' && e.suspicion > 0.02;
      const yOffset = hasSuspicionBadge ? e.radius + 46 : e.radius + 30;
      this.drawAssassinationDaggerBadge(
        ctx,
        Math.round(e.x),
        Math.round(e.y - yOffset + bob * 1.15),
        engine.time
      );
    }

    // 2a. Minimalist pixel "E" keycap icon for non-rear "?" counter-kill or takedown when distinct from rear dagger prompt
    if (engine.takedownCandidate && engine.takedownCandidate !== engine.assassinationCandidate) {
      const e = engine.takedownCandidate;
      const isCounter =
        engine.alertStatus === 'STEALTH' && e.state === 'patrol' && e.suspicion > 0 && e.suspicion < 1;
      const yOffset = isCounter ? e.radius + 42 : e.radius + 26;
      this.drawPixelKeycapE(
        ctx,
        Math.round(e.x),
        Math.round(e.y - yOffset + bob),
        isCounter ? '#fde047' : '#38bdf8',
        isCounter ? '极限反杀' : '暗杀'
      );
    }

    // 2b. Optional High-Value Core Intel Box / Patrol Timetable [E] prompt
    if (engine.coreIntelCandidate && !engine.coreIntelBox.stolen) {
      const ix = Math.round(engine.coreIntelBox.x + engine.coreIntelBox.w / 2);
      const iy = Math.round(engine.coreIntelBox.y - 10 + bob);
      this.drawPixelKeycapE(
        ctx,
        ix,
        iy,
        '#facc15',
        engine.coreIntelBox.promptText ?? '窃取情报'
      );
    }

    // 2bb. Level 6 Wounded Ally pull-up / assist [E] prompt
    if (engine.allyAssistCandidate && engine.woundedAlly && engine.woundedAlly.hp > 0) {
      const a = engine.woundedAlly;
      this.drawPixelKeycapE(
        ctx,
        Math.round(a.x),
        Math.round(a.y - (a.kneeling ? 52 : 42) + bob),
        a.kneeling ? '#fde047' : '#4ade80',
        a.kneeling ? '拉起·领补给' : '扶他一把·加速'
      );
    }

    // 2bbb. Level 5 Armored Truck side/rear flank demolition [E] prompt
    if (engine.truckBombCandidate && engine.armoredTruck && engine.armoredTruck.alive) {
      const t = engine.armoredTruck;
      this.drawPixelKeycapE(
        ctx,
        Math.round(t.x + 22),
        Math.round(t.y - t.h / 2 - 34 + bob),
        '#fb923c',
        '侧翼贴炸'
      );
    }

    // 3. Searchlight Power Generator [E] prompt
    if (engine.generator && engine.generatorCandidate && !engine.generator.destroyed) {
      const gx = Math.round(engine.generator.x + engine.generator.w / 2);
      const gy = Math.round(engine.generator.y - 10 + bob);
      this.drawPixelKeycapE(ctx, gx, gy, '#fde047', '切断电源');
    }

    // 3b. Recon Point [E] hold-to-mark prompt & 1.2s progress bar
    const reconDur = engine.currentLevel.reconDuration ?? RECON_DEFAULT_DURATION;
    for (const rp of engine.reconPoints) {
      if (rp.marked) continue;
      const isActive = engine.reconCandidate === rp;
      const d = dist(engine.player.x, engine.player.y, rp.x, rp.y);
      if (isActive) {
        const px = Math.round(rp.x);
        const py = Math.round(rp.y - 30);
        const ratio = rp.progress / reconDur;
        if (ratio > 0.01) {
          const bw = 92;
          const bh = 10;
          ctx.fillStyle = 'rgba(10, 15, 24, 0.92)';
          ctx.fillRect(px - bw / 2 - 2, py - 12, bw + 4, bh + 4);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1;
          ctx.strokeRect(px - bw / 2 - 1.5, py - 11.5, bw + 3, bh + 3);

          ctx.fillStyle = ratio > 0.75 ? '#4ade80' : '#38bdf8';
          ctx.fillRect(px - bw / 2, py - 10, Math.round(bw * ratio), bh);

          ctx.font = 'bold 11px "Noto Sans SC", monospace';
          ctx.fillStyle = '#e0f2fe';
          ctx.fillText(`标绘 ${rp.progress.toFixed(1)}s / ${reconDur.toFixed(1)}s`, px, py - 18);
        } else {
          this.drawPixelKeycapE(ctx, px, py + bob, '#38bdf8', '按住标记');
        }
      } else if (d < 165) {
        ctx.save();
        ctx.globalAlpha = 0.78;
        this.drawPixelKeycapE(ctx, Math.round(rp.x), Math.round(rp.y - 28 + bob * 0.5), '#7dd3fc');
        ctx.restore();
      }
    }

    // 3c. Level 3 Barbed-Wire Weak-Point [E] hold-to-cut prompt & 1.2s progress bar
    for (const wb of engine.wireBreaches) {
      if (wb.cut) continue;
      const isActive = engine.wireCutCandidate === wb;
      const cx = Math.round(wb.x + wb.w / 2);
      const cy = Math.round(wb.y - 14);
      const d = dist(engine.player.x, engine.player.y, cx, wb.y + wb.h / 2);
      if (isActive) {
        const ratio = wb.progress / WIRE_CUT_DURATION;
        if (ratio > 0.01) {
          const bw = 92;
          const bh = 10;
          ctx.fillStyle = 'rgba(10, 15, 24, 0.92)';
          ctx.fillRect(cx - bw / 2 - 2, cy - 12, bw + 4, bh + 4);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1;
          ctx.strokeRect(cx - bw / 2 - 1.5, cy - 11.5, bw + 3, bh + 3);

          ctx.fillStyle = ratio > 0.75 ? '#4ade80' : '#fbbf24';
          ctx.fillRect(cx - bw / 2, cy - 10, Math.round(bw * ratio), bh);

          ctx.font = 'bold 11px "Noto Sans SC", monospace';
          ctx.fillStyle = '#fef3c7';
          ctx.fillText(`剪网 ${wb.progress.toFixed(1)}s / ${WIRE_CUT_DURATION.toFixed(1)}s`, cx, cy - 18);
        } else {
          this.drawPixelKeycapE(ctx, cx, cy + bob, '#fbbf24', '按住剪网');
        }
      } else if (d < 155) {
        ctx.save();
        ctx.globalAlpha = 0.78;
        this.drawPixelKeycapE(ctx, cx, Math.round(cy + bob * 0.5), '#eab308');
        ctx.restore();
      }
    }

    // 3d. Level 3 MG Bunker [E] flank/rear satchel planting prompt (or front-arc caution)
    if (engine.bunkerPlantCandidate) {
      const bk = engine.bunkerPlantCandidate;
      this.drawPixelKeycapE(
        ctx,
        Math.round(bk.x + bk.w / 2),
        Math.round(bk.y - 22 + bob),
        '#fbbf24',
        '安放炸药'
      );
    } else if (engine.bunkerFrontWarning) {
      const bk = engine.bunkerFrontWarning;
      const cx = Math.round(bk.x + bk.w / 2);
      const cy = Math.round(bk.y - 26 + bob * 0.5);
      ctx.save();
      ctx.fillStyle = 'rgba(127, 29, 29, 0.9)';
      ctx.fillRect(cx - 58, cy - 12, 116, 17);
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - 57.5, cy - 11.5, 115, 16);
      ctx.font = 'bold 10px "Noto Sans SC", monospace';
      ctx.fillStyle = '#fecaca';
      ctx.fillText('绕至侧后方安放炸药', cx, cy);
      ctx.restore();
    }

    // 3e. Level 5 Friendly Ammo Supply Depot [E] prompt
    if (engine.ammoDepot && engine.ammoDepotCandidate && engine.ammoDepot.cooldown <= 0) {
      const dx = Math.round(engine.ammoDepot.x + engine.ammoDepot.w / 2);
      const dy = Math.round(engine.ammoDepot.y - 10 + bob);
      this.drawPixelKeycapE(ctx, dx, dy, '#fde047', '补给手榴弹');
    }

    // 4. Nearby Red Oil Barrel [E] quick-fuse prompt
    if (engine.barrelCandidate && !engine.takedownCandidate && !engine.clueCandidate) {
      const b = engine.barrelCandidate;
      this.drawPixelKeycapE(
        ctx,
        Math.round(b.x),
        Math.round(b.y - 20 + bob),
        '#fbbf24',
        engine.isDefenseLevel()
          ? '引爆炸桥'
          : engine.isEscortLevel()
            ? '引爆炸追兵'
            : b.isFuelDepot
              ? '点引信/射击'
              : '点燃引信'
      );
    }

    // 5. Minimalist pixel "E" keycap icon near intact enemy aircraft (plus 1.5s progress bar)
    for (const a of engine.aircraft) {
      if (a.state !== 'intact') continue;
      const isActive = engine.plantCandidate === a;
      const d = dist(engine.player.x, engine.player.y, a.x, a.y);

      if (isActive) {
        const px = Math.round(a.x);
        const py = Math.round(a.y - 48);
        const ratio = a.plantProgress / PLANT_DURATION;

        if (ratio > 0.01) {
          const bw = 92;
          const bh = 10;
          ctx.fillStyle = 'rgba(10, 15, 24, 0.92)';
          ctx.fillRect(px - bw / 2 - 2, py - 12, bw + 4, bh + 4);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1;
          ctx.strokeRect(px - bw / 2 - 1.5, py - 11.5, bw + 3, bh + 3);

          ctx.fillStyle = ratio > 0.75 ? '#4ade80' : '#fbbf24';
          ctx.fillRect(px - bw / 2, py - 10, Math.round(bw * ratio), bh);

          ctx.font = 'bold 11px "Noto Sans SC", monospace';
          ctx.fillStyle = '#fef3c7';
          ctx.fillText(`装药 ${a.plantProgress.toFixed(1)}s / 1.5s`, px, py - 18);
        } else {
          this.drawPixelKeycapE(ctx, px, py + bob, '#fbbf24', '按住装药');
        }
      } else if (d < 175 && engine.player.explosivesLeft > 0) {
        ctx.save();
        ctx.globalAlpha = 0.78;
        this.drawPixelKeycapE(ctx, Math.round(a.x), Math.round(a.y - 46 + bob * 0.5), '#eab308');
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawPixelKeycapE(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    accent: string,
    subLabel?: string
  ): void {
    const size = 20;
    const left = Math.round(x - size / 2);
    const top = Math.round(y - size);

    // Keycap drop shadow & bevel body
    ctx.fillStyle = 'rgba(4, 7, 13, 0.9)';
    ctx.fillRect(left - 1, top - 1, size + 2, size + 3);
    ctx.fillStyle = '#141e2e';
    ctx.fillRect(left, top, size, size);
    // Top bevel highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(left + 1, top + 1, size - 2, 2);
    // Crisp colored border
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(left + 0.5, top + 0.5, size - 1, size - 1);

    // Pixel pointer below keycap
    ctx.fillStyle = accent;
    ctx.fillRect(x - 3, top + size + 1, 6, 2);
    ctx.fillRect(x - 1, top + size + 3, 2, 2);

    // Bold crisp "E"
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('E', x, top + 14);

    if (subLabel) {
      ctx.font = 'bold 11px "Noto Sans SC", monospace';
      ctx.fillStyle = '#090d14';
      ctx.fillText(subLabel, x + 1, top - 4);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(subLabel, x, top - 5);
    }
  }

  private drawAssassinationDaggerBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    time: number
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 9.5);
    const ringPhase = (time * 1.9) % 1;
    const cy = y - 12;

    ctx.save();
    ctx.translate(x, cy);

    // Expanding red pulse shock-ring
    const ringRadius = 13 + ringPhase * 11;
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - ringPhase) * 0.72})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Soft pulsing crimson radial aura
    const glowGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, 20 + pulse * 4);
    glowGrad.addColorStop(0, `rgba(239, 68, 68, ${0.42 + pulse * 0.22})`);
    glowGrad.addColorStop(0.65, `rgba(185, 28, 28, ${0.18 + pulse * 0.12})`);
    glowGrad.addColorStop(1, 'rgba(185, 28, 28, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 20 + pulse * 4, 0, Math.PI * 2);
    ctx.fill();

    // Breathing scale for the crimson dagger medallion
    const scale = 1.0 + pulse * 0.13;
    ctx.scale(scale, scale);

    // Downward target pointer arrow
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(-4, 11);
    ctx.lineTo(4, 11);
    ctx.lineTo(0, 16);
    ctx.closePath();
    ctx.fill();

    // Dark-crimson medallion body
    const bgGrad = ctx.createRadialGradient(-2, -3, 1, 0, 0, 13);
    bgGrad.addColorStop(0, '#b91c1c');
    bgGrad.addColorStop(0.65, '#7f1d1d');
    bgGrad.addColorStop(1, '#3b0a0a');
    ctx.beginPath();
    ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // Crisp outer crimson border + subtle pale-red inner sheen
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = pulse > 0.55 ? '#fca5a5' : '#ef4444';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 10.2, 0, Math.PI * 2);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(254, 202, 202, 0.35)';
    ctx.stroke();

    // Crisp tilted dagger icon (bottom-left hilt -> top-right gleaming tip)
    ctx.rotate(-Math.PI / 4);

    // Dagger blade shadow
    ctx.fillStyle = 'rgba(15, 6, 8, 0.55)';
    ctx.beginPath();
    ctx.moveTo(9.2, 0.7);
    ctx.lineTo(-1.2, -2.5);
    ctx.lineTo(-1.2, 3.3);
    ctx.closePath();
    ctx.fill();

    // Upper bright-white blade bevel
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(8.8, 0);
    ctx.lineTo(-1.6, -2.8);
    ctx.lineTo(-1.6, 0);
    ctx.closePath();
    ctx.fill();

    // Lower cool-steel blade bevel
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(8.8, 0);
    ctx.lineTo(-1.6, 0);
    ctx.lineTo(-1.6, 2.7);
    ctx.closePath();
    ctx.fill();

    // Subtle crimson glint on blade tip
    ctx.fillStyle = '#fecaca';
    ctx.beginPath();
    ctx.moveTo(8.8, 0);
    ctx.lineTo(4.2, -1.2);
    ctx.lineTo(4.2, 0);
    ctx.closePath();
    ctx.fill();

    // Gold crossguard
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-2.7, -4.4, 1.8, 8.8);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-2.7, -4.4, 0.8, 4.4);

    // Dark leather grip + pommel
    ctx.fillStyle = '#1e1b24';
    ctx.fillRect(-7.2, -1.5, 4.5, 3.0);
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(-7.6, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();
    ctx.font = 'bold 13px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    for (const ft of engine.floatingTexts) {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.6);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#090d14';
      ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
    }
    ctx.restore();
  }

  private drawSpeechBubbles(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (engine.speechBubbles.length === 0) return;

    ctx.save();
    ctx.font = '600 11px "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const b of engine.speechBubbles) {
      const elapsed = b.maxLife - b.life;
      const fadeIn = Math.min(1, elapsed / 0.12);
      const fadeOut = Math.min(1, b.life / 0.42);
      const alpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
      if (alpha <= 0.01) continue;

      const textW = ctx.measureText(b.text).width;
      const padX = 8;
      const boxW = Math.ceil(textW + padX * 2);
      const boxH = 20;
      const r = 6;

      // Anchor above character head + overhead markers with subtle upward drift
      const cx = Math.max(
        boxW * 0.5 + 6,
        Math.min(engine.worldWidth - boxW * 0.5 - 6, Math.round(b.x))
      );
      const tailTipY = Math.round(b.y - 34 - b.floatOffset);
      const boxY = Math.max(8, tailTipY - boxH - 4);
      const boxX = Math.round(cx - boxW * 0.5);

      const isPlayer = b.faction === 'player';
      const fillStyle = isPlayer ? 'rgba(18, 48, 34, 0.86)' : 'rgba(72, 18, 22, 0.87)';
      const strokeStyle = isPlayer ? 'rgba(116, 204, 152, 0.68)' : 'rgba(232, 100, 88, 0.72)';
      const textColor = isPlayer ? '#faf5e8' : '#fef08a';

      ctx.globalAlpha = alpha;

      // Compact rounded speech bubble box
      ctx.beginPath();
      ctx.moveTo(boxX + r, boxY);
      ctx.lineTo(boxX + boxW - r, boxY);
      ctx.quadraticCurveTo(boxX + boxW, boxY, boxX + boxW, boxY + r);
      ctx.lineTo(boxX + boxW, boxY + boxH - r);
      ctx.quadraticCurveTo(boxX + boxW, boxY + boxH, boxX + boxW - r, boxY + boxH);
      // Small downward pointer triangle centered under the bubble
      ctx.lineTo(cx + 3.5, boxY + boxH);
      ctx.lineTo(cx, boxY + boxH + 4);
      ctx.lineTo(cx - 3.5, boxY + boxH);
      ctx.lineTo(boxX + r, boxY + boxH);
      ctx.quadraticCurveTo(boxX, boxY + boxH, boxX, boxY + boxH - r);
      ctx.lineTo(boxX, boxY + r);
      ctx.quadraticCurveTo(boxX, boxY, boxX + r, boxY);
      ctx.closePath();

      ctx.fillStyle = fillStyle;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = strokeStyle;
      ctx.stroke();

      // Subtle text shadow + crisp dialogue text
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillText(b.text, cx, boxY + boxH * 0.5 + 1);
      ctx.fillStyle = textColor;
      ctx.fillText(b.text, cx, boxY + boxH * 0.5);
    }

    ctx.restore();
  }

  private drawScreenOverlays(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();

    // NO global dark vignette — keep the bright moonlit battlefield crisp from edge to edge!

    const w = engine.viewWidth;
    const h = engine.viewHeight;

    // Searchlight red edge warning when caught in a dynamic spotlight beam
    if (engine.searchlightRedEdge > 0.02 && engine.phase === 'PLAYING') {
      const redEdge = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        h * 0.34,
        w * 0.5,
        h * 0.5,
        w * 0.68
      );
      redEdge.addColorStop(0, 'rgba(220, 38, 38, 0)');
      redEdge.addColorStop(1, `rgba(220, 38, 38, ${engine.searchlightRedEdge * 0.38})`);
      ctx.fillStyle = redEdge;
      ctx.fillRect(0, 0, w, h);
    }

    // Light breathing crimson edge pulse when airfield alarm is active (gentler in continuous Level 5/6 action)
    if (engine.alertStatus === 'ALERT' && engine.phase === 'PLAYING') {
      const breathe = 0.5 + 0.5 * Math.sin(engine.time * 4.4);
      const baseEdge = 0.1 + breathe * 0.14 + engine.alarmFlash * 0.2;
      const edgeAlpha =
        engine.isDefenseLevel() || engine.isEscortLevel()
          ? Math.min(0.26, baseEdge * 0.4 + engine.alarmFlash * 0.2)
          : baseEdge;
      const alarmVig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        h * 0.36,
        w * 0.5,
        h * 0.5,
        w * 0.68
      );
      alarmVig.addColorStop(0, 'rgba(220, 38, 38, 0)');
      alarmVig.addColorStop(0.78, `rgba(185, 28, 28, ${edgeAlpha * 0.22})`);
      alarmVig.addColorStop(1, `rgba(220, 38, 38, ${edgeAlpha})`);
      ctx.fillStyle = alarmVig;
      ctx.fillRect(0, 0, w, h);
    }

    // Player hurt flash
    if (engine.damageFlash > 0) {
      ctx.fillStyle = `rgba(220, 38, 38, ${engine.damageFlash * 0.26})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Level 6 Screen-edge directional arrow pointing toward Wounded Ally when lagging or off-screen
    if (engine.phase === 'PLAYING' && engine.isEscortLevel() && engine.woundedAlly && engine.woundedAlly.hp > 0) {
      this.drawWoundedAllyArrow(ctx, engine, w, h);
    }

    // Custom pixel tactical crosshair during active play (screen-space cursor, world-space hostile test)
    if (engine.phase === 'PLAYING') {
      const mx = Math.round(engine.input.mouseScreenX);
      const my = Math.round(engine.input.mouseScreenY);
      const wx = engine.input.mouseX;
      const wy = engine.input.mouseY;
      const recoilExpand = engine.player.fireCooldown > 0.14 ? 4 : 0;
      const gap = 5 + recoilExpand;
      const len = 6;

      // Turn crosshair crimson if hovering an enemy or intact red barrel
      let overHostile = false;
      for (const e of engine.enemies) {
        if (e.alive && dist(wx, wy, e.x, e.y) <= e.radius + 6) {
          overHostile = true;
          break;
        }
      }
      if (!overHostile) {
        for (const b of engine.barrels) {
          if (b.state !== 'exploded' && dist(wx, wy, b.x, b.y) <= b.radius + 6) {
            overHostile = true;
            break;
          }
        }
      }

      const reticleMode =
        engine.currentLevel.combatMode ??
        (engine.currentLevel.allowShooting === false ? 'recon_only' : 'firearm');

      const isMobileAutoAim =
        engine.input.touchActive &&
        !engine.input.touchManualAimActive &&
        engine.input.touchManualAimTimer <= 0;

      if (isMobileAutoAim) {
        if (overHostile && reticleMode !== 'recon_only') {
          // Crisp red target-lock brackets around the auto-aimed enemy
          ctx.save();
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.92)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(mx, my, 13, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#fde047';
          ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
          ctx.restore();
        } else {
          // Subtle directional dot along player's facing vector
          ctx.save();
          ctx.globalAlpha = 0.42;
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(mx, my, 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (reticleMode === 'recon_only') {
        // Minimalist scout observation reticle (no firearm targeting)
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(mx - 1, my - 1, 2, 2);
      } else if (reticleMode === 'stealth_blade') {
        // Crisp silver-blue dagger diamond reticle for Level 2 stealth blade mode
        ctx.strokeStyle = overHostile ? '#fca5a5' : '#bae6fd';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(mx, my - 8);
        ctx.lineTo(mx + 8, my);
        ctx.lineTo(mx, my + 8);
        ctx.lineTo(mx - 8, my);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = overHostile ? '#ef4444' : '#38bdf8';
        ctx.fillRect(mx - 1, my - 1, 2, 2);
      } else {
        ctx.fillStyle = overHostile ? '#f87171' : '#f8fafc';
        // 4 crisp pixel reticle prongs + center dot
        ctx.fillRect(mx - gap - len, my - 1, len, 2);
        ctx.fillRect(mx + gap, my - 1, len, 2);
        ctx.fillRect(mx - 1, my - gap - len, 2, len);
        ctx.fillRect(mx - 1, my + gap, 2, len);
        ctx.fillStyle = overHostile ? '#ef4444' : '#fde047';
        ctx.fillRect(mx - 1, my - 1, 2, 2);
      }
    }

    ctx.restore();
  }

  private drawWoundedAllyArrow(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    viewW: number,
    viewH: number
  ): void {
    const a = engine.woundedAlly;
    if (!a || a.hp <= 0) return;

    const screenAx = a.x - engine.cameraX;
    const screenAy = a.y - engine.cameraY;
    const dPlayer = dist(engine.player.x, engine.player.y, a.x, a.y);
    const offScreen = screenAx < 26 || screenAx > viewW - 26 || screenAy < 26 || screenAy > viewH - 26;
    if (!offScreen && dPlayer < 235) return;

    const px = engine.player.x - engine.cameraX;
    const py = engine.player.y - engine.cameraY;
    const ang = Math.atan2(screenAy - py, screenAx - px);
    const pad = 44;
    const ix = Math.max(pad, Math.min(viewW - pad, screenAx));
    const iy = Math.max(pad + 24, Math.min(viewH - pad, screenAy));
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 10);
    const urgent = a.hp <= 2 || dPlayer > 255;

    ctx.save();
    // Directional arrow pointer
    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(ang);
    ctx.fillStyle = urgent
      ? `rgba(251, 191, 36, ${(0.78 + pulse * 0.22).toFixed(3)})`
      : 'rgba(74, 222, 128, 0.9)';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-7, -9);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-7, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Compact badge beside arrow showing comrade name & distance
    const meters = Math.max(1, Math.round(dPlayer / 16));
    const label = `${a.name} ${meters}m`;
    const bx = ix < 110 ? ix + 18 : ix > viewW - 110 ? ix - 84 : ix - 34;
    const by = iy - 12;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(bx, by, 72, 22);
    ctx.strokeStyle = urgent ? '#f59e0b' : '#4ade80';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(bx + 0.5, by + 0.5, 71, 21);

    ctx.font = 'bold 10px "Noto Sans SC", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = urgent ? '#fef08a' : '#86efac';
    ctx.fillText(label, bx + 36, by + 10);
    ctx.font = 'bold 9px "Noto Sans SC", monospace';
    ctx.fillStyle = a.hp <= 2 ? '#fca5a5' : '#bae6fd';
    ctx.fillText(a.crouching ? '蹲伏掩护中' : `血量 ${a.hp}/${a.maxHp}`, bx + 36, by + 19);

    ctx.restore();
  }
}
