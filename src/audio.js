const TIMBRES = {
  copper: { pitch: 520, step: 14, partials: [1, 2.01, 2.72, 4.11], weights: [1, 0.28, 0.09, 0.03], attack: 0.007, decay: 3.4, wave: 'sine' },
  silver: { pitch: 900, step: 28, partials: [1, 2.36, 3.91, 5.63], weights: [1, 0.6, 0.3, 0.14], attack: 0.008, decay: 1.75, wave: 'sine' },
  glass: { pitch: 1190, step: 20, partials: [1, 2.76, 5.4, 8.1], weights: [1, 0.2, 0.08, 0.03], attack: 0.004, decay: 2.4, wave: 'sine' },
  aluminum: { pitch: 1040, step: 22, partials: [1, 2.17, 3.74, 5.43], weights: [1, 0.46, 0.2, 0.08], attack: 0.003, decay: 1.1, wave: 'sine' },
  crystal: { pitch: 690, step: 15, partials: [1, 1.51, 2.48, 4.13], weights: [1, 0.24, 0.12, 0.04], attack: 0.005, decay: 4.2, wave: 'sine' },
};

export class ChimeAudio {
  constructor() {
    this.context = null;
    this.enabled = false;
    this.timbre = 'copper';
    this.lastHits = new Map();
  }

  async unlock() {
    if (!this.context) {
      this.context = new AudioContext({ latencyHint: 'interactive' });
      this.master = this.context.createGain();
      this.master.gain.value = 0.56;
      this.master.connect(this.context.destination);
    }
    await this.context.resume();
  }

  async toggle() {
    if (this.enabled) {
      this.enabled = false;
      return false;
    }
    await this.unlock();
    this.enabled = true;
    return true;
  }

  setTimbre(name) {
    if (TIMBRES[name]) this.timbre = name;
  }

  strike(index, intensity, pairKey) {
    if (!this.enabled || !this.context || intensity < 0.1) return;
    const now = this.context.currentTime;
    if (now - (this.lastHits.get(pairKey) ?? -1) < 0.06) return;
    this.lastHits.set(pairKey, now);

    const voice = TIMBRES[this.timbre];
    const pitch = voice.pitch - index * voice.step;
    const strength = Math.min(Math.max(intensity, 0.12), 1);
    const output = this.context.createGain();
    output.gain.setValueAtTime(0.0001, now);
    output.gain.exponentialRampToValueAtTime(0.075 * strength, now + voice.attack);
    output.gain.exponentialRampToValueAtTime(0.0001, now + voice.decay);
    output.connect(this.master);

    voice.partials.forEach((ratio, i) => {
      const oscillator = this.context.createOscillator();
      const partialGain = this.context.createGain();
      oscillator.type = voice.wave;
      oscillator.frequency.setValueAtTime(pitch * ratio, now);
      partialGain.gain.value = voice.weights[i];
      oscillator.connect(partialGain).connect(output);
      oscillator.start(now);
      oscillator.stop(now + voice.decay + 0.03);
      oscillator.onended = () => {
        oscillator.disconnect();
        partialGain.disconnect();
        output.disconnect();
      };
    });
  }
}
