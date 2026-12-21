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
    const decay = Math.pow(1 - index / samples.length, 3);
    samples[index] = (Math.random() * 2 - 1) * decay;
  }
  let sipBufferPromise: Promise<AudioBuffer | null> | null = null;

  function loadSipBuffer() {
    if (!sipBufferPromise) {
      sipBufferPromise = fetch("/coffeesound.mp3")
        .then(response => {
          if (!response.ok) throw new Error(`Coffee sound request failed (${response.status}).`);
          return response.arrayBuffer();
        })
        .then(data => context.decodeAudioData(data))
        .catch(error => {
          console.error("Unable to load the coffee drinking sound.", error);
          return null;
        });
    }
    return sipBufferPromise;
  }
  void loadSipBuffer();

  function creak() {
    if (disposed) return;
    const start = context.currentTime;
    const end = start + 1.05;
    const oscillator = context.createOscillator();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    oscillator.type = "sawtooth";
    oscillator.frequency.setValueAtTime(92, start);
    oscillator.frequency.linearRampToValueAtTime(126, start + 0.32);
    oscillator.frequency.linearRampToValueAtTime(76, end);
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(420, start);
    filter.frequency.linearRampToValueAtTime(690, start + 0.45);
    filter.frequency.linearRampToValueAtTime(360, end);
    filter.Q.value = 2.4;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.045, start + 0.12);
    gain.gain.setValueAtTime(0.04, start + 0.75);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(filter).connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end);
    oscillator.onended = () => { oscillator.disconnect(); filter.disconnect(); gain.disconnect(); };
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
    gain.gain.value = 0.13;
    source.connect(filter).connect(gain).connect(context.destination);
    source.start();
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }

  function sip() {
    if (disposed) return;
    void loadSipBuffer().then(buffer => {
      if (disposed || !buffer) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = 0.12;
      source.connect(gain).connect(context.destination);
      source.start();
      source.onended = () => { source.disconnect(); gain.disconnect(); };
    });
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
