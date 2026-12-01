// Renderer for Void Harvest — every visible thing in the game.
//
// One frame paints, in order: the deep-void backdrop (vertical gradient,
// faint grid, a fixed twinkling starfield), then the pickups, enemies,
// particles, bullets and floating score text, then the player ship, then
// the HUD and any wave banner, then the title / pause / game-over panel
// on top. The canvas is scaled to the fixed 1280x720 logical field, so
// the picture is identical at any window size. Nothing here draws
// from an unseeded random source: the stars come from a seeded generator
// and the screen shake from sine and cosine of the clock, so a given state
// always paints the same frame.

import { FIELD, LIVES, PALETTE, PLAYER } from './config.js';
import { KIND_BULK, KIND_DART, KIND_DRIFTER } from './world.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;

// Enemy colours, in kind order (drifter, dart, bulk).
const KIND_COLORS = ['#ff5d8f', '#ffb02e', '#b388ff'];

const FONT_STACK = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
const STAR_COUNT = 110;
const GRID_STEP = 80;
const COMBO_BAR_WIDTH = 180;
const COMBO_WINDOW = 3; // seconds; must match the combo window in config.js

// Build the starfield once, from a linear congruential generator seeded
// at 1337. Because the seed is fixed, the stars never move or flicker
// between frames or between runs.
function makeStarfield() {
  const stars = [];
  let seed = 1337;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < STAR_COUNT; i += 1) {
    stars.push({
      x: next() * FIELD.width,
      y: next() * FIELD.height,
      size: 0.6 + next() * 1.6,
      phase: next(),
    });
  }
  return stars;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const stars = makeStarfield();

  // Fit the canvas to the window while keeping the field's aspect ratio.
  // The drawing transform maps logical field units straight onto pixels.
  function fit() {
    const scale = Math.min(window.innerWidth / FIELD.width, window.innerHeight / FIELD.height);
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(FIELD.width * scale * ratio);
    canvas.height = Math.round(FIELD.height * scale * ratio);
    canvas.style.width = `${Math.round(FIELD.width * scale)}px`;
    canvas.style.height = `${Math.round(FIELD.height * scale)}px`;
    ctx.setTransform(canvas.width / FIELD.width, 0, 0, canvas.height / FIELD.height, 0, 0);
  }

  function paintBackdrop(elapsed) {
    const gradient = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.voidA);
    gradient.addColorStop(1, PALETTE.voidB);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    for (let x = GRID_STEP; x < FIELD.width; x += GRID_STEP) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, FIELD.height);
    }
    for (let y = GRID_STEP; y < FIELD.height; y += GRID_STEP) {
      ctx.moveTo(0, y);
      ctx.lineTo(FIELD.width, y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = PALETTE.star;
    for (const star of stars) {
      // Twinkle is a slow sine of the clock plus the star's own phase.
      const brightness = 0.45 + 0.55 * Math.abs(Math.sin(elapsed * 1.3 + star.phase * 6.28));
      ctx.globalAlpha = brightness;
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.globalAlpha = 1;
  }

  // The player ship (and the little life icons in the HUD): a neon dart
  // with a bright core. While invulnerable it blinks on a fixed clock.
  function paintShip(x, y, angle, color, scale, invulnerable, elapsed) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    if (invulnerable > 0 && Math.floor(elapsed * 12) % 2 === 0) ctx.globalAlpha = 0.35;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-14, -13);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-14, 13);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.playerCore;
    ctx.beginPath();
    ctx.arc(2, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function paintDrifter(enemy, color, elapsed) {
    ctx.rotate(elapsed * 1.6 + enemy.wobble);
    ctx.beginPath();
    ctx.moveTo(0, -enemy.radius);
    ctx.lineTo(enemy.radius * 0.7, 0);
    ctx.lineTo(0, enemy.radius);
    ctx.lineTo(-enemy.radius * 0.7, 0);
    ctx.closePath();
    ctx.fill();
    // Hollow centre so the shard reads as a ring, not a blob.
    ctx.fillStyle = PALETTE.backdrop;
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  function paintDart(enemy) {
    // Point along the velocity vector, straight at the ship.
    ctx.rotate(Math.atan2(enemy.vy, enemy.vx));
    ctx.beginPath();
    ctx.moveTo(enemy.radius + 4, 0);
    ctx.lineTo(-enemy.radius, -enemy.radius * 0.8);
    ctx.lineTo(-enemy.radius * 0.4, 0);
    ctx.lineTo(-enemy.radius, enemy.radius * 0.8);
    ctx.closePath();
    ctx.fill();
  }

  function paintBulk(enemy, color, elapsed) {
    ctx.rotate(elapsed * 0.5);
    ctx.beginPath();
    for (let side = 0; side < 6; side += 1) {
      const a = (side / 6) * Math.PI * 2;
      const px = Math.cos(a) * enemy.radius;
      const py = Math.sin(a) * enemy.radius;
      if (side === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    // Pulsing white heart, plus the remaining hit points underneath.
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5);
    ctx.fillStyle = `rgba(255,255,255,${0.35 + pulse * 0.4})`;
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.font = `bold 11px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowBlur = 0;
    ctx.fillText(`x${enemy.hp}`, 0, enemy.radius + 14);
  }

  function paintEnemy(enemy, elapsed) {
    const color = KIND_COLORS[enemy.kind];
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    if (enemy.kind === KIND_DRIFTER) paintDrifter(enemy, color, elapsed);
    else if (enemy.kind === KIND_DART) paintDart(enemy);
    else if (enemy.kind === KIND_BULK) paintBulk(enemy, color, elapsed);
    ctx.restore();
  }

  function paintHud(state, screen, best) {
    // Score: big, centred, zero-padded to six digits, with its label below.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 34px ${FONT_STACK}`;
    ctx.shadowColor = '#7b5cff';
    ctx.shadowBlur = 12;
    ctx.fillText(String(state.score).padStart(6, '0'), FIELD.width / 2, 14);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 12px ${FONT_STACK}`;
    ctx.fillText('SCORE', FIELD.width / 2, 52);

    // Wave number top-left, best score just under it.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 22px ${FONT_STACK}`;
    ctx.fillText(`WAVE ${state.wave}`, 20, 20);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 12px ${FONT_STACK}`;
    ctx.fillText(`BEST ${Math.max(best, state.score)}`, 20, 50);

    // Ships remaining, top-right: filled ships for lives left, outlines
    // for lives lost.
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 12px ${FONT_STACK}`;
    ctx.fillText('SHIPS', FIELD.width - 20, 50);
    for (let i = 0; i < LIVES; i += 1) {
      const x = FIELD.width - 28 - i * 34;
      if (i < state.lives) {
        paintShip(x, 30, -Math.PI / 2, PALETTE.player, 0.55, 0, 0);
      } else {
        ctx.save();
        ctx.translate(x, 30);
        ctx.rotate(-Math.PI / 2);
        ctx.strokeStyle = PALETTE.dim;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-8, -7);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-8, 7);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Combo multiplier and its draining bar, only while a combo is live.
    if (state.combo > 1 && screen === SCREEN_PLAY) {
      const fraction = Math.max(0, Math.min(1, state.comboTimer / COMBO_WINDOW));
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd166';
      ctx.font = `bold 18px ${FONT_STACK}`;
      ctx.fillText(`COMBO x${state.combo}`, FIELD.width / 2, 72);
      ctx.fillStyle = PALETTE.panel;
      ctx.fillRect(FIELD.width / 2 - COMBO_BAR_WIDTH / 2, 96, COMBO_BAR_WIDTH, 6);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(FIELD.width / 2 - COMBO_BAR_WIDTH / 2, 96, COMBO_BAR_WIDTH * fraction, 6);
    }
  }

  function paintBanner(state) {
    if (state.bannerTimer <= 0 || state.bannerText === '') return;
    const alpha = Math.min(1, state.bannerTimer / 0.5);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 64px ${FONT_STACK}`;
    ctx.shadowColor = '#ff9d00';
    ctx.shadowBlur = 24;
    ctx.fillText(state.bannerText, FIELD.width / 2, FIELD.height / 2 - 60);
    ctx.restore();
  }

  // A centred dimmed panel: one big coloured title, then plain lines.
  function paintPanel(title, lines, accent) {
    const width = 560;
    const height = 120 + lines.length * 34;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(7, 3, 18, 0.78)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 16);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = accent;
    ctx.font = `bold 44px ${FONT_STACK}`;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    ctx.fillText(title, FIELD.width / 2, y + 26);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `20px ${FONT_STACK}`;
    for (let i = 0; i < lines.length; i += 1) {
      ctx.fillText(lines[i], FIELD.width / 2, y + 92 + i * 34);
    }
    ctx.restore();
  }

  function draw(state, screen, best) {
    fit();
    ctx.save();
    if (state.shake > 0) {
      // Shake from the clock, never from a random draw: the same state
      // and the same elapsed time paint the same offset every time.
      const magnitude = 9 * state.shake;
      ctx.translate(
        Math.sin(state.elapsed * 61.7) * magnitude,
        Math.cos(state.elapsed * 53.3) * magnitude,
      );
    }
    paintBackdrop(state.elapsed);

    // Cores sit under the enemies and the ship.
    for (const core of state.cores) {
      if (!core.active) continue;
      ctx.save();
      ctx.translate(core.x, core.y);
      ctx.shadowColor = '#57ff8a';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#57ff8a';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d6ffe2';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const enemy of state.enemies) {
      if (enemy.active) paintEnemy(enemy, state.elapsed);
    }

    for (const p of state.particles) {
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Bullets as short glowing streaks pointing along their flight.
    ctx.strokeStyle = '#ffe45e';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.shadowColor = '#ffe45e';
    ctx.shadowBlur = 10;
    for (const bullet of state.bullets) {
      if (!bullet.active) continue;
      const speed = Math.hypot(bullet.vx, bullet.vy) || 1;
      ctx.beginPath();
      ctx.moveTo(bullet.x - (bullet.vx / speed) * 12, bullet.y - (bullet.vy / speed) * 12);
      ctx.lineTo(bullet.x, bullet.y);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    // Floating score text drifting up over the action.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 17px ${FONT_STACK}`;
    for (const pop of state.pops) {
      if (!pop.active) continue;
      ctx.globalAlpha = Math.min(1, pop.life / 0.4);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    // No ship on the game-over screen — it was destroyed.
    if (screen !== SCREEN_OVER) {
      paintShip(
        state.player.x, state.player.y, state.player.angle,
        PALETTE.player, 1, state.player.invulnerable, state.elapsed,
      );
    }

    paintHud(state, screen, best);
    paintBanner(state);

    if (screen === SCREEN_TITLE) {
      paintPanel('VOID HARVEST', [
        'Steer with WASD or arrows — aim with the mouse,',
        'hold click or Space to fire. Blast shards, grab',
        'their cores, chain kills for a combo. Three ships.',
        '',
        'CLICK OR PRESS SPACE TO LAUNCH',
      ], '#37f5d3');
    } else if (screen === SCREEN_PAUSED) {
      paintPanel('PAUSED', ['Press P or Space to keep harvesting.'], '#9d94c4');
    } else if (screen === SCREEN_OVER) {
      paintPanel('GAME OVER', [
        `FINAL SCORE  ${state.score}`,
        `BEST  ${Math.max(best, state.score)}   •   WAVE ${state.wave}   •   KILLS ${state.kills}`,
        '',
        'PRESS SPACE OR CLICK TO PLAY AGAIN',
      ], '#ff4d6d');
    }
    ctx.restore();
  }

  return { draw, fit };
}
