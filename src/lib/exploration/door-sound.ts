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
