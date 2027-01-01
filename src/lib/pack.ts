// A timelapse is stored as one file holding its JPEG frames back to back:
//   'KTL1' | header length (uint32 LE) | header JSON | frame bytes…
// One file means one upload, one download, and playback without a video encoder,
// so it behaves the same in a browser and in the iOS app.
//
// The header may also say how many frames to hold a picture for, which is how a
// photo stays on screen without being stored many times.
//
// Text over a clip is in the header too, as runs of frames, so it stays sharp and
// the pictures are never changed.
export type Say = { text: string; y: number };
export type Frame = { t: number; jpeg: Uint8Array; hold?: number; say?: Say };

const MAGIC = 0x314c544b; // 'KTL1'
export const FPS = 12;
/** Nothing stays on screen for longer than this many frames: 30 seconds. */
export const MAX_HOLD = 30 * FPS;

type Run = Say & { from: number; n: number };
const runsOf = (frames: Frame[]): Run[] => {
  const runs: Run[] = [];
  frames.forEach((f, i) => {
    if (!f.say) return;
    const last = runs[runs.length - 1];
    if (last && last.from + last.n === i && last.text === f.say.text && last.y === f.say.y) last.n++;
    else runs.push({ ...f.say, from: i, n: 1 });
  });
  return runs;
};

export function pack(frames: Frame[]): Uint8Array {
  const say = runsOf(frames);
  const header = new TextEncoder().encode(
    JSON.stringify({ t: frames.map((f) => Math.round(f.t)), size: frames.map((f) => f.jpeg.length), ...(frames.some((f) => f.hold) && { hold: frames.map((f) => f.hold ?? 1) }), ...(say.length && { say }) }),
  );
  const out = new Uint8Array(8 + header.length + frames.reduce((n, f) => n + f.jpeg.length, 0));
  const view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, header.length, true);
  out.set(header, 8);
  let at = 8 + header.length;
  for (const f of frames) {
    out.set(f.jpeg, at);
    at += f.jpeg.length;
  }
  return out;
}

export function unpack(buf: ArrayBuffer): Frame[] {
  const view = new DataView(buf);
  if (buf.byteLength < 8 || view.getUint32(0, true) !== MAGIC) throw new Error('This clip is damaged');
  const start = 8 + view.getUint32(4, true);
  const { t, size, hold, say = [] } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, start - 8)));
  let at = start;
  return size.flatMap((n: number, i: number) => {
    const jpeg = new Uint8Array(buf, at, n);
    at += n;
    const run = (say as Run[]).find((r) => i >= r.from && i < r.from + r.n);
    const words = run && { say: { text: String(run.text).slice(0, 80), y: Math.min(1, Math.max(0, Number(run.y) || 0)) } };
    return Array.from({ length: Math.min(hold?.[i] ?? 1, MAX_HOLD) }, () => ({ t: t[i], jpeg, ...words }));
  });
}

const MAX_FRAMES = 120;

/** Repeats held pictures, the way a saved file plays. */
export const held = (frames: Frame[]): Frame[] =>
  frames.flatMap(({ hold = 1, ...f }) => Array.from({ length: Math.min(hold, MAX_HOLD) }, () => f));

/**
 * Keeps a workout of any length at 60-120 evenly spaced frames: when full, drop
 * every second frame and shoot half as often from then on.
 */
export class Lapse {
  frames: Frame[] = [];
  interval = 1;

  due(elapsed: number) {
    const last = this.frames[this.frames.length - 1];
    return !last || elapsed - last.t >= this.interval;
  }
  /** Returns the frames it dropped, so a saved draft can drop them too. */
  add(frame: Frame): Frame[] {
    this.frames.push(frame);
    if (this.frames.length < MAX_FRAMES) return [];
    const dropped = this.frames.filter((_, i) => i % 2 === 1);
    this.frames = this.frames.filter((_, i) => i % 2 === 0);
    this.interval *= 2;
    return dropped;
  }
  static restore(frames: Frame[], interval: number) {
    const l = new Lapse();
    l.frames = frames;
    l.interval = interval;
    return l;
  }
}
