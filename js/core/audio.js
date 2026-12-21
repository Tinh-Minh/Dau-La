// Lightweight procedural Web Audio API sound synthesizer (no external mp3 needed)

class AudioManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone(freq, endFreq, dur, type = 'sine', gain = 0.08, delay = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(dur, gain = 0.08, filterFreq = 800, delay = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  playAttack() { this._tone(240, 110, 0.1, 'triangle', 0.07); this._noise(0.07, 0.04, 1400); }
  playFireball() { this._tone(520, 180, 0.18, 'sawtooth', 0.06); this._noise(0.14, 0.05, 1100); }
  playSkill() { this._tone(340, 680, 0.16, 'triangle', 0.08); this._tone(510, 880, 0.22, 'sine', 0.06, 0.05); }
  playHeal() { this._tone(440, 660, 0.18, 'sine', 0.07); this._tone(660, 880, 0.24, 'sine', 0.06, 0.08); }
  playDash() { this._noise(0.12, 0.06, 1800); this._tone(300, 140, 0.1, 'sine', 0.04); }
  playHit() { this._tone(160, 70, 0.09, 'square', 0.05); }
  playPickup() { this._tone(620, 920, 0.09, 'sine', 0.06); this._tone(880, 1180, 0.12, 'sine', 0.05, 0.06); }
  playRingAbsorb() { this._tone(260, 520, 0.35, 'triangle', 0.08); this._tone(390, 780, 0.4, 'sine', 0.07, 0.12); this._tone(520, 1040, 0.5, 'sine', 0.07, 0.24); }
  playThunder() { this._noise(0.45, 0.14, 650); this._tone(110, 38, 0.42, 'sawtooth', 0.09); }
  playBreakthrough() { [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this._tone(f, f * 1.02, 0.28, 'triangle', 0.08, i * 0.08)); }
  playTeleport() { this._tone(220, 1100, 0.38, 'sine', 0.08); this._tone(440, 1400, 0.32, 'triangle', 0.06, 0.08); this._noise(0.25, 0.05, 2200, 0.05); }
  playVeinCapture() { [330, 440, 554.37, 659.25, 880].forEach((f, i) => this._tone(f, f * 1.01, 0.3, 'sine', 0.07, i * 0.07)); }
  playUI() { this._tone(520, 620, 0.05, 'sine', 0.04); }
  playForgeStrike() {
    this._tone(920, 420, 0.14, 'triangle', 0.09);
    this._tone(1680, 1120, 0.18, 'sine', 0.06, 0.01);
    this._noise(0.08, 0.07, 2400);
  }
  playForgeSuccess() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      this._tone(f, f * 1.015, 0.34, 'triangle', 0.085, i * 0.075)
    );
  }
  playForgeFail() {
    this._noise(0.28, 0.11, 520);
    this._tone(210, 72, 0.32, 'sawtooth', 0.08);
    this._tone(145, 58, 0.28, 'square', 0.05, 0.08);
  }
  playAlchemyFlame() {
    this._noise(0.16, 0.05, 950);
    this._tone(280, 420, 0.14, 'sine', 0.05);
  }
}

export const audio = new AudioManager();
