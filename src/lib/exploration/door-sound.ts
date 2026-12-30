import { createFootsteps } from "./footsteps";

/** Tour effects, unlocked by the Animation sound button. */
export function createDoorEffects(context: AudioContext, { doorOnly = false } = {}) {
  let disposed = false;
  const controller = new AbortController();
  const playStep = createFootsteps(context);
  const clips = new Map<string, AudioBuffer>();
  const files = doorOnly ? ["dooropen", "doorclose", "dooropen2", "elevator"] : ["coffeesound", "dooropen", "doorclose", "turnpage"];
  const ready = Promise.all(files.map(async name => {
    const response = await fetch("/" + name + ".mp3", { signal: controller.signal });
    if (!response.ok) throw new Error("Tour sound could not load: " + name);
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

  let elevator: AudioBufferSourceNode | undefined;
  function insideElevator(inside: boolean) {
    if (!inside) {
      elevator?.stop();
      elevator = undefined;
      return;
    }
    const buffer = clips.get("elevator");
    if (disposed || elevator || !buffer) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.setValueAtTime(0.22, context.currentTime);
    source.connect(gain).connect(context.destination);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start();
    elevator = source;
  }

  function playDoorPassage() {
    const opened = playClip("dooropen", 0, Infinity, 0.28);
    if (opened !== undefined) playClip("doorclose", 0, 0.48, 0.32, opened + 0.2);
  }

  function sip() {
    // One isolated sip in the recording, between two stretches of silence.
    playClip("coffeesound", 0.56, 0.49, 0.2);
  }

  return {
    ready,
    insideElevator,
    recordsNoise() {
      if (disposed || !doorOnly) return;
      // Short bursts of static with a hollow double knock underneath.
      const rate = context.sampleRate;
      const buffer = context.createBuffer(1, Math.floor(rate*.85), rate);
      const samples = buffer.getChannelData(0);
      const gap = .19 + Math.random()*.24;
      const pitch = 680 + Math.random()*240;
      let hiss = 0;
      for (let i=0; i<samples.length; i++) {
        const t = i/rate;
        const age = t<gap ? t : t-gap;
        hiss = .86*hiss + .14*(Math.random()*2-1);
        samples[i] = (Math.sin(pitch*age)*.65 + hiss)*Math.exp(-age*17)
          + hiss*.32*Math.sin(Math.PI*i/samples.length);
      }
      clips.set("records",buffer);
      playClip("records",0,Infinity,.16);
    },
    playDoorPassage,
    playRoomDoor() { playClip("dooropen2", 0, Infinity, 0.28); },
    step() { if (!disposed) playStep(); },
    sip,
    turnPage() { playClip("turnpage", 0, Infinity, 0.3); },
    dispose() {
      if (disposed) return;
      disposed = true;
      insideElevator(false);
      controller.abort();
      clips.clear();
    },
  };
}
