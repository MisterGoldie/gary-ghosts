/** Procedural house effects, unlocked by the Animation sound button. */
export function createDoorEffects() {
  const AudioContextClass = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  const context = new AudioContextClass();
  let disposed = false;
  const unlock = () => context.resume().catch(() => undefined);
  const stepBuffer = context.createBuffer(1, Math.floor(context.sampleRate * 0.14), context.sampleRate);
  const samples = stepBuffer.getChannelData(0);
  for (let index = 0; index < samples.length; index++) {
    const t = index / context.sampleRate;
    const heel = Math.sin(2 * Math.PI * (68 * t + 0.55 * (1 - Math.exp(-28 * t)))) * Math.exp(-35 * t);
    const sole = Math.max(0, t - 0.044);
    const decay = sole * 85 * Math.exp(-55 * sole);
    samples[index] = (heel + (Math.random() * 2 - 1) * decay * 0.6) * Math.min(1, t / 0.005, (0.14 - t) / 0.012);
  }
  const clips = new Map<string, AudioBuffer>();
  for (const name of ["coffeesound", "dooropen"]) {
    void fetch("/" + name + ".mp3")
      .then(response => {
        if (!response.ok) throw new Error("Audio unavailable");
        return response.arrayBuffer();
      })
      .then(data => context.decodeAudioData(data))
      .then(buffer => { if (!disposed) clips.set(name, buffer); })
      .catch(() => {});
  }

  function playClip(name: string, offset: number, duration: number, volume: number) {
    const buffer = clips.get(name);
    if (disposed || !buffer) return;
    const start = context.currentTime;
    const length = Math.min(duration, buffer.duration - offset);
    if (length <= 0) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.012, length / 2));
    gain.gain.setValueAtTime(volume, start + length * 0.85);
    gain.gain.linearRampToValueAtTime(0, start + length);
    source.connect(gain).connect(context.destination);
    source.start(start, offset, length);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
  }

  function creak() {
    playClip("dooropen", 0, 1.28, 0.28);
  }

  function close() {
    if (disposed) return;
    const start = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(145, start);
    oscillator.frequency.exponentialRampToValueAtTime(48, start + 0.22);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.2, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.33);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }

  function step() {
    if (disposed) return;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = stepBuffer;
    source.playbackRate.value = 0.9 + Math.random() * 0.2;
    filter.type = "lowpass";
    filter.frequency.value = 380 + Math.random() * 190;
    gain.gain.value = 0.095;
    source.connect(filter).connect(gain).connect(context.destination);
    source.start();
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }

  function sip() {
    // One isolated sip in the recording, between two stretches of silence.
    playClip("coffeesound", 0.56, 0.49, 0.2);
  }

  return {
    unlock,
    creak,
    close,
    step,
    sip,
    dispose() {
      if (disposed) return;
      disposed = true;
      void context.close().catch(() => undefined);
    },
  };
}
