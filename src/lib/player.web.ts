// Web Audio rather than an <audio> tag: iPhones ignore volume on the tag, and an
// export needs the sound as a stream.
import { library } from './music';
import type { Playing } from './player';
import type { Music } from './types';

let context: AudioContext | undefined;
const files = new Map<string, Promise<AudioBuffer>>();

const audio = () => (context ??= new AudioContext());
function load(track: string) {
  let file = files.get(track);
  if (!file) {
    file = fetch(library.url(track)).then(async (r) => {
      if (!r.ok) throw new Error('That track did not load');
      return audio().decodeAudioData(await r.arrayBuffer());
    });
    file.catch(() => files.delete(track));
    files.set(track, file);
  }
  return file;
}

/** Starts a track on an output, looping. Browsers allow sound only after a tap somewhere on the page. */
function begin(music: Music, output: AudioNode, buffer: AudioBuffer) {
  const source = audio().createBufferSource();
  const gain = audio().createGain();
  source.buffer = buffer;
  source.loop = true;
  gain.gain.value = music.volume;
  source.connect(gain).connect(output);
  source.start(0, music.start % buffer.duration);
  return { source, gain };
}

export function play(music: Music): Playing {
  let on: ReturnType<typeof begin> | null = null;
  let volume = music.volume;
  let stopped = false;
  audio().resume().catch(() => {});
  load(music.track).then((buffer) => {
    if (!stopped) on = begin({ ...music, volume }, audio().destination, buffer);
  }, (e) => console.warn(e));
  return {
    stop() {
      stopped = true;
      on?.source.stop();
      on?.gain.disconnect();
      on = null;
    },
    setVolume(v) {
      volume = v;
      if (on) on.gain.gain.value = v;
    },
  };
}

/** The music as a sound track for a video that is being recorded. */
export async function soundTrack(music: Music) {
  const buffer = await load(music.track);
  await audio().resume();
  const out = audio().createMediaStreamDestination();
  return {
    tracks: out.stream.getAudioTracks(),
    start() {
      const { source } = begin(music, out, buffer);
      return () => source.stop();
    },
  };
}
