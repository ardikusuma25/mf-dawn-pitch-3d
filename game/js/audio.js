// Every sound is drawn by an oscillator or a noise buffer at play time — no audio
// files, nothing fetched. The context stays locked until the first key or click,
// which is the browser's rule, not ours.
export function createAudio() {
  let ctx = null;
  let master = null;

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
  }

  function tone(freqA, freqB, seconds, type, volume, when = 0) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqB), t0 + seconds);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  function noise(seconds, volume, filterFreq, when = 0) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + seconds * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    src.connect(filter).connect(gain).connect(master);
    src.start(t0);
    src.stop(t0 + seconds + 0.02);
  }

  return {
    unlock,
    /** The referee's whistle: `blasts` short peeps, or one long one for full time. */
    whistle(blasts = 1, long = false) {
      if (!ctx) return;
      for (let i = 0; i < blasts; i++) {
        const dur = long ? 0.9 : 0.28;
        const at = i * (dur + 0.12);
        tone(2350, 2250, dur, 'square', 0.06, at);
        tone(1180, 1120, dur, 'triangle', 0.05, at);
      }
    },
    /** A boot meeting the ball: deeper and louder the harder the kick. */
    kick(power01) {
      tone(130, 42, 0.13, 'sine', 0.25 + power01 * 0.5);
      noise(0.05, 0.08 + power01 * 0.1, 900);
    },
    /** The crowd's roar when a goal goes in. */
    cheer() {
      noise(2.4, 0.5, 700);
      noise(2.0, 0.3, 1200, 0.15);
      for (let i = 0; i < 7; i++) tone(1400 + Math.random() * 900, 1900, 0.16, 'sine', 0.03, 0.2 + i * 0.22);
    },
    /** A soft gasp when the keeper saves it. */
    save() {
      noise(0.7, 0.22, 500);
    },
    bounce() {
      tone(210, 90, 0.07, 'sine', 0.12);
    },
  };
}
