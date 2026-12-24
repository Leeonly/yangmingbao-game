export type BgmMode = 'IDLE' | 'STEALTH' | 'ALERT' | 'URGENT';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface MarchNote {
  midi: number;
  /** Duration in 16th-note steps */
  len: number;
  /** Stronger horn attack & subtle lower harmony reinforcement */
  accent?: boolean;
  /** Optional lower brass harmony note */
  harmony?: number;
}

/**
 * 100% Original 8-bar (128 sixteenth-note steps) Chinese Wartime Military March
 * Key: D minor / Yu pentatonic with heroic 4th/5th/octave bugle leaps & dotted martial cadence.
 */
const MARCH_LEAD_MAP: Record<number, MarchNote> = {
  // Bar 1 (0..15): Resolute opening bugle call (Dm)
  0: { midi: 62, len: 3, accent: true, harmony: 57 }, // D4 (dotted 8th)
  3: { midi: 65, len: 1 }, // F4 (16th pickup)
  4: { midi: 69, len: 4, accent: true, harmony: 62 }, // A4
  8: { midi: 69, len: 2, accent: true }, // A4
  10: { midi: 67, len: 2 }, // G4
  12: { midi: 69, len: 4, accent: true, harmony: 65 }, // A4

  // Bar 2 (16..31): Soaring 4th/octave bugle answer (Dm -> F)
  16: { midi: 74, len: 3, accent: true, harmony: 69 }, // D5
  19: { midi: 72, len: 1 }, // C5
  20: { midi: 69, len: 3, accent: true, harmony: 65 }, // A4
  23: { midi: 67, len: 1 }, // G4
  24: { midi: 65, len: 2 }, // F4
  26: { midi: 67, len: 2 }, // G4
  28: { midi: 69, len: 3, accent: true, harmony: 62 }, // A4

  // Bar 3 (32..47): Forward martial stride (Gm -> C)
  32: { midi: 67, len: 3, accent: true, harmony: 62 }, // G4
  35: { midi: 69, len: 1 }, // A4
  36: { midi: 72, len: 4, accent: true, harmony: 67 }, // C5
  40: { midi: 72, len: 2, accent: true }, // C5
  42: { midi: 69, len: 2 }, // A4
  44: { midi: 67, len: 2, harmony: 64 }, // G4
  46: { midi: 65, len: 2 }, // F4

  // Bar 4 (48..63): Tense half-cadence + snare ruff turnaround (A -> Dm)
  48: { midi: 64, len: 4, accent: true, harmony: 57 }, // E4
  52: { midi: 67, len: 2 }, // G4
  54: { midi: 69, len: 2 }, // A4
  56: { midi: 69, len: 4, accent: true, harmony: 64 }, // A4 (steps 60..63 left open for snare ruff)

  // Bar 5 (64..79): Section B heroic peak charge (Dm / F)
  64: { midi: 74, len: 4, accent: true, harmony: 69 }, // D5
  68: { midi: 74, len: 2, accent: true }, // D5
  70: { midi: 72, len: 2 }, // C5
  72: { midi: 74, len: 3, accent: true, harmony: 69 }, // D5
  75: { midi: 77, len: 1, accent: true }, // F5 peak
  76: { midi: 74, len: 4, accent: true, harmony: 69 }, // D5

  // Bar 6 (80..95): Steadfast brass call-and-response (C -> Am)
  80: { midi: 72, len: 3, accent: true, harmony: 67 }, // C5
  83: { midi: 69, len: 1 }, // A4
  84: { midi: 67, len: 3, accent: true, harmony: 64 }, // G4
  87: { midi: 69, len: 1 }, // A4
  88: { midi: 72, len: 4, accent: true, harmony: 67 }, // C5
  92: { midi: 69, len: 3, accent: true, harmony: 64 }, // A4

  // Bar 7 (96..111): Driving staccato infantry push (Bb -> C)
  96: { midi: 69, len: 2, accent: true, harmony: 65 }, // A4
  98: { midi: 67, len: 2 }, // G4
  100: { midi: 65, len: 3, accent: true, harmony: 62 }, // F4
  103: { midi: 62, len: 1 }, // D4
  104: { midi: 65, len: 2, accent: true }, // F4
  106: { midi: 67, len: 2 }, // G4
  108: { midi: 69, len: 2, accent: true, harmony: 64 }, // A4
  110: { midi: 72, len: 2 }, // C5

  // Bar 8 (112..127): Decisive martial cadence & drum roll back to Bar 1 (A7 -> Dm)
  112: { midi: 74, len: 3, accent: true, harmony: 69 }, // D5
  115: { midi: 69, len: 1 }, // A4
  116: { midi: 65, len: 2, accent: true, harmony: 62 }, // F4
  118: { midi: 64, len: 2 }, // E4
  120: { midi: 62, len: 5, accent: true, harmony: 57 }, // D4 tonic resolve
};

// 8-bar marching tuba/low-brass root-fifth bassline (quarter/eighth strides across 128 steps)
const MARCH_BASS_MAP: Record<number, { midi: number; len: number }> = {
  // Bar 1 (Dm)
  0: { midi: 38, len: 3 }, 4: { midi: 45, len: 2 }, 8: { midi: 38, len: 3 }, 12: { midi: 45, len: 2 }, 14: { midi: 41, len: 2 },
  // Bar 2 (Dm -> F)
  16: { midi: 38, len: 3 }, 20: { midi: 41, len: 2 }, 24: { midi: 45, len: 3 }, 28: { midi: 38, len: 3 },
  // Bar 3 (Gm -> C)
  32: { midi: 43, len: 3 }, 36: { midi: 38, len: 2 }, 40: { midi: 36, len: 3 }, 44: { midi: 43, len: 2 }, 46: { midi: 40, len: 2 },
  // Bar 4 (A -> Dm turnaround)
  48: { midi: 33, len: 3 }, 52: { midi: 40, len: 2 }, 56: { midi: 45, len: 3 }, 60: { midi: 33, len: 2 }, 62: { midi: 36, len: 2 },
  // Bar 5 (Dm)
  64: { midi: 38, len: 3 }, 68: { midi: 45, len: 2 }, 72: { midi: 41, len: 3 }, 76: { midi: 45, len: 3 },
  // Bar 6 (C -> Am)
  80: { midi: 36, len: 3 }, 84: { midi: 43, len: 2 }, 88: { midi: 40, len: 3 }, 92: { midi: 45, len: 3 },
  // Bar 7 (Bb -> C)
  96: { midi: 34, len: 3 }, 100: { midi: 41, len: 2 }, 104: { midi: 36, len: 3 }, 108: { midi: 43, len: 2 }, 110: { midi: 45, len: 2 },
  // Bar 8 (A -> Dm)
  112: { midi: 33, len: 3 }, 116: { midi: 40, len: 2 }, 120: { midi: 38, len: 4 }, 124: { midi: 33, len: 2 }, 126: { midi: 38, len: 2 },
};

// Military marching snare pattern per bar (16 steps):
// 3 = strong march crack, 2 = medium snare stroke, 1 = crisp ghost tap, 0 = rest
const SNARE_BAR_STANDARD: number[] = [
  0, 0, 0, 1, 3, 0, 0, 1, 0, 0, 2, 0, 3, 0, 1, 2,
];

// Turnaround bar (Bars 4 & 8) with thrilling military snare ruff into the next phrase
const SNARE_BAR_TURNAROUND: number[] = [
  0, 0, 0, 1, 3, 0, 0, 1, 2, 0, 1, 1, 2, 1, 2, 3,
];

// Stealth mode (64 steps = 4 bars at 88 BPM): low sustained bass drone roots on bar downbeats
const STEALTH_DRONE_BARS: number[] = [38, 38, 34, 33]; // D2, D2, Bb1, A1

// Stealth mode restrained muted snare cadence per 16-step bar: 2 = muted tap, 1 = whisper brush
const STEALTH_SNARE_BAR: number[] = [
  0, 0, 0, 0, 2, 0, 0, 1, 0, 0, 0, 0, 2, 0, 1, 0,
];

// Stealth sparse distant muted bugle sighs across 64 steps (0 = rest)
const STEALTH_HORN_MAP: Record<number, { midi: number; len: number }> = {
  20: { midi: 69, len: 6 }, // A4 distant muted sigh
  28: { midi: 65, len: 4 }, // F4
  52: { midi: 67, len: 5 }, // G4
  58: { midi: 62, len: 6 }, // D4 settle
};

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

  // Kept intentionally gentle so combat SFX (blade slash, rifle cracks, explosions) always stay crisp on top
  private readonly targetMasterGain = 0.44;

  public attachContext(ctx: AudioContext, noiseBuffer: AudioBuffer): void {
    if (this.ctx === ctx && this.masterGain) return;
    this.ctx = ctx;
    this.noiseBuffer = noiseBuffer;

    // Independent BGM master gain (completely decoupled from SFX mute)
    this.masterGain = ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.targetMasterGain, ctx.currentTime);
    this.masterGain.connect(ctx.destination);

    // Sub-bus for smooth ducking (pause, generator blackout, defeat fade)
    this.musicBusGain = ctx.createGain();
    this.musicBusGain.gain.setValueAtTime(1.0, ctx.currentTime);
    this.musicBusGain.connect(this.masterGain);

    this.setupNightWind(ctx, noiseBuffer);

    if (this.mode !== 'IDLE' && !this.paused) {
      this.setWindTarget(this.mode === 'STEALTH' ? 0.045 : 0.0, 0.25);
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
    filter.frequency.setValueAtTime(200, ctx.currentTime);
    filter.Q.setValueAtTime(1.5, ctx.currentTime);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.13, ctx.currentTime);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(65, ctx.currentTime);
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
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.targetMasterGain, now, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setMode(nextMode: BgmMode): void {
    if (this.mode === nextMode) {
      if (this.ctx && nextMode !== 'IDLE' && !this.paused && this.schedulerId === null) {
        this.startScheduler();
      }
      return;
    }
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

    // Crisp rhythmic reset when switching between Stealth/Prologue and Heroic Combat March
    if (
      prevMode === 'IDLE' ||
      (prevMode === 'STEALTH' && (nextMode === 'ALERT' || nextMode === 'URGENT')) ||
      ((prevMode === 'ALERT' || prevMode === 'URGENT') && nextMode === 'STEALTH')
    ) {
      this.stepIndex = 0;
      this.nextNoteTime = now + 0.04;
    }

    this.setWindTarget(nextMode === 'STEALTH' && !this.paused ? 0.045 : 0.0, 0.35);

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
      this.setWindTarget(this.mode === 'STEALTH' ? 0.045 : 0, 0.2);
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
   * Key Event #1: Generator power cut — instant "ka-cha" silence of BGM for 1.5s + descending electric pitch slide.
   */
  public triggerPowerCutBlackout(): void {
    if (!this.ctx || !this.musicBusGain || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.blackoutUntil = now + 1.5;

    this.musicBusGain.gain.cancelScheduledValues(now);
    this.musicBusGain.gain.setValueAtTime(0.0001, now);
    this.musicBusGain.gain.setValueAtTime(0.0001, now + 1.48);
    this.musicBusGain.gain.linearRampToValueAtTime(1.0, now + 1.85);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.92);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.92);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.96);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  /**
   * Key Event #2: Victory — poignant, weathered yet triumphant wartime brass chord progression (Dm -> Bbmaj7 -> C -> Dmaj9).
   */
  public playVictoryStinger(): void {
    this.mode = 'IDLE';
    this.stopScheduler();
    this.setWindTarget(0, 0.15);

    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const chords: Array<{ start: number; dur: number; notes: number[]; bugle: number[] }> = [
      { start: 0.0, dur: 1.15, notes: [50, 57, 62, 65], bugle: [69, 65] },
      { start: 1.05, dur: 1.15, notes: [46, 53, 57, 62], bugle: [65, 69] },
      { start: 2.1, dur: 1.0, notes: [48, 55, 60, 64], bugle: [67, 72] },
      { start: 3.05, dur: 1.65, notes: [50, 57, 62, 66, 69], bugle: [74, 78] },
    ];

    for (const chord of chords) {
      const t0 = now + chord.start;
      chord.notes.forEach((midi, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(midi), t0);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(idx === 0 ? 480 : 1250, t0);
        filter.frequency.exponentialRampToValueAtTime(600, t0 + chord.dur);

        const g = ctx.createGain();
        const peak = idx === 0 ? 0.16 : 0.055;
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

      chord.bugle.forEach((midi, bIdx) => {
        const tb = t0 + 0.16 + bIdx * 0.34;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(midi), tb);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, tb);
        g.gain.linearRampToValueAtTime(0.08, tb + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0008, tb + 0.72);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(tb);
        osc.stop(tb + 0.75);
      });
    }
  }

  /**
   * Key Event #3: Defeat — low solemn brass pitch slide downward and fade out.
   */
  public playDefeatStinger(): void {
    this.mode = 'IDLE';
    this.stopScheduler();
    this.setWindTarget(0, 0.4);

    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const startNotes = [50, 53, 57];
    startNotes.forEach((midi, idx) => {
      const fStart = midiToFreq(midi);
      const fEnd = fStart * 0.62;
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(fStart, now);
      osc.frequency.exponentialRampToValueAtTime(fEnd, now + 1.85);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(680, now);
      lp.frequency.exponentialRampToValueAtTime(110, now + 1.9);

      const g = ctx.createGain();
      const peak = idx === 0 ? 0.18 : 0.07;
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
    this.schedulerId = window.setInterval(() => this.scheduleAhead(), 28);
  }

  private stopScheduler(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private scheduleAhead(): void {
    if (!this.ctx || this.paused || this.mode === 'IDLE') return;
    const lookahead = 0.14;

    if (this.nextNoteTime < this.ctx.currentTime - 0.25) {
      this.nextNoteTime = this.ctx.currentTime + 0.03;
    }

    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      if (this.mode === 'STEALTH') {
        const sixteenthDur = 60 / 88 / 4; // 88 BPM restrained midnight march pulse
        this.scheduleStealthStep(this.stepIndex, this.nextNoteTime, sixteenthDur);
        this.nextNoteTime += sixteenthDur;
        this.stepIndex = (this.stepIndex + 1) % 64;
      } else {
        const urgent = this.mode === 'URGENT';
        const bpm = urgent ? 136 : 122; // 122 BPM resolute wartime march, 136 BPM climax push
        const sixteenthDur = 60 / bpm / 4;
        this.scheduleCombatStep(this.stepIndex, this.nextNoteTime, sixteenthDur, urgent);
        this.nextNoteTime += sixteenthDur;
        this.stepIndex = (this.stepIndex + 1) % 128;
      }
    }
  }

  // =========================================================================
  // Synthesized Military Instruments (Web Audio API pure synthesis)
  // =========================================================================

  /** Deep Marching Bass Drum (低音大鼓) */
  private playMarchKick(time: number, intensity: number, muffled = false): void {
    if (!this.ctx || !this.musicBusGain) return;
    const ctx = this.ctx;

    // Resonant low shell pitch drop
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(muffled ? 84 : 118, time);
    osc.frequency.exponentialRampToValueAtTime(muffled ? 36 : 42, time + (muffled ? 0.14 : 0.11));

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(intensity, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, time + (muffled ? 0.2 : 0.16));

    osc.connect(g);
    g.connect(this.musicBusGain);
    osc.start(time);
    osc.stop(time + (muffled ? 0.22 : 0.18));

    // Subtle wool-mallet beater thump for authentic marching bass drum presence
    if (!muffled && this.noiseBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340, time);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(intensity * 0.24, time);
      cg.gain.exponentialRampToValueAtTime(0.0008, time + 0.032);
      click.connect(lp);
      lp.connect(cg);
      cg.connect(this.musicBusGain);
      click.start(time);
      click.stop(time + 0.04);
    }
  }

  /** Marching Snare Drum (行军小军鼓: filtered white noise wires + tuned shell body) */
  private playMarchSnare(time: number, level: number, muffled = false): void {
    if (!this.ctx || !this.musicBusGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const isStrong = level >= 3;
    const isMedium = level === 2;

    // 1. Snare wire burst (bandpass white noise)
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = muffled ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(
      muffled ? (isMedium ? 950 : 720) : isStrong ? 1950 : isMedium ? 2200 : 2500,
      time
    );
    if (!muffled) {
      filter.Q.value = isStrong ? 0.95 : 1.3;
    }

    const dur = muffled ? (isMedium ? 0.075 : 0.045) : isStrong ? 0.115 : isMedium ? 0.08 : 0.048;
    const peak = muffled
      ? isMedium
        ? 0.068
        : 0.032
      : isStrong
        ? 0.18
        : isMedium
          ? 0.115
          : 0.055;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, time);
    nGain.gain.linearRampToValueAtTime(peak, time + 0.003);
    nGain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.musicBusGain);
    noise.start(time);
    noise.stop(time + dur + 0.015);

    // 2. Tuned drum-head body tone on medium/strong strokes
    if (level >= 2) {
      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(muffled ? 155 : 210, time);
      body.frequency.exponentialRampToValueAtTime(muffled ? 96 : 122, time + 0.052);
      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(muffled ? 0.04 : isStrong ? 0.095 : 0.055, time);
      bGain.gain.exponentialRampToValueAtTime(0.0008, time + 0.06);
      body.connect(bGain);
      bGain.connect(this.musicBusGain);
      body.start(time);
      body.stop(time + 0.068);
    }
  }

  /** Soft-Filtered Military Bugle / Brass Lead (军号/铜管主旋律) */
  private playBugleNote(
    time: number,
    midi: number,
    durationSec: number,
    accent: boolean,
    volumeScale = 1.0
  ): void {
    if (!this.ctx || !this.musicBusGain) return;
    const ctx = this.ctx;
    const freq = midiToFreq(midi);
    const gate = Math.max(0.065, durationSec * 0.84);

    // Dual detuned brass voices (warm sawtooth + round triangle) for rich ensemble body
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-5, time);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq, time);
    osc2.detune.setValueAtTime(5, time);

    // Characteristic brass filter flare: blooms cleanly on attack, then softens into warm horn tone
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.6, time);
    const attackCutoff = accent ? 2250 : 1780;
    const sustainCutoff = accent ? 1320 : 1080;
    filter.frequency.setValueAtTime(560, time);
    filter.frequency.exponentialRampToValueAtTime(attackCutoff, time + 0.026);
    filter.frequency.exponentialRampToValueAtTime(sustainCutoff, time + Math.min(gate, 0.24));

    const gain = ctx.createGain();
    const peak = (accent ? 0.115 : 0.088) * volumeScale;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.016);
    gain.gain.setValueAtTime(peak * 0.82, time + Math.max(0.024, gate * 0.72));
    gain.gain.exponentialRampToValueAtTime(0.0008, time + gate + 0.045);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBusGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + gate + 0.06);
    osc2.stop(time + gate + 0.06);
  }

  /** Warm Marching Tuba / Low Brass Bass (低音铜管行进铺底) */
  private playTubaBass(time: number, midi: number, durationSec: number, gainPeak = 0.16): void {
    if (!this.ctx || !this.musicBusGain) return;
    const ctx = this.ctx;
    const freq = midiToFreq(midi);
    const gate = Math.max(0.09, durationSec * 0.82);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, time);
    lp.frequency.exponentialRampToValueAtTime(170, time + gate);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, time + gate + 0.03);

    osc.connect(lp);
    sub.connect(lp);
    lp.connect(g);
    g.connect(this.musicBusGain);

    osc.start(time);
    sub.start(time);
    osc.stop(time + gate + 0.045);
    sub.stop(time + gate + 0.045);
  }

  /** Low Atmospheric Night Bass Pad (序幕/潜行低音铺底) */
  private playStealthBassPad(time: number, midi: number, barDurationSec: number): void {
    if (!this.ctx || !this.musicBusGain) return;
    const ctx = this.ctx;
    const freq = midiToFreq(midi);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq * 1.5, time); // subtle dark fifth above root

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, time);
    lp.frequency.linearRampToValueAtTime(310, time + barDurationSec * 0.5);
    lp.frequency.linearRampToValueAtTime(180, time + barDurationSec);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.095, time + 0.25);
    g.gain.setValueAtTime(0.085, time + barDurationSec * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0008, time + barDurationSec + 0.08);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(g);
    g.connect(this.musicBusGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + barDurationSec + 0.12);
    osc2.stop(time + barDurationSec + 0.12);
  }

  // =========================================================================
  // Stage 1: Opening Prologue / Midnight Stealth (低沉克制的军鼓心跳 + 低音铺底)
  // =========================================================================
  private scheduleStealthStep(step: number, time: number, sixteenthDur: number): void {
    if (!this.ctx || !this.musicBusGain || time < this.blackoutUntil) return;
    const stepInBar = step % 16;
    const barIdx = Math.floor(step / 16) % 4;

    // 1. Deep low-brass bass bed sustained gently on each bar downbeat
    if (stepInBar === 0) {
      this.playStealthBassPad(time, STEALTH_DRONE_BARS[barIdx], sixteenthDur * 16);
    }

    // 2. Heartbeat-like muffled bass drum ("lub-dub" pulse on beats 1 & 1.75, subtle beat 3)
    if (stepInBar === 0) {
      this.playMarchKick(time, 0.22, true);
    } else if (stepInBar === 3) {
      this.playMarchKick(time, 0.13, true);
    } else if (stepInBar === 8) {
      this.playMarchKick(time, 0.17, true);
    }

    // 3. Restrained muffled military snare cadence (evoking soldiers sneaking at night)
    const snareLevel = STEALTH_SNARE_BAR[stepInBar];
    if (snareLevel > 0) {
      this.playMarchSnare(time, snareLevel, true);
    }

    // 4. Very sparse, distant muted minor-pentatonic horn whisper
    const horn = STEALTH_HORN_MAP[step];
    if (horn) {
      this.playBugleNote(time, horn.midi, horn.len * sixteenthDur, false, 0.42);
    }
  }

  // =========================================================================
  // Stage 2: Combat / Alert "!" / Assault March (铿锵激昂的抗战进行曲主旋律)
  // =========================================================================
  private scheduleCombatStep(
    step: number,
    time: number,
    sixteenthDur: number,
    urgent: boolean
  ): void {
    if (!this.ctx || !this.musicBusGain || time < this.blackoutUntil) return;
    const stepInBar = step % 16;
    const barIdx = Math.floor(step / 16); // 0..7
    const isTurnaroundBar = barIdx === 3 || barIdx === 7;

    // 1. Heavy Marching Bass Drum on beats 1 & 3 (+ driving pickup on turnaround / urgent climax)
    if (
      stepInBar === 0 ||
      stepInBar === 8 ||
      (isTurnaroundBar && stepInBar === 12) ||
      (urgent && (stepInBar === 14 || stepInBar === 6))
    ) {
      this.playMarchKick(time, stepInBar === 0 || stepInBar === 8 ? 0.29 : 0.2, false);
    }

    // 2. Crisp Marching Snare Drum cadence + authentic military snare ruffs on Bars 4 & 8
    const snarePattern = isTurnaroundBar ? SNARE_BAR_TURNAROUND : SNARE_BAR_STANDARD;
    let snareLevel = snarePattern[stepInBar];
    if (urgent && snareLevel === 0 && stepInBar % 2 === 1) {
      snareLevel = 1; // intensified rapid marching snare drive during urgent climax
    }
    if (snareLevel > 0) {
      this.playMarchSnare(time, snareLevel, false);
    }

    // 3. Driving Marching Tuba Bassline
    const bass = MARCH_BASS_MAP[step];
    if (bass) {
      this.playTubaBass(time, bass.midi, bass.len * sixteenthDur, 0.165);
    }

    // 4. Heroic Soft-Filtered Military Bugle / Brass March Melody + Harmony Reinforcement
    const lead = MARCH_LEAD_MAP[step];
    if (lead) {
      this.playBugleNote(time, lead.midi, lead.len * sixteenthDur, Boolean(lead.accent), 1.0);
      if (lead.harmony) {
        this.playBugleNote(time, lead.harmony, lead.len * sixteenthDur, false, 0.45);
      }
    }
  }
}
