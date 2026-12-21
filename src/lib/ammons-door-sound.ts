/** Procedural house effects, unlocked by the Animation sound button. */
export function createDoorEffects(context: AudioContext) {
  let disposed = false;
  let doorOpenEndsAt = 0;
  const controller = new AbortController();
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
  const ready = Promise.all(["coffeesound", "dooropen", "doorclose"].map(async name => {
    const response = await fetch("/" + name + ".mp3", { signal: controller.signal });
    if (!response.ok) throw new Error("House sound could not load: " + name);
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    if (!disposed) clips.set(name, buffer);
  }));

  function playClip(name: string, offset: number, duration: number, volume: number, start = context.currentTime) {
    const buffer = clips.get(name);
    if (disposed || !buffer) return;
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
    return start + length;
  }

  function creak() {
    doorOpenEndsAt = playClip("dooropen", 0, Infinity, 0.28) ?? 0;
  }

  function close() {
    const start = doorOpenEndsAt ? Math.max(context.currentTime, doorOpenEndsAt + 0.2) : context.currentTime;
    playClip("doorclose", 0, 0.48, 0.32, start);
    doorOpenEndsAt = 0;
  }

  function step() {
    if (disposed) return;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = stepBuffer;
    source.playbackRate.value = 0.9 + Math.random() * 0.2;
    filter.type = "lowpass";
    filter.frequency.value = 750 + Math.random() * 300;
    gain.gain.value = 0.14;
    source.connect(filter).connect(gain).connect(context.destination);
    source.start();
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }

  function sip() {
    // One isolated sip in the recording, between two stretches of silence.
    playClip("coffeesound", 0.56, 0.49, 0.2);
  }

  return {
    ready,
    creak,
    close,
    step,
    sip,
    dispose() {
      if (disposed) return;
      disposed = true;
      controller.abort();
      clips.clear();
    },
  };
}
