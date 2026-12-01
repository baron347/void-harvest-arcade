// Void Harvest — entry point and main loop.
//
// One loop drives everything: input is sampled once per frame, the world
// advances in fixed 1/60 s steps (an accumulator gathers the elapsed time,
// capped so a stalled frame is never replayed in full), and the renderer
// paints the current state. Four screens: title, play, paused, game over.
//
// URL knobs: ?seed=N pins the spawn pattern (otherwise a random seed is
// picked), ?shot=start|play|wave|end stages a screenshot scene instead of
// the live loop and raises window.__shotReady after painting it twice.
// window.__voidHarvest exposes the live world state for playtesting.

import { BEST_KEY, LIVES, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CORE, EVENT_HIT, EVENT_KILL, EVENT_OVER, EVENT_WAVE } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

// A frame longer than this is treated as a stall (e.g. a hidden tab) and
// dropped instead of simulated step by step.
const MAX_FRAME = 0.25;

const query = new URLSearchParams(window.location.search);
const shotName = query.get('shot');
const seedText = query.get('seed') ?? '';
const parsedSeed = Number.parseInt(seedText, 10);
const seed = Number.isInteger(parsedSeed) ? parsedSeed : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

let screen = SCREEN_TITLE;
let best = loadBest();

// Playtesting handle, available on both the live and the shot path.
window.__voidHarvest = {
  state: world.state,
  get screen() {
    return screen;
  },
  get best() {
    return best;
  },
};

function loadBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function storeBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage may be unavailable (private window): the best score then
    // only survives for this visit.
  }
}

// Screenshot path: stage the scene, paint it twice, then signal readiness.
function runShot(name) {
  const scene = stageShot(name, world);
  let paints = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    paints += 1;
    if (paints < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let accumulator = 0;
  let last = performance.now();

  // Screen changes and hits are announced in text so a screen reader (and
  // anyone reading the page) can follow the game.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce(`Playing. ${LIVES} lives. Wave 1.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      storeBest(best);
    }
    audio.over();
    announce(`Game over. Final score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function stepWorld() {
    if (screen === SCREEN_TITLE) {
      // The title screen is a live backdrop: the world drifts harmlessly
      // behind the title, with the ship aimed slightly upward.
      world.step(STEP, { x: 0, y: 0 }, { x: world.state.player.x, y: world.state.player.y - 10 }, false, true);
      return;
    }
    const events = world.step(STEP, input.steer(), input.aimPoint(), input.isFiring(), false);
    if (events & EVENT_KILL) audio.kill();
    if (events & EVENT_CORE) audio.core();
    if (events & EVENT_WAVE) audio.wave();
    if (events & EVENT_HIT) {
      audio.hit();
      announce(world.state.lives === 1 ? 'Hit. 1 ship left.' : `Hit. ${world.state.lives} ships left.`);
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        stepWorld();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Hiding the tab pauses a running game instead of letting shards close
  // in while nobody is watching.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Void Harvest. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shotName) runShot(shotName);
else runGame();
