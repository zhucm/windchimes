import test from 'node:test';
import assert from 'node:assert/strict';
import { ChimeAudio } from '../src/audio.js';

test('audio stays off until enabled, then supports mute and debounces each pair', async () => {
  const originalAudioContext = globalThis.AudioContext;
  const starts = [];
  globalThis.AudioContext = class {
    constructor(options) {
      assert.equal(options.latencyHint, 'interactive');
      this.currentTime = 10;
      this.destination = {};
    }
    createGain() {
      return {
        gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() { return this; },
        disconnect() {},
      };
    }
    createOscillator() {
      return {
        frequency: { setValueAtTime() {} },
        connect() { return this; },
        start() { starts.push(this); },
        stop() {},
        disconnect() {},
      };
    }
    async resume() {}
  };

  try {
    const audio = new ChimeAudio();
    assert.equal(audio.enabled, false);
    assert.equal(audio.context, null);
    audio.strike(0, 0.12, '0-1');
    assert.equal(starts.length, 0);
    assert.equal(await audio.toggle(), true);
    assert.equal(audio.master.gain.value, 0.56);
    audio.strike(0, 0.12, '0-1');
    audio.strike(2, 0.12, '2-3');
    assert.equal(starts.length, 8);
    audio.strike(0, 0.12, '0-1');
    assert.equal(starts.length, 8);
    audio.context.currentTime += 0.07;
    audio.strike(0, 0.12, '0-1');
    assert.equal(starts.length, 12);
    assert.equal(await audio.toggle(), false);
    audio.strike(4, 0.12, '4-5');
    assert.equal(starts.length, 12);
    assert.equal(await audio.toggle(), true);
    audio.strike(4, 0.12, '4-5');
    assert.equal(starts.length, 16);
  } finally {
    globalThis.AudioContext = originalAudioContext;
  }
});
