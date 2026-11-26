// Shared across the bladencode fencing apps. Runs from the consuming app via
// its `app/shared/**/*.test.js` glob, like the other capture/ tests.
//
// This file deliberately declares no environment docblock: sound.js touches
// no DOM, only globalThis.AudioContext — which neither node nor happy-dom
// provides, so the real API is not available to run against in any
// environment we have. The stub below is therefore not
// mocking-what-could-be-real; it is the only way to reach tone() at all.
// Everything it records is a value sound.js computed itself.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Records what sound.js asks the Web Audio API to do. `connect` returns its
// argument so the real chaining form — osc.connect(gain).connect(dest) —
// works unchanged.
function stubAudio() {
  const oscillators = [];
  const gains = [];
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: { role: 'destination' },
    resumeCount: 0,
    resume() { ctx.resumeCount += 1; ctx.state = 'running'; return Promise.resolve(); },
    createOscillator() {
      const osc = {
        type: null,
        frequency: { value: null },
        startedAt: null,
        stoppedAt: null,
        connect: target => target,
        start(at) { osc.startedAt = at; },
        stop(at) { osc.stoppedAt = at; },
      };
      oscillators.push(osc);
      return osc;
    },
    createGain() {
      const ramp = [];
      const node = {
        ramp,
        gain: {
          setValueAtTime: (v, at) => ramp.push({ kind: 'set', value: v, at }),
          exponentialRampToValueAtTime: (v, at) => ramp.push({ kind: 'ramp', value: v, at }),
        },
        connect: target => target,
      };
      gains.push(node);
      return node;
    },
  };
  let constructed = 0;
  class AudioContextStub {
    constructor() { constructed += 1; return ctx; }
  }
  return { ctx, oscillators, gains, AudioContextStub, built: () => constructed };
}

describe('sound', () => {
  let audio;
  let sound;

  beforeEach(async () => {
    audio = stubAudio();
    globalThis.AudioContext = audio.AudioContextStub;
    // sound.js caches its AudioContext in a module-level binding, so each
    // test needs a fresh module or the singleton leaks across tests.
    vi.resetModules();
    sound = await import('./sound.js');
  });

  afterEach(() => {
    delete globalThis.AudioContext;
    delete globalThis.webkitAudioContext;
    vi.useRealTimers();
  });

  describe('the cues are distinguishable without looking at the phone', () => {
    it('rises for the clock starting and falls for it stopping', () => {
      sound.playClockStart(1);
      sound.playClockStop(1);
      const [start, stop] = audio.oscillators;
      expect(start.frequency.value).toBeGreaterThan(stop.frequency.value);
    });

    it('puts the warning blip above both clock cues', () => {
      sound.playClockStart(1);
      sound.playClockStop(1);
      sound.playWarning(1);
      const [start, stop, warning] = audio.oscillators;
      expect(warning.frequency.value).toBeGreaterThan(start.frequency.value);
      expect(warning.frequency.value).toBeGreaterThan(stop.frequency.value);
    });

    it('makes the warning shorter than the clock cues it must not be mistaken for', () => {
      sound.playClockStop(1);
      sound.playWarning(1);
      const [stop, warning] = audio.oscillators;
      expect(warning.stoppedAt).toBeLessThan(stop.stoppedAt);
    });

    it('uses a square wave, for a tone that cuts through a noisy hall', () => {
      sound.playClockStart(1);
      expect(audio.oscillators[0].type).toBe('square');
    });
  });

  describe('volume', () => {
    it('plays nothing at all when the volume is zero', () => {
      sound.playClockStart(0);
      sound.playClockStop(0);
      sound.playWarning(0);
      expect(audio.oscillators).toHaveLength(0);
    });

    it('plays nothing for a negative volume', () => {
      sound.playWarning(-1);
      expect(audio.oscillators).toHaveLength(0);
    });

    it('scales the peak with the volume', () => {
      sound.playWarning(1);
      sound.playWarning(0.5);
      const peak = g => g.ramp.find(r => r.kind === 'ramp').value;
      expect(peak(audio.gains[0])).toBeGreaterThan(peak(audio.gains[1]));
    });

    it('clamps a volume above 1 rather than amplifying past the ceiling', () => {
      sound.playWarning(1);
      sound.playWarning(99);
      const peak = g => g.ramp.find(r => r.kind === 'ramp').value;
      expect(peak(audio.gains[1])).toBe(peak(audio.gains[0]));
    });

    it('never ramps to exactly zero, which exponentialRamp cannot represent', () => {
      sound.playClockStart(1);
      for (const step of audio.gains[0].ramp) {
        expect(step.value).toBeGreaterThan(0);
      }
    });

    it('ramps up and back down rather than switching, to avoid a click at each end', () => {
      sound.playClockStart(1);
      const { ramp } = audio.gains[0];
      expect(ramp.map(r => r.kind)).toEqual(['set', 'ramp', 'ramp']);
      // quiet -> peak -> quiet
      expect(ramp[1].value).toBeGreaterThan(ramp[0].value);
      expect(ramp[2].value).toBeLessThan(ramp[1].value);
    });
  });

  describe('end of period', () => {
    beforeEach(() => vi.useFakeTimers());

    it('sounds three separate blasts', () => {
      sound.playPeriodEnd(1);
      vi.advanceTimersByTime(3000);
      expect(audio.oscillators).toHaveLength(3);
    });

    // Every blast is scheduled, the first one at delay 0 — so none of them
    // sounds synchronously with the call, and each assertion below has to
    // advance the clock to reach it.
    it('spaces them out rather than firing them together', () => {
      sound.playPeriodEnd(1);
      vi.advanceTimersByTime(0);
      expect(audio.oscillators).toHaveLength(1);
      vi.advanceTimersByTime(520);
      expect(audio.oscillators).toHaveLength(2);
      vi.advanceTimersByTime(520);
      expect(audio.oscillators).toHaveLength(3);
    });

    it('is longer than every other cue, being the one a referee cannot miss', () => {
      sound.playWarning(1);
      sound.playPeriodEnd(1);
      vi.advanceTimersByTime(0);
      const [warning, blast] = audio.oscillators;
      expect(blast.stoppedAt).toBeGreaterThan(warning.stoppedAt);
    });

    it('takes a floor, so a low volume setting still carries across a hall', () => {
      sound.playWarning(0.1);
      sound.playPeriodEnd(0.1);
      vi.advanceTimersByTime(0);
      const peak = g => g.ramp.find(r => r.kind === 'ramp').value;
      expect(peak(audio.gains[1])).toBeGreaterThan(peak(audio.gains[0]));
    });

    // The floor above must not override an explicit mute. A referee who drags
    // the volume slider to zero has silenced the phone as deliberately as one
    // who flips the enable toggle, and three 420ms blasts at 60% is the single
    // loudest thing this app can do.
    it('stays silent when the volume is zero, like every other cue', () => {
      sound.playPeriodEnd(0);
      vi.advanceTimersByTime(3000);
      expect(audio.oscillators).toHaveLength(0);
    });
  });

  describe('the AudioContext', () => {
    it('is created once and reused across cues', () => {
      sound.playClockStart(1);
      sound.playClockStop(1);
      sound.playWarning(1);
      expect(audio.built()).toBe(1);
    });

    it('is resumed when suspended, since browsers start it locked', () => {
      audio.ctx.state = 'suspended';
      sound.playClockStart(1);
      expect(audio.ctx.resumeCount).toBe(1);
    });

    it('is not resumed when already running', () => {
      sound.playClockStart(1);
      expect(audio.ctx.resumeCount).toBe(0);
    });

    it('survives a resume that rejects, as it does outside a user gesture', () => {
      audio.ctx.state = 'suspended';
      audio.ctx.resume = () => Promise.reject(new Error('not allowed'));
      expect(() => sound.playClockStart(1)).not.toThrow();
    });

    it('falls back to the webkit-prefixed constructor', async () => {
      delete globalThis.AudioContext;
      const webkit = stubAudio();
      globalThis.webkitAudioContext = webkit.AudioContextStub;
      vi.resetModules();
      const fresh = await import('./sound.js');
      fresh.playClockStart(1);
      expect(webkit.oscillators).toHaveLength(1);
    });
  });

  describe('audio-less environments', () => {
    it('is silent and throws nothing when there is no AudioContext at all', async () => {
      delete globalThis.AudioContext;
      vi.resetModules();
      const fresh = await import('./sound.js');
      expect(() => {
        fresh.playClockStart(1);
        fresh.playClockStop(1);
        fresh.playWarning(1);
      }).not.toThrow();
    });

    it('is silent and throws nothing when the constructor itself fails', async () => {
      globalThis.AudioContext = class { constructor() { throw new Error('no audio device'); } };
      vi.resetModules();
      const fresh = await import('./sound.js');
      expect(() => fresh.playClockStart(1)).not.toThrow();
    });

    it('does not throw at end of period either', async () => {
      vi.useFakeTimers();
      delete globalThis.AudioContext;
      vi.resetModules();
      const fresh = await import('./sound.js');
      fresh.playPeriodEnd(1);
      expect(() => vi.advanceTimersByTime(3000)).not.toThrow();
    });
  });
});
