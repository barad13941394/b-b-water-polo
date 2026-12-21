/**
 * Procedural Web Audio synthesizer for B&B WATERPOLO (zero external audio files / zero 404s):
 *   - Dual-pea water polo referee whistle with authentic trill modulation
 *   - Soft indoor natatorium water & crowd ambience loops
 *   - Water splash & kick bursts synced with kickoff, pickups, shots, and deflections
 *
 * Gracefully handles autoplay restrictions and headless/unavailable AudioContext.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambienceRunning = false;

  private enabled = true;
  private volume = 0.7;
  private lastSplashTime = -10;
  private crowdIntensity = 0.25;
  private isPaused = false;

  public applySettings(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.min(1, Math.max(0, volume));
    this.updateMasterGain();
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.updateMasterGain();
  }

  public setCrowdIntensity(level: number): void {
    this.crowdIntensity = Math.min(1, Math.max(0, level));
    if (this.ambienceGain && this.ctx) {
      const target = this.enabled && !this.isPaused ? 0.14 + this.crowdIntensity * 0.16 : 0;
      this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.35);
    }
  }

  private updateMasterGain(): void {
    if (!this.masterGain || !this.ctx) return;
    const target = this.enabled && !this.isPaused ? this.volume : 0;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    if (this.ambienceGain) {
      const ambTarget = this.enabled && !this.isPaused ? 0.14 + this.crowdIntensity * 0.16 : 0;
      this.ambienceGain.gain.setTargetAtTime(ambTarget, this.ctx.currentTime, 0.25);
    }
  }

  /**
   * Initializes or resumes AudioContext on user gesture (e.g., PLAY click).
   */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled && !this.isPaused ? this.volume : 0;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.5);
        this.startAmbienceLoops();
      } catch {
        this.ctx = null;
        return;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Ignore browser autoplay rejection until next gesture
      });
    }
    this.updateMasterGain();
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Soft pink-ish noise approximation for natural water & crowd texture
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.14) * 0.9;
    }
    return buffer;
  }

  private startAmbienceLoops(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.ambienceRunning) return;
    this.ambienceRunning = true;

    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.gain.value = this.enabled ? 0.14 + this.crowdIntensity * 0.16 : 0;
    this.ambienceGain.connect(this.masterGain);

    // 1. Soft poolside water lapping murmur
    const waterSrc = this.ctx.createBufferSource();
    waterSrc.buffer = this.noiseBuffer;
    waterSrc.loop = true;

    const waterFilter = this.ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 380;
    waterFilter.Q.value = 0.9;

    const waterGain = this.ctx.createGain();
    waterGain.gain.value = 0.55;

    waterSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(this.ambienceGain);
    waterSrc.start();

    // 2. Distant indoor arena crowd ambience
    const crowdSrc = this.ctx.createBufferSource();
    crowdSrc.buffer = this.noiseBuffer;
    crowdSrc.loop = true;

    const crowdFilter = this.ctx.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.value = 720;
    crowdFilter.Q.value = 0.55;

    const crowdGain = this.ctx.createGain();
    crowdGain.gain.value = 0.38;

    crowdSrc.connect(crowdFilter);
    crowdFilter.connect(crowdGain);
    crowdGain.connect(this.ambienceGain);
    crowdSrc.start();
  }

  /**
   * Authentic water polo referee pea whistle blast (~0.85s) with trill modulation & airy breath.
   */
  public playWhistle(duration = 0.85): void {
    if (!this.enabled || this.isPaused) return;
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(0.32, now + 0.032);
    out.gain.setValueAtTime(0.3, now + duration - 0.14);
    out.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    out.connect(this.masterGain);

    // Dual slightly detuned carrier tones create classic piercing sports whistle body
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(2660, now);
    osc1.frequency.linearRampToValueAtTime(2740, now + 0.06);
    osc1.frequency.linearRampToValueAtTime(2690, now + duration);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(2835, now);
    osc2.frequency.linearRampToValueAtTime(2910, now + 0.06);
    osc2.frequency.linearRampToValueAtTime(2865, now + duration);

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.32;

    // Pea trill LFO (~36 Hz amplitude & pitch wobble)
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 36;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 82;
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);
    lfoGain.connect(osc2.frequency);

    const trillAmp = this.ctx.createGain();
    trillAmp.gain.value = 0.85;
    const lfoAmpGain = this.ctx.createGain();
    lfoAmpGain.gain.value = 0.18;
    lfo.connect(lfoAmpGain);
    lfoAmpGain.connect(trillAmp.gain);

    osc1.connect(trillAmp);
    osc2.connect(osc2Gain);
    osc2Gain.connect(trillAmp);
    trillAmp.connect(out);

    // Subtle airy breath hiss through narrow high bandpass
    if (this.noiseBuffer) {
      const hiss = this.ctx.createBufferSource();
      hiss.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200;
      bp.Q.value = 2.8;
      const hissGain = this.ctx.createGain();
      hissGain.gain.value = 0.16;
      hiss.connect(bp);
      bp.connect(hissGain);
      hissGain.connect(out);
      hiss.start(now);
      hiss.stop(now + duration + 0.02);
    }

    osc1.start(now);
    osc2.start(now);
    lfo.start(now);
    osc1.stop(now + duration + 0.04);
    osc2.stop(now + duration + 0.04);
    lfo.stop(now + duration + 0.04);
  }

  /**
   * Short realistic splash burst synced with kickoff sprint start, ball catches, and shots.
   */
  public playSplash(intensity = 0.5): void {
    if (!this.enabled || this.isPaused) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (now - this.lastSplashTime < 0.09) return;
    this.lastSplashTime = now;

    const amp = Math.min(1, Math.max(0.15, intensity));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950 + amp * 900, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.28 + amp * 0.18);
    filter.Q.value = 0.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18 * amp, now + 0.022);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32 + amp * 0.2);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 1.2, 0.55);
  }

  /**
   * Celebratory indoor championship crowd roar swell synced with a confirmed goal.
   */
  public playGoalCheer(duration = 2.6): void {
    if (!this.enabled || this.isPaused) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.linearRampToValueAtTime(1180, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(620, now + duration);
    filter.Q.value = 0.65;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.25);
    gain.gain.setValueAtTime(0.28, now + duration * 0.52);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.05);

    // Subtle crisp arena buzzer/horn accent underneath crowd roar
    const horn = this.ctx.createOscillator();
    horn.type = 'triangle';
    horn.frequency.setValueAtTime(440, now + 0.05);
    horn.frequency.setValueAtTime(554.37, now + 0.19);
    const hornGain = this.ctx.createGain();
    hornGain.gain.setValueAtTime(0.0001, now + 0.05);
    hornGain.gain.linearRampToValueAtTime(0.08, now + 0.08);
    hornGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    horn.connect(hornGain);
    hornGain.connect(this.masterGain);
    horn.start(now + 0.05);
    horn.stop(now + 0.68);
  }

  /**
   * Short metallic aluminum clang when the ball hits a goalpost or crossbar.
   */
  public playPostClang(): void {
    if (!this.enabled || this.isPaused) return;
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    for (const [freq, amp, decay] of [
      [392, 0.16, 0.32],
      [948, 0.09, 0.22],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, now + decay);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + decay + 0.02);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {
        // Ignore close errors
      });
      this.ctx = null;
      this.masterGain = null;
      this.ambienceGain = null;
      this.noiseBuffer = null;
      this.ambienceRunning = false;
    }
  }
}
