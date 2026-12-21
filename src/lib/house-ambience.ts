/** Quiet, generated wind: no audio download and no playback before a user gesture. */
export function createHouseAmbience() {
  const AudioContextClass = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) throw new Error("Audio is unavailable.");
  const context = new AudioContextClass();
  const noise = context.createBufferSource();
  const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
  const channel = buffer.getChannelData(0);
  let previous = 0;
  for (let index = 0; index < channel.length; index++) {
    previous = (previous + (Math.random() * 2 - 1) * 0.02) / 1.02;
    channel[index] = previous * 3.5;
  }
  noise.buffer = buffer;
  noise.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 750;
  const volume = context.createGain();
  volume.gain.value = 0.14;
  const drift = context.createOscillator();
  drift.frequency.value = 0.12;
  const depth = context.createGain();
  depth.gain.value = 0.035;
  drift.connect(depth).connect(volume.gain);
  noise.connect(filter).connect(volume).connect(context.destination);
  noise.start();
  drift.start();
  let stopped = false;
  return {
    start: () => context.resume(),
    setWindEnabled(enabled: boolean) {
      if (stopped) return;
      const time = context.currentTime;
      volume.gain.cancelScheduledValues(time);
      depth.gain.cancelScheduledValues(time);
      volume.gain.setTargetAtTime(enabled ? 0.14 : 0, time, 0.12);
      depth.gain.setTargetAtTime(enabled ? 0.035 : 0, time, 0.12);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      noise.stop();
      drift.stop();
      noise.disconnect();
      filter.disconnect();
      drift.disconnect();
      depth.disconnect();
      volume.disconnect();
      void context.close().catch(() => {});
    },
  };
}
