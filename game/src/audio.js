// Aurora Post sound: everything is synthesised with WebAudio, no audio files.
// A low propeller drone and filtered wind run while you fly; rings chime,
// near misses whoosh, and the delivery fanfare is a little major arpeggio.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
    this.master = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    this.startWind();
    return true;
  }

  startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 58;
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.value = 29;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.value = 0.0;
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();
    sub.start();
    // A slow putter: an LFO chopping the gain like a two-blade propeller.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 23;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();
    this.engine = { osc, sub, filter, gain, lfo };
  }

  startWind() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.82 + white * 0.18; // brown-ish, soft
      data[i] = last * 2.4;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 640;
    filter.Q.value = 0.55;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    this.wind = { src, filter, gain };
  }

  // Called every frame with the plane's speed (0..1 of max) and throttle.
  update(speed01, flying) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 46 + speed01 * 44 : 0;
    this.engine.osc.frequency.setTargetAtTime(rpm, t, 0.12);
    this.engine.sub.frequency.setTargetAtTime(rpm / 2, t, 0.12);
    this.engine.lfo.frequency.setTargetAtTime(14 + speed01 * 22, t, 0.12);
    this.engine.filter.frequency.setTargetAtTime(240 + speed01 * 520, t, 0.15);
    this.engine.gain.gain.setTargetAtTime(flying ? 0.045 + speed01 * 0.03 : 0, t, 0.2);
    this.wind.gain.gain.setTargetAtTime(flying ? 0.012 + speed01 * speed01 * 0.075 : 0, t, 0.25);
    this.wind.filter.frequency.setTargetAtTime(420 + speed01 * 900, t, 0.2);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, when = 0, glideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  ring(perfect) {
    // A bright two-note chime; a bullseye adds a sparkle on top.
    this.tone(880, 0.5, 'sine', 0.18);
    this.tone(1318.5, 0.65, 'sine', 0.15, 0.07);
    if (perfect) {
      this.tone(1760, 0.8, 'sine', 0.13, 0.15);
      this.tone(2349, 0.9, 'sine', 0.08, 0.24);
    }
  }

  miss() {
    this.tone(392, 0.35, 'triangle', 0.1, 0, 311);
  }

  thud() {
    this.tone(72, 0.4, 'sine', 0.32, 0, 38);
    this.tone(118, 0.25, 'triangle', 0.16, 0, 60);
  }

  scrape() {
    this.tone(210, 0.28, 'sawtooth', 0.05, 0, 90);
  }

  click() {
    this.tone(660, 0.08, 'triangle', 0.08);
  }

  fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((n, i) => this.tone(n, 0.55, 'triangle', 0.16, i * 0.13));
    this.tone(1318.5, 1.1, 'sine', 0.12, notes.length * 0.13);
  }

  sadTrombone() {
    [392, 370, 349, 311].forEach((n, i) =>
      this.tone(n, 0.42, 'sawtooth', 0.05, i * 0.3, n * 0.94));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }
}
