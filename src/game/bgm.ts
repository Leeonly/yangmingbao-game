export type BgmMode = 'IDLE' | 'STEALTH' | 'ALERT' | 'URGENT';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 4-bar (64 sixteenth-note steps) heroic D-minor wartime retro march melody (MIDI notes, 0 = rest)
const MARCH_MELODY: number[] = [
  // Bar 1 (Dm)
  62, 0, 62, 65, 69, 0, 65, 0, 69, 0, 72, 0, 69, 0, 65, 0,
  // Bar 2 (C -> Am)
  67, 0, 67, 65, 64, 0, 60, 0, 64, 0, 67, 0, 69, 0, 0, 0,
  // Bar 3 (Bb -> C)
  70, 0, 70, 69, 67, 0, 65, 0, 67, 0, 69, 0, 72, 0, 70, 0,
  // Bar 4 (A7 -> Dm turnaround)
  69, 0, 67, 0, 65, 0, 64, 0, 62, 0, 64, 65, 69, 0, 0, 0,
];

// Counter-harmony / bassline (8th-note energy across 64 sixteenth steps)
const MARCH_BASS: number[] = [
  // Bar 1 (Dm)
  38, 0, 38, 0, 41, 0, 45, 0, 38, 0, 38, 0, 45, 0, 41, 0,
  // Bar 2 (C / Am)
  36, 0, 36, 0, 40, 0, 43, 0, 45, 0, 43, 0, 40, 0, 36, 0,
  // Bar 3 (Bb / C)
  34, 0, 34, 0, 38, 0, 41, 0, 36, 0, 36, 0, 40, 0, 43, 0,
  // Bar 4 (A -> Dm)
  33, 0, 33, 0, 37, 0, 40, 0, 38, 0, 41, 0, 45, 0, 33, 0,
];

// Military marching snare accents per 16th-note bar (16 steps): 2 = strong accent, 1 = tap/roll, 0 = rest
const SNARE_PATTERN: number[] = [
  0, 0, 0, 0, 2, 0, 0, 1, 0, 0, 1, 0, 2, 0, 1, 1,
];

// Stealth lonely pentatonic chimes (D minor pentatonic sparse motif across 32 eighth-note steps)
const STEALTH_CHIMES: number[] = [
  0, 0, 0, 0, 0, 0, 62, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 65, 0, 0, 0, 0, 0, 0, 0, 69, 0, 0, 0, 64, 0,
];

export class BgmSynthesizer {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private musicBusGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;

  public muted = false;
  private mode: BgmMode = 'IDLE';
  private paused = false;
  private schedulerId: number | null = null;
  private nextNoteTime = 0;
  private stepIndex = 0;
  private blackoutUntil = 0;

  public attachContext(ctx: AudioContext, noiseBuffer: AudioBuffer): void {
    if (this.ctx === ctx && this.masterGain) return;
    this.ctx = ctx;
    this.noiseBuffer = noiseBuffer;

    // Independent BGM master gain (completely decoupled from SFX mute)
    this.masterGain = ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.72, ctx.currentTime);
    this.masterGain.connect(ctx.destination);

    // Sub-bus for ducking (pause, generator blackout, defeat fade)
    this.musicBusGain = ctx.createGain();
    this.musicBusGain.gain.setValueAtTime(1.0, ctx.currentTime);
    this.musicBusGain.connect(this.masterGain);

    this.setupNightWind(ctx, noiseBuffer);

    if (this.mode !== 'IDLE' && !this.paused) {
      this.startScheduler();
    }
  }

  private setupNightWind(ctx: AudioContext, noiseBuffer: AudioBuffer): void {
    if (this.windSource) {
      try {
        this.windSource.stop();
      } catch {
        // ignore if already stopped
      }
    }
    if (this.windLfo) {
      try {
        this.windLfo.stop();
      } catch {
        // ignore
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(220, ctx.currentTime);
    filter.Q.setValueAtTime(1.4, ctx.currentTime);

    // Gentle LFO drifting wind pitch
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.14, ctx.currentTime);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(75, ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    src.connect(filter);
    filter.connect(wGain);
    if (this.musicBusGain) {
      wGain.connect(this.musicBusGain);
    }

    src.start();
    lfo.start();
    this.windSource = src;
    this.windLfo = lfo;
    this.windGain = wGain;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setMode(nextMode: BgmMode): void {
    if (this.mode === nextMode) return;
    const prevMode = this.mode;
    this.mode = nextMode;

    if (!this.ctx || !this.musicBusGain) return;
    const now = this.ctx.currentTime;

    if (nextMode === 'IDLE') {
      this.stopScheduler();
      this.setWindTarget(0, 0.25);
      return;
    }

    // Ensure bus is active unless currently inside a generator blackout window
    if (now >= this.blackoutUntil) {
      this.musicBusGain.gain.cancelScheduledValues(now);
      this.musicBusGain.gain.setTargetAtTime(this.paused ? 0 : 1.0, now, 0.08);
    }

    // Immediate rhythmic switch when transitioning from STEALTH -> ALERT or IDLE -> active
    if (
      prevMode === 'IDLE' ||
      (prevMode === 'STEALTH' && (nextMode === 'ALERT' || nextMode === 'URGENT')) ||
      ((prevMode === 'ALERT' || prevMode === 'URGENT') && nextMode === 'STEALTH')
    ) {
      this.stepIndex = 0;
      this.nextNoteTime = now + 0.04;
    }

    this.setWindTarget(nextMode === 'STEALTH' && !this.paused ? 0.055 : 0.0, 0.35);

    if (!this.paused) {
      this.startScheduler();
    }
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!this.ctx || !this.musicBusGain) return;
    const now = this.ctx.currentTime;

    if (paused) {
      this.stopScheduler();
      this.musicBusGain.gain.cancelScheduledValues(now);
      this.musicBusGain.gain.setTargetAtTime(0, now, 0.05);
      this.setWindTarget(0, 0.08);
    } else if (this.mode !== 'IDLE') {
      this.musicBusGain.gain.cancelScheduledValues(now);
      this.musicBusGain.gain.setTargetAtTime(1.0, now, 0.08);
      this.setWindTarget(this.mode === 'STEALTH' ? 0.055 : 0, 0.2);
      this.nextNoteTime = now + 0.05;
      this.startScheduler();
    }
  }

  private setWindTarget(gain: number, timeConstant: number): void {
    if (!this.ctx || !this.windGain) return;
    const now = this.ctx.currentTime;
    this.windGain.gain.cancelScheduledValues(now);
    this.windGain.gain.setTargetAtTime(gain, now, timeConstant);
  }

  /**
   * Key Event #1: Generator power cut — instant "snap" silence of BGM for 1.5s + descending electric pitch slide.
   */
  public triggerPowerCutBlackout(): void {
    if (!this.ctx || !this.musicBusGain || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.blackoutUntil = now + 1.5;

    // Instant "ka-cha" hard mute of active BGM bus for 1.5s, then smoothly fade back in
    this.musicBusGain.gain.cancelScheduledValues(now);
    this.musicBusGain.gain.setValueAtTime(0.0001, now);
    this.musicBusGain.gain.setValueAtTime(0.0001, now + 1.48);
    this.musicBusGain.gain.linearRampToValueAtTime(1.0, now + 1.85);

    // Musical descending electric current whine routed to BGM master (so it respects BGM mute)
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.92);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.92);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.96);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  /**
   * Key Event #2: Victory — poignant, weathered yet hopeful 4-second retro chord progression (Dm -> Bbmaj7 -> C -> Dmaj9).
   */
  public playVictoryStinger(): void {
    this.mode = 'IDLE';
    this.stopScheduler();
    this.setWindTarget(0, 0.15);

    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 4 chords spanning ~4.2 seconds: solemn D minor lifting into warm hopeful D major sunrise
    const chords: Array<{ start: number; dur: number; notes: number[]; arp: number[] }> = [
      { start: 0.0, dur: 1.15, notes: [50, 57, 62, 65], arp: [69, 65] }, // Dm
      { start: 1.05, dur: 1.15, notes: [46, 53, 57, 62], arp: [65, 69] }, // Bbmaj7
      { start: 2.1, dur: 1.0, notes: [48, 55, 60, 64], arp: [67, 72] }, // C
      { start: 3.05, dur: 1.65, notes: [50, 57, 62, 66, 69], arp: [74, 78] }, // D major (hopeful dawn!)
    ];

    for (const chord of chords) {
      const t0 = now + chord.start;
      // Warm filtered pad notes (triangle + mellow square)
      chord.notes.forEach((midi, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 0 ? 'triangle' : idx % 2 === 1 ? 'triangle' : 'square';
        osc.frequency.setValueAtTime(midiToFreq(midi), t0);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(idx === 0 ? 520 : 1250, t0);
        filter.frequency.exponentialRampToValueAtTime(620, t0 + chord.dur);

        const g = ctx.createGain();
        const peak = idx === 0 ? 0.14 : osc.type === 'square' ? 0.045 : 0.075;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.09);
        g.gain.setValueAtTime(peak * 0.85, t0 + chord.dur * 0.55);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + chord.dur);

        osc.connect(filter);
        filter.connect(g);
        g.connect(this.masterGain!);
        osc.start(t0);
        osc.stop(t0 + chord.dur + 0.05);
      });

      // Gentle nostalgic upper chime arpeggio
      chord.arp.forEach((midi, aIdx) => {
        const ta = t0 + 0.18 + aIdx * 0.34;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(midi), ta);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ta);
        g.gain.linearRampToValueAtTime(0.065, ta + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0008, ta + 0.72);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(ta);
        osc.stop(ta + 0.75);
      });
    }
  }

  /**
   * Key Event #3: Defeat — low solemn pitch slide downward and fade out.
   */
  public playDefeatStinger(): void {
    this.mode = 'IDLE';
    this.stopScheduler();
    this.setWindTarget(0, 0.4);

    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Low descending minor chord sliding smoothly downward and fading out
    const startNotes = [50, 53, 57]; // D3, F3, A3
    startNotes.forEach((midi, idx) => {
      const fStart = midiToFreq(midi);
      const fEnd = fStart * 0.62;
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(fStart, now);
      osc.frequency.exponentialRampToValueAtTime(fEnd, now + 1.85);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(720, now);
      lp.frequency.exponentialRampToValueAtTime(110, now + 1.9);

      const g = ctx.createGain();
      const peak = idx === 0 ? 0.16 : 0.065;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 2.05);

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 2.1);
    });
  }

  private startScheduler(): void {
    if (this.schedulerId !== null || !this.ctx) return;
    if (this.nextNoteTime < this.ctx.currentTime) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
    }
    this.schedulerId = window.setInterval(() => this.scheduleAhead(), 30);
  }

  private stopScheduler(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private scheduleAhead(): void {
    if (!this.ctx || this.paused || this.mode === 'IDLE') return;
    const lookahead = 0.13;

    // Guard against tab-background catchup storms
    if (this.nextNoteTime < this.ctx.currentTime - 0.25) {
      this.nextNoteTime = this.ctx.currentTime + 0.03;
    }

    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      if (this.mode === 'STEALTH') {
        this.scheduleStealthStep(this.stepIndex, this.nextNoteTime);
        // 70 BPM eighth-note step (~0.4285s per half-beat)
        const eighthDur = 60 / 70 / 2;
        this.nextNoteTime += eighthDur;
        this.stepIndex = (this.stepIndex + 1) % 32;
      } else {
        const urgent = this.mode === 'URGENT';
        this.scheduleCombatStep(this.stepIndex, this.nextNoteTime, urgent);
        // 128 BPM normal combat march, accelerated to 146 BPM in final 15 seconds of extraction!
        const bpm = urgent ? 146 : 128;
        const sixteenthDur = 60 / bpm / 4;
        this.nextNoteTime += sixteenthDur;
        this.stepIndex = (this.stepIndex + 1) % 64;
      }
    }
  }

  private scheduleStealthStep(step: number, time: number): void {
    if (!this.ctx || !this.musicBusGain || time < this.blackoutUntil) return;
    const ctx = this.ctx;
    const stepInBar = step % 8;

    // 1. Slow pocket-watch tick-tock every eighth note
    if (this.noiseBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(step % 2 === 0 ? 3100 : 2450, time);
      hp.Q.value = 6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(step % 2 === 0 ? 0.028 : 0.018, time);
      g.gain.exponentialRampToValueAtTime(0.0005, time + 0.025);
      click.connect(hp);
      hp.connect(g);
      g.connect(this.musicBusGain);
      click.start(time);
      click.stop(time + 0.03);
    }

    // 2. Heartbeat-like deep bass pulse on beats 1 & 1.5 ("lub-dub")
    if (stepInBar === 0 || stepInBar === 1) {
      const isSecond = stepInBar === 1;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isSecond ? 62 : 72, time);
      osc.frequency.exponentialRampToValueAtTime(isSecond ? 38 : 44, time + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(isSecond ? 0.14 : 0.2, time + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, time + 0.22);
      osc.connect(g);
      g.connect(this.musicBusGain);
      osc.start(time);
      osc.stop(time + 0.24);
    }

    // 3. Occasional cold sparse night chime note
    const chimeMidi = STEALTH_CHIMES[step % STEALTH_CHIMES.length];
    if (chimeMidi > 0) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(chimeMidi), time);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, time);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.048, time + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, time + 0.65);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.musicBusGain);
      osc.start(time);
      osc.stop(time + 0.68);
    }
  }

  private scheduleCombatStep(step: number, time: number, urgent: boolean): void {
    if (!this.ctx || !this.musicBusGain || time < this.blackoutUntil) return;
    const ctx = this.ctx;
    const stepInBar = step % 16;

    // 1. Punchy Kick drum on beats 1 & 3 (plus urgent off-beat push in last 15s)
    if (stepInBar === 0 || stepInBar === 8 || (urgent && stepInBar === 14)) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(132, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.095);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
      osc.connect(g);
      g.connect(this.musicBusGain);
      osc.start(time);
      osc.stop(time + 0.12);
    }

    // 2. Synthesized Military Snare Drum cadence
    const snareLevel = SNARE_PATTERN[stepInBar];
    if (snareLevel > 0 && this.noiseBuffer) {
      const accent = snareLevel === 2;
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(accent ? 1900 : 2300, time);
      bp.Q.value = 1.1;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(accent ? 0.14 : 0.065, time);
      nGain.gain.exponentialRampToValueAtTime(0.0008, time + (accent ? 0.11 : 0.055));
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.musicBusGain);
      noise.start(time);
      noise.stop(time + (accent ? 0.12 : 0.065));

      if (accent) {
        const body = ctx.createOscillator();
        body.type = 'triangle';
        body.frequency.setValueAtTime(215, time);
        body.frequency.exponentialRampToValueAtTime(115, time + 0.05);
        const bGain = ctx.createGain();
        bGain.gain.setValueAtTime(0.08, time);
        bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.06);
        body.connect(bGain);
        bGain.connect(this.musicBusGain);
        body.start(time);
        body.stop(time + 0.065);
      }
    }

    // 3. Urgent tick hi-hat on 8ths during final 15-second extraction countdown
    if (urgent && stepInBar % 2 === 1 && this.noiseBuffer) {
      const hh = ctx.createBufferSource();
      hh.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6200, time);
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(0.032, time);
      hGain.gain.exponentialRampToValueAtTime(0.0008, time + 0.03);
      hh.connect(hp);
      hp.connect(hGain);
      hGain.connect(this.musicBusGain);
      hh.start(time);
      hh.stop(time + 0.035);
    }

    // 4. Driving Bassline
    const bassMidi = MARCH_BASS[step];
    if (bassMidi > 0) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(bassMidi), time);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, time);
      lp.frequency.exponentialRampToValueAtTime(190, time + 0.14);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.14, time + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.musicBusGain);
      osc.start(time);
      osc.stop(time + 0.17);
    }

    // 5. Crisp Retro Square-Wave March Melody
    const leadMidi = MARCH_MELODY[step];
    if (leadMidi > 0) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(midiToFreq(leadMidi), time);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(urgent ? 2450 : 2050, time);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.052, time + 0.008);
      g.gain.setValueAtTime(0.044, time + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0008, time + 0.17);

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.musicBusGain);
      osc.start(time);
      osc.stop(time + 0.18);
    }
  }
}
