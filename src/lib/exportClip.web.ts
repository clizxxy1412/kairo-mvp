// Turns a timelapse into a video file with the timer and the app's name on it, to
// post on TikTok or Instagram. Runs on the phone, so it costs no server time.
import { SAY } from '@/ui/say';
import { color, font, radius, type as textStyle } from '@/ui/theme';
import { APP_NAME } from './brand';
import { clock } from './dates';
import type { ClipInfo, Exported, ExportLook } from './exportClip';
import { isTrack } from './music';
import { soundTrack } from './player.web';
import { FPS, type Frame, type Say } from './pack';

/** Everything is drawn on this grid, whatever size the video is. */
const W = 720;
const H = 1280;

const TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
const WITH_SOUND = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'];
const pickType = (types = TYPES) => (typeof MediaRecorder === 'undefined' ? undefined : types.find((t) => MediaRecorder.isTypeSupported(t)));

export const canExport = () => !!pickType() && 'captureStream' in HTMLCanvasElement.prototype;

export async function exportClip(frames: Frame[], info: ClipInfo, { plain = false, sharp = false }: ExportLook = {}): Promise<Exported> {
  // A video without its music beats no video, so a sound problem is not fatal.
  const sound = info.music && isTrack(info.music.track) && pickType(WITH_SOUND) ? await soundTrack(info.music).catch(() => null) : null;
  const type = pickType(sound ? WITH_SOUND : TYPES);
  if (!type) throw new Error('This browser cannot save videos');
  const made = new Map<Uint8Array, Promise<ImageBitmap>>();
  const images = await Promise.all(frames.map(({ jpeg }) => {
    if (!made.has(jpeg)) made.set(jpeg, createImageBitmap(new Blob([jpeg as BlobPart], { type: 'image/jpeg' })));
    return made.get(jpeg)!;
  }));
  const c = document.createElement('canvas');
  const size = sharp ? 1.5 : 1;
  c.width = W * size;
  c.height = H * size;
  const g = c.getContext('2d')!;
  g.scale(size, size);
  g.imageSmoothingQuality = 'high';
  const words = ({ text, y }: Say) => {
    // The same measures as src/ui/ClipText.tsx.
    const k = W / SAY.screen;
    const line = textStyle.heading.lineHeight * k;
    g.font = `${textStyle.heading.fontSize * k}px ${textStyle.heading.fontFamily}`;
    const lines = [''];
    for (const word of text.split(/\s+/)) {
      const longer = `${lines[lines.length - 1]} ${word}`.trim();
      if (lines[lines.length - 1] && g.measureText(longer).width > (SAY.widest - 2 * SAY.side) * k) lines.push(word);
      else lines[lines.length - 1] = longer;
    }
    const wide = Math.max(...lines.map((l) => g.measureText(l).width)) + 2 * SAY.side * k;
    const high = lines.length * line + 2 * SAY.above * k;
    const top = y * H - high / 2;
    g.fillStyle = color.onMediaFill;
    g.beginPath();
    g.roundRect((W - wide) / 2, top, wide, high, radius.small * k);
    g.fill();
    g.fillStyle = color.onMedia;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, W / 2, top + SAY.above * k + line * (i + 0.5)));
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
  };
  const draw = (i: number) => {
    g.drawImage(images[i], 0, 0, W, H);
    if (frames[i].say) words(frames[i].say!);
    const shade = g.createLinearGradient(0, 900, 0, 1280);
    shade.addColorStop(0, color.clear);
    shade.addColorStop(1, color.mediaShade);
    g.fillStyle = shade;
    g.fillRect(0, 900, W, 380);
    g.fillStyle = color.onMedia;
    g.font = `104px ${font.bold}`;
    // A day of only photos has no time to count.
    if (frames.some((f) => f.t > 0)) g.fillText(clock(frames[i].t), 44, 1150);
    g.font = `38px ${font.semibold}`;
    g.fillText(info.workout, 46, 1220);
    g.textAlign = 'right';
    if (!plain) g.fillText(APP_NAME, 676, 1220);
    g.textAlign = 'left';
  };
  draw(0);

  const recorder = new MediaRecorder(new MediaStream([...c.captureStream(30).getVideoTracks(), ...(sound?.tracks ?? [])]), { mimeType: type, videoBitsPerSecond: sharp ? 12_000_000 : 5_000_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  const stopped = new Promise((r) => (recorder.onstop = r));
  recorder.start();
  const silence = sound?.start();
  // Short clips loop until the video is at least 4 seconds long.
  const total = Math.max(1, Math.ceil((4 * FPS) / images.length)) * images.length;
  await new Promise<void>((done) => {
    const start = performance.now();
    const timer = setInterval(() => {
      const n = Math.floor(((performance.now() - start) / 1000) * FPS);
      if (n >= total) {
        clearInterval(timer);
        done();
      } else draw(n % images.length);
    }, 1000 / 30);
  });
  recorder.stop();
  silence?.();
  await stopped;
  images.forEach((i) => i.close());

  const kind = type.split(';')[0];
  const file = new File(parts, `${[APP_NAME, ...info.workout.split(/\W+/)].filter(Boolean).join('-').toLowerCase()}.${kind.split('/')[1]}`, { type: kind });
  return {
    file,
    async share() {
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] }).catch((e) => {
          if (e.name !== 'AbortError') throw e;
        });
        return;
      }
      const url = URL.createObjectURL(file);
      Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
  };
}
