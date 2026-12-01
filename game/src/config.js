// Central tuning for Void Harvest. One file holds every number that shapes
// how the game feels, so a balance change never needs a hunt through logic.
// The play field is a fixed 1280x720 logical space; the renderer stretches
// it to fit the window, so none of these values care about screen size.

export const FIELD = { width: 1280, height: 720 };

// Fixed simulation tick: 60 steps per second, regardless of display rate.
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 16,
  speed: 360,
  fireCooldown: 0.16,
  invulnerable: 2.0,
  // How far the ship is shoved when something rams it.
  knockback: 260,
};

export const LIVES = 3;

export const BULLET = { speed: 760, radius: 4, life: 0.9, damage: 1 };

// Enemy flavours: drifter is the slow bulk of the horde, dart is quick and
// fragile, bulk is a slow armoured wall worth the most points.
export const ENEMY = {
  drifter: { radius: 16, speed: 95, hp: 1, points: 100, color: '#ff5d8f' },
  dart: { radius: 11, speed: 210, hp: 1, points: 150, color: '#ffb02e' },
  bulk: { radius: 30, speed: 55, hp: 3, points: 300, color: '#b388ff' },
};

// Wave shape: each wave asks for more kills, spawns faster, mixes in more
// darts and bulks, and gives every enemy a little extra speed.
export const WAVE = {
  baseQuota: 6,
  quotaPerWave: 4,
  spawnInterval: 0.65,
  intervalScale: 0.94,
  minInterval: 0.22,
  speedPerWave: 9,
  maxSpeedBonus: 90,
  bannerSeconds: 2.5,
  clearBonusPerWave: 100,
  max: 99,
};

// Harvest cores: dropped by kills, drift gently, get pulled toward the ship
// when close, and pay a flat bonus on pickup.
export const CORE = { radius: 9, points: 50, dropChance: 0.45, magnetRadius: 140, collectRadius: 30, drift: 26 };

// Kill streaks: every kill bumps the multiplier (up to x8) and restarts the
// timer; taking a hit wipes it back to x1.
export const COMBO = { max: 8, windowSeconds: 3.0 };

// Pool budgets for particles and floating score text. Pools are filled once
// at boot; nothing allocates during play.
export const POOL = { bullets: 96, enemies: 48, cores: 32, particles: 256, pops: 24 };

// Screen shake on a hit: peak offset in pixels, fading over this long.
export const SHAKE = { pixels: 9, decaySeconds: 0.35 };

export const PALETTE = {
  backdrop: '#070312',
  voidA: '#0b0620',
  voidB: '#12082e',
  grid: '#1d1440',
  star: '#cfc4ff',
  player: '#37f5d3',
  playerCore: '#eafffb',
  bullet: '#ffe45e',
  core: '#57ff8a',
  text: '#f2efff',
  muted: '#9d94c4',
  dim: '#6b6392',
  panel: '#150d33',
  panelEdge: '#3d2a7a',
  danger: '#ff4d6d',
  gold: '#ffd166',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

// localStorage key for the best score (this browser only).
export const BEST_KEY = 'void-harvest.best';
