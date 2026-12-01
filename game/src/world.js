// Pure simulation: the ship, its bullets, the three enemy kinds, the cores,
// the combo, the waves, the score and the lives — no drawing, no browser.
// step() advances one fixed tick and reports what happened as bit flags, so
// the caller can react (sound, screens, shake) without the world knowing
// about any of that. All pools are filled once inside createWorld; after it
// returns, the simulation allocates nothing.

import { BULLET, COMBO, CORE, ENEMY, FIELD, LIVES, PLAYER, POOL, SHAKE, WAVE } from './config.js';
import { randomAngle } from './random.js';

export const KIND_DRIFTER = 0;
export const KIND_DART = 1;
export const KIND_BULK = 2;

export const EVENT_HIT = 1;
export const EVENT_KILL = 2;
export const EVENT_CORE = 4;
export const EVENT_WAVE = 8;
export const EVENT_OVER = 16;

const KIND_DEFS = [ENEMY.drifter, ENEMY.dart, ENEMY.bulk];

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createWorld(random) {
  const player = {
    x: FIELD.width / 2, y: FIELD.height / 2,
    kx: 0, ky: 0,
    angle: -Math.PI / 2,
    invulnerable: 0, fireTimer: 0,
  };

  // Pre-allocated pools: slots are reused by flipping `active`, never created
  // or destroyed while the game runs.
  const bullets = [];
  for (let i = 0; i < POOL.bullets; i += 1) {
    bullets.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  }
  const enemies = [];
  for (let i = 0; i < POOL.enemies; i += 1) {
    enemies.push({ active: false, kind: KIND_DRIFTER, x: 0, y: 0, vx: 0, vy: 0, hp: 1, radius: 16, wobble: 0, wobbleSpeed: 2 });
  }
  const cores = [];
  for (let i = 0; i < POOL.cores; i += 1) {
    cores.push({ active: false, x: 0, y: 0, vx: 0, vy: 0 });
  }
  const particles = [];
  for (let i = 0; i < POOL.particles; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, color: '#ffffff', size: 3 });
  }
  const pops = [];
  for (let i = 0; i < POOL.pops; i += 1) {
    pops.push({ active: false, x: 0, y: 0, text: '', life: 0, color: '#ffffff' });
  }

  const state = {
    player, bullets, enemies, cores, particles, pops,
    score: 0, lives: LIVES, wave: 1, combo: 1, comboTimer: 0,
    toSpawn: 0, spawnTimer: 0, bannerTimer: 0, bannerText: '',
    shake: 0, elapsed: 0, kills: 0, shotsFired: 0,
  };

  // First free slot in a pool, or null when the pool is exhausted.
  function take(pool) {
    for (let i = 0; i < pool.length; i += 1) {
      if (!pool[i].active) return pool[i];
    }
    return null;
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const p = take(particles);
      if (p === null) return;
      const angle = randomAngle(random);
      const v = speed * (0.4 + random() * 0.8);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * v;
      p.vy = Math.sin(angle) * v;
      p.maxLife = 0.4 + random() * 0.4;
      p.life = p.maxLife;
      p.color = color;
      p.size = 2 + random() * 3;
    }
  }

  function popText(x, y, text, color) {
    const pop = take(pops);
    if (pop === null) return;
    pop.active = true;
    pop.x = x;
    pop.y = y;
    pop.text = text;
    pop.life = 0.9;
    pop.color = color;
  }

  function quotaFor(wave) {
    return WAVE.baseQuota + WAVE.quotaPerWave * (wave - 1);
  }

  function intervalForWave() {
    return Math.max(WAVE.minInterval, WAVE.spawnInterval * WAVE.intervalScale ** (state.wave - 1));
  }

  // Later waves mix in more darts and bulks; drifters always fill the rest.
  function pickKind() {
    const roll = random();
    const dartChance = Math.min(0.35, 0.08 + state.wave * 0.03);
    const bulkChance = Math.min(0.2, 0.03 + state.wave * 0.015);
    if (roll < bulkChance) return KIND_BULK;
    if (roll < bulkChance + dartChance) return KIND_DART;
    return KIND_DRIFTER;
  }

  function spawnEnemy(kind) {
    const enemy = take(enemies);
    if (enemy === null) return;
    const def = KIND_DEFS[kind];
    const edge = Math.floor(random() * 4);
    const margin = 40;
    if (edge === 0) { enemy.x = random() * FIELD.width; enemy.y = -margin; }
    else if (edge === 1) { enemy.x = FIELD.width + margin; enemy.y = random() * FIELD.height; }
    else if (edge === 2) { enemy.x = random() * FIELD.width; enemy.y = FIELD.height + margin; }
    else { enemy.x = -margin; enemy.y = random() * FIELD.height; }
    enemy.active = true;
    enemy.kind = kind;
    enemy.hp = def.hp;
    enemy.radius = def.radius;
    enemy.wobble = randomAngle(random);
    enemy.wobbleSpeed = 1.5 + random() * 2;
    enemy.vx = 0;
    enemy.vy = 0;
  }

  function dropCore(x, y) {
    const core = take(cores);
    if (core === null) return;
    const angle = randomAngle(random);
    core.active = true;
    core.x = x;
    core.y = y;
    core.vx = Math.cos(angle) * CORE.drift;
    core.vy = Math.sin(angle) * CORE.drift;
  }

  function fireBullet() {
    const bullet = take(bullets);
    if (bullet === null) return;
    bullet.active = true;
    bullet.x = player.x + Math.cos(player.angle) * (PLAYER.radius + 6);
    bullet.y = player.y + Math.sin(player.angle) * (PLAYER.radius + 6);
    bullet.vx = Math.cos(player.angle) * BULLET.speed;
    bullet.vy = Math.sin(player.angle) * BULLET.speed;
    bullet.life = BULLET.life;
    state.shotsFired += 1;
  }

  function killEnemy(enemy, award) {
    const def = KIND_DEFS[enemy.kind];
    enemy.active = false;
    state.kills += 1;
    if (award) {
      const gained = def.points * state.combo;
      state.score += gained;
      popText(enemy.x, enemy.y, `+${gained}`, '#ffd166');
      state.combo = Math.min(COMBO.max, state.combo + 1);
      state.comboTimer = COMBO.windowSeconds;
      if (random() < CORE.dropChance) dropCore(enemy.x, enemy.y);
    }
    burst(enemy.x, enemy.y, def.color, enemy.kind === KIND_BULK ? 26 : 14, 240);
  }

  function startWave(wave) {
    state.wave = wave;
    state.toSpawn = quotaFor(wave);
    state.spawnTimer = 0.6;
    state.bannerText = `WAVE ${wave}`;
    state.bannerTimer = WAVE.bannerSeconds;
  }

  function reset() {
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2;
    player.kx = 0;
    player.ky = 0;
    player.angle = -Math.PI / 2;
    player.invulnerable = 0;
    player.fireTimer = 0;
    for (const pool of [bullets, enemies, cores, particles, pops]) {
      for (const item of pool) item.active = false;
    }
    state.score = 0;
    state.lives = LIVES;
    state.wave = 1;
    state.combo = 1;
    state.comboTimer = 0;
    state.shake = 0;
    state.elapsed = 0;
    state.kills = 0;
    state.shotsFired = 0;
    startWave(1);
  }

  /**
   * Advance one fixed tick. `steer` is {x, y} of -1/0/1, `aim` is the pointer
   * position, `firing` is whether the trigger is held. When `harmless` is set
   * (the title screen's backdrop) enemies drift in but nothing fires, nothing
   * collides and nothing scores.
   */
  function step(dt, steer, aim, firing, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt / SHAKE.decaySeconds);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 1;
    }

    // Ship: move with steering plus decaying knockback, stay inside the
    // field, and always face the aim point.
    const steerLen = Math.hypot(steer.x, steer.y) || 1;
    const mx = (steer.x / steerLen) * PLAYER.speed;
    const my = (steer.y / steerLen) * PLAYER.speed;
    player.x += (mx + player.kx) * dt;
    player.y += (my + player.ky) * dt;
    player.kx *= Math.max(0, 1 - dt * 6);
    player.ky *= Math.max(0, 1 - dt * 6);
    player.x = Math.min(FIELD.width - PLAYER.radius, Math.max(PLAYER.radius, player.x));
    player.y = Math.min(FIELD.height - PLAYER.radius, Math.max(PLAYER.radius, player.y));
    player.angle = Math.atan2(aim.y - player.y, aim.x - player.x);
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);

    // Fire while the trigger is held, once per cooldown.
    player.fireTimer -= dt;
    if (!harmless && firing && player.fireTimer <= 0) {
      fireBullet();
      player.fireTimer += PLAYER.fireCooldown;
    }

    // Spawning: the wave keeps trickling enemies in until its quota runs out.
    if (!harmless && state.toSpawn > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnEnemy(pickKind());
        state.toSpawn -= 1;
        state.spawnTimer += intervalForWave();
      }
    }
    if (harmless) {
      state.spawnTimer -= dt;
      let drifters = 0;
      for (const enemy of enemies) if (enemy.active) drifters += 1;
      if (state.spawnTimer <= 0 && drifters < 7) {
        spawnEnemy(KIND_DRIFTER);
        state.spawnTimer += 1.2;
      }
    }

    // Bullets: fly, expire, and kill whatever they touch.
    for (let i = 0; i < bullets.length; i += 1) {
      const bullet = bullets[i];
      if (!bullet.active) continue;
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;
      if (bullet.life <= 0 || bullet.x < -20 || bullet.x > FIELD.width + 20 || bullet.y < -20 || bullet.y > FIELD.height + 20) {
        bullet.active = false;
        continue;
      }
      for (let e = 0; e < enemies.length; e += 1) {
        const enemy = enemies[e];
        if (!enemy.active) continue;
        const reach = BULLET.radius + enemy.radius;
        if (dist2(bullet.x, bullet.y, enemy.x, enemy.y) > reach * reach) continue;
        bullet.active = false;
        enemy.hp -= BULLET.damage;
        if (enemy.hp <= 0) {
          killEnemy(enemy, !harmless);
          if (!harmless) events |= EVENT_KILL;
        } else {
          burst(bullet.x, bullet.y, '#ffffff', 4, 120);
        }
        break;
      }
    }

    // Enemies: hunt the ship with a sinusoidal wobble on their heading.
    const speedBonus = Math.min(WAVE.maxSpeedBonus, WAVE.speedPerWave * (state.wave - 1));
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (!enemy.active) continue;
      const def = KIND_DEFS[enemy.kind];
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const len = Math.hypot(dx, dy) || 1;
      const wobble = Math.sin(state.elapsed * enemy.wobbleSpeed + enemy.wobble) * 0.35;
      const cos = Math.cos(wobble);
      const sin = Math.sin(wobble);
      const speed = def.speed + speedBonus;
      enemy.vx = ((dx / len) * cos - (dy / len) * sin) * speed;
      enemy.vy = ((dx / len) * sin + (dy / len) * cos) * speed;
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
      if (harmless) continue;
      const reach = PLAYER.radius + enemy.radius - 4;
      if (dist2(enemy.x, enemy.y, player.x, player.y) > reach * reach) continue;
      if (player.invulnerable > 0) {
        // Ramming while invulnerable just clears the enemy, no score, no hit.
        killEnemy(enemy, false);
        continue;
      }
      killEnemy(enemy, false);
      state.lives -= 1;
      state.combo = 1;
      state.comboTimer = 0;
      state.shake = 1;
      player.invulnerable = PLAYER.invulnerable;
      const knockLen = Math.hypot(enemy.vx, enemy.vy) || 1;
      player.kx = (enemy.vx / knockLen) * -PLAYER.knockback;
      player.ky = (enemy.vy / knockLen) * -PLAYER.knockback;
      burst(player.x, player.y, '#ff4d6d', 30, 320);
      events |= EVENT_HIT;
      if (state.lives === 0) {
        events |= EVENT_OVER;
        return events;
      }
    }

    // Cores: drift, get magnetised toward the ship when close, pay on pickup.
    for (let i = 0; i < cores.length; i += 1) {
      const core = cores[i];
      if (!core.active) continue;
      const dx = player.x - core.x;
      const dy = player.y - core.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < CORE.magnetRadius * CORE.magnetRadius) {
        const dist = Math.sqrt(d2) || 1;
        const pull = 420 * (1 - dist / CORE.magnetRadius) + 120;
        core.vx += (dx / dist) * pull * dt * 4;
        core.vy += (dy / dist) * pull * dt * 4;
      }
      core.x += core.vx * dt;
      core.y += core.vy * dt;
      core.vx *= Math.max(0, 1 - dt * 1.5);
      core.vy *= Math.max(0, 1 - dt * 1.5);
      if (harmless) continue;
      if (d2 < CORE.collectRadius * CORE.collectRadius) {
        core.active = false;
        state.score += CORE.points;
        popText(core.x, core.y, `+${CORE.points}`, '#57ff8a');
        burst(core.x, core.y, '#57ff8a', 10, 160);
        events |= EVENT_CORE;
      }
    }

    // Particles and score pops simply fade away.
    for (const p of particles) {
      if (!p.active) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.max(0, 1 - dt * 2.5);
      p.vy *= Math.max(0, 1 - dt * 2.5);
      p.life -= dt;
      if (p.life <= 0) p.active = false;
    }
    for (const pop of pops) {
      if (!pop.active) continue;
      pop.y -= 34 * dt;
      pop.life -= dt;
      if (pop.life <= 0) pop.active = false;
    }

    // Wave clear: quota spent, banner gone, nothing alive — pay the bonus
    // and open the next wave.
    if (!harmless && state.toSpawn === 0 && state.bannerTimer === 0) {
      let alive = false;
      for (const enemy of enemies) if (enemy.active) { alive = true; break; }
      if (!alive && state.lives > 0) {
        const bonus = WAVE.clearBonusPerWave * state.wave;
        state.score += bonus;
        popText(player.x, player.y - 40, `WAVE CLEAR +${bonus}`, '#ffd166');
        events |= EVENT_WAVE;
        startWave(Math.min(WAVE.max, state.wave + 1));
      }
    }

    return events;
  }

  reset();
  return { state, reset, step, startWave };
}
