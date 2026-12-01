// Screenshot scenes for ?shot=start|play|wave|end.
//
// Each scene starts from a fresh world and plays the real rules forward,
// steered by a small autopilot, so the captured frame is a genuine moment
// of play — and the same seed always produces the same frame, because the
// only randomness comes from the world's seeded RNG.
//
// The careful pilot aims at the nearest shard, fires at it, and keeps its
// distance; the reckless pilot used for the end scene charges straight at
// the nearest shard and never fires, so it burns through its ships the way
// a hurried player does.

import { FIELD, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

// How long each scene is allowed to play before the frame is taken.
const START_SECONDS = 4;
const PLAY_SECONDS = 45;
const WAVE_SECONDS = 70;
const END_LIMIT_SECONDS = 180;
const END_CHUNK_SECONDS = 30;
const END_MAX_SECONDS = 600;

// Distance, in pixels, the careful pilot keeps from the nearest shard.
const KEEP_AWAY = 150;

function nearestActive(list, state) {
  let found = null;
  let foundDistance = Infinity;
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item.active) continue;
    const dx = item.x - state.player.x;
    const dy = item.y - state.player.y;
    const distance = dx * dx + dy * dy;
    if (distance < foundDistance) {
      foundDistance = distance;
      found = item;
    }
  }
  return found;
}

// One autopilot decision: {steer, aim, firing}. Reckless mode charges the
// nearest shard and never fires; careful mode flees anything too close,
// chases cores when one is near, and fires at the nearest shard.
function autopilot(state, reckless) {
  const player = state.player;
  const enemy = nearestActive(state.enemies, state);
  if (reckless) {
    if (enemy === null) {
      return { steer: { x: 0, y: 0 }, aim: { x: player.x, y: player.y - 10 }, firing: false };
    }
    const dx = enemy.x - player.x;
    const dy = enemy.y - player.y;
    const length = Math.hypot(dx, dy) || 1;
    return { steer: { x: dx / length, y: dy / length }, aim: { x: enemy.x, y: enemy.y }, firing: false };
  }

  let targetX = FIELD.width / 2;
  let targetY = FIELD.height / 2;
  let firing = false;
  let aim = { x: player.x, y: player.y - 10 };
  if (enemy !== null) {
    const dx = enemy.x - player.x;
    const dy = enemy.y - player.y;
    const distance = Math.hypot(dx, dy);
    aim = { x: enemy.x, y: enemy.y };
    firing = true;
    if (distance < KEEP_AWAY) {
      // Too close: steer away from the shard.
      targetX = player.x - dx;
      targetY = player.y - dy;
    } else {
      // Close in a little so shots land, or drift toward a nearby core.
      const core = nearestActive(state.cores, state);
      if (core !== null) {
        targetX = core.x;
        targetY = core.y;
      } else {
        targetX = player.x + dx * 0.4;
        targetY = player.y + dy * 0.4;
      }
    }
  }
  const tx = targetX - player.x;
  const ty = targetY - player.y;
  const length = Math.hypot(tx, ty) || 1;
  const steer = length < 12 ? { x: 0, y: 0 } : { x: tx / length, y: ty / length };
  return { steer, aim, firing };
}

// Advance the world for `seconds` under the autopilot. Returns true when
// the game ended during the run.
function runFor(world, seconds, reckless, allowFire = true) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const move = autopilot(world.state, reckless);
    if (world.step(STEP, move.steer, move.aim, allowFire && move.firing, false) & EVENT_OVER) return true;
  }
  return world.state.lives === 0;
}

function activeEnemyCount(state) {
  let count = 0;
  for (let i = 0; i < state.enemies.length; i += 1) {
    if (state.enemies[i].active) count += 1;
  }
  return count;
}

// Play in short chunks until `ready(state)` holds or `capSeconds` pass, so
// the frame is caught mid-wave with the field busy — never right at a wave
// boundary where the field has just been cleared. Deterministic: the
// predicate only reads world state.
function runUntil(world, ready, capSeconds, reckless) {
  const chunk = 0.25;
  let spent = 0;
  while (spent < capSeconds) {
    if (runFor(world, chunk, reckless)) return true;
    spent += chunk;
    if (ready(world.state)) return false;
  }
  return world.state.lives === 0;
}

// Put `world` into the named scene (start, play, wave or end; anything
// else falls back to start) and return the screen to draw and the best
// score to show with it.
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'wave' && name !== 'end') {
    // Title: let the harmless backdrop drift for a few seconds, then show
    // the title over it.
    for (let i = 0; i < START_SECONDS / STEP; i += 1) {
      world.step(STEP, { x: 0, y: 0 }, { x: world.state.player.x, y: world.state.player.y - 10 }, false, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    runUntil(world, (state) => state.wave >= 3 && state.bannerTimer === 0 && activeEnemyCount(state) >= 5, PLAY_SECONDS, false);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'wave') {
    runUntil(world, (state) => state.wave >= 4 && state.bannerTimer === 0 && activeEnemyCount(state) >= 6, WAVE_SECONDS, false);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  // End: first the careful pilot banks a real score, then the reckless one
  // charges in until the ships run out — so the game-over screen shows a
  // final score a real game actually earned.
  runFor(world, 12, false);
  let over = false;
  let spent = 0;
  while (!over && spent < END_MAX_SECONDS) {
    over = runFor(world, Math.min(END_CHUNK_SECONDS, END_LIMIT_SECONDS), true);
    spent += END_CHUNK_SECONDS;
  }
  return { screen: SCREEN_OVER, best: world.state.score };
}
