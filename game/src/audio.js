// Synthesised sound effects for Void Harvest — no audio files at all.
//
// Every sound is one oscillator run through a gain envelope: a short
// pitch slide for a shot, a falling sawtooth for a kill, a rising sine
// for a core pickup, and so on. The AudioContext is only created after
// the first user gesture (browsers refuse audio before one), and any
// failure anywhere in here is swallowed silently — the game must never
// depend on sound working.

export function createAudio() {
  let context = null;

  // Lazily create the context on first use; returns null when audio is
  // unavailable instead of throwing.
  function audioContext() {
    if (context !== null) return context;
    try {
      const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContextClass) return null;
      context = new AudioContextClass();
    } catch {
      return null;
    }
    return context;
  }

  // One envelope-shaped tone. `slideTo` (optional) bends the pitch down
  // or up across the tone's life; `volume` is the starting gain, which
  // decays to near-silence by the end.
  function tone(frequency, duration, type, volume, slideTo) {
    const ac = audioContext();
    if (ac === null || ac.state === 'suspended') return;
    try {
      const oscillator = ac.createOscillator();
      const gain = ac.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, ac.currentTime);
      if (slideTo !== undefined) {
        oscillator.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + duration);
      }
      gain.gain.setValueAtTime(volume, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(ac.destination);
      oscillator.start();
      oscillator.stop(ac.currentTime + duration);
    } catch {
      // Sound is garnish: a failed tone never stops the game.
    }
  }

  return {
    // Call from the first gesture so later tones are allowed to sound.
    unlock() {
      const ac = audioContext();
      if (ac !== null && ac.state === 'suspended') ac.resume().catch(() => {});
    },
    // Sharp falling blip for a shot.
    shoot() {
      tone(880, 0.07, 'square', 0.05, 440);
    },
    // Low sawtooth dive for an enemy destroyed.
    kill() {
      tone(220, 0.16, 'sawtooth', 0.08, 60);
    },
    // Bright rising sine for a core collected.
    core() {
      tone(660, 0.12, 'sine', 0.09, 1320);
    },
    // Heavy low thud for the ship taking a hit.
    hit() {
      tone(160, 0.3, 'sawtooth', 0.12, 40);
    },
    // Two-note rising chime for a new wave.
    wave() {
      tone(523, 0.12, 'triangle', 0.09);
      tone(784, 0.18, 'triangle', 0.09);
    },
    // Long falling triangle for game over.
    over() {
      tone(392, 0.4, 'triangle', 0.1, 98);
    },
  };
}
