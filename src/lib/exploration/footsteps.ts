export function createFootsteps(context: AudioContext) {
  const stepBuffer = context.createBuffer(1, Math.floor(context.sampleRate * 0.14), context.sampleRate);
  const samples = stepBuffer.getChannelData(0);
  for (let index = 0; index < samples.length; index++) {
    const t = index / context.sampleRate;
    const heel = Math.sin(2 * Math.PI * (68 * t + 0.55 * (1 - Math.exp(-28 * t)))) * Math.exp(-35 * t);
    const sole = Math.max(0, t - 0.044);
    const decay = sole * 85 * Math.exp(-55 * sole);
    samples[index] = (heel + (Math.random() * 2 - 1) * decay * 0.6) * Math.min(1, t / 0.005, (0.14 - t) / 0.012);
  }
  return function step() {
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
  };
}
