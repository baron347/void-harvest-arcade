// One seeded source of randomness for the whole game. mulberry32 is tiny
// and fast, and a fixed seed replays the exact same game: same spawns, same
// order, same drops — which is what keeps scripted captures deterministic.
// Every random choice in gameplay must draw from here, never from Math.random.

/** Build a generator that yields numbers in [0, 1) from a 32-bit `seed`. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A uniformly random direction, in radians, from the same stream. */
export function randomAngle(random) {
  return random() * Math.PI * 2;
}
