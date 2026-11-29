// A synthesised paper page-turn: band-passed noise with a falling sweep and a soft
// landing thump. No audio files needed.

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.8, ctx.sampleRate);
    const data = noise.getChannelData(0);
    // Pinkish noise so it sounds like paper, not static.
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.25;
    }
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

export function playPageTurn(duration = 0.8) {
  const ac = audio();
  if (!ac || !noise) return;
  const t = ac.currentTime + 0.01;
  const len = Math.min(0.55, Math.max(0.3, duration * 0.55));
  const jitter = 0.85 + Math.random() * 0.3;

  const src = ac.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = jitter;

  const band = ac.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 0.7;
  band.frequency.setValueAtTime(4200 * jitter, t);
  band.frequency.exponentialRampToValueAtTime(900, t + len);

  const high = ac.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 350;

  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.32, t + 0.05);
  gain.gain.setValueAtTime(0.32, t + len * 0.35);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len);

  src.connect(band).connect(high).connect(gain).connect(ac.destination);
  src.start(t);
  src.stop(t + len + 0.05);

  // The page settling.
  const thump = ac.createOscillator();
  thump.type = "sine";
  thump.frequency.setValueAtTime(160, t + len * 0.85);
  thump.frequency.exponentialRampToValueAtTime(70, t + len + 0.12);
  const tg = ac.createGain();
  tg.gain.setValueAtTime(0.0001, t + len * 0.85);
  tg.gain.exponentialRampToValueAtTime(0.12, t + len * 0.9);
  tg.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.15);
  thump.connect(tg).connect(ac.destination);
  thump.start(t + len * 0.85);
  thump.stop(t + len + 0.2);
}
