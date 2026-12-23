// Turns a timelapse into a video file with the timer and Kairo's name on it, to
// post on TikTok or Instagram. Runs on the phone, so it costs no server time.
import { color, font } from '@/ui/theme';
import { clock } from './dates';
import type { ClipInfo, Exported } from './exportClip';
import { FPS, type Frame } from './pack';
import { colorOf } from './workouts';

const TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
const pickType = () => (typeof MediaRecorder === 'undefined' ? undefined : TYPES.find((t) => MediaRecorder.isTypeSupported(t)));

export const canExport = () => !!pickType() && 'captureStream' in HTMLCanvasElement.prototype;

export async function exportClip(frames: Frame[], info: ClipInfo): Promise<Exported> {
  const type = pickType();
  if (!type) throw new Error('This browser cannot save videos');
  const images = await Promise.all(frames.map((f) => createImageBitmap(new Blob([f.jpeg as BlobPart], { type: 'image/jpeg' }))));
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 1280;
  const g = c.getContext('2d')!;
  const draw = (i: number) => {
    g.drawImage(images[i], 0, 0, c.width, c.height);
    const shade = g.createLinearGradient(0, 900, 0, 1280);
    shade.addColorStop(0, '#00000000');
    shade.addColorStop(1, '#000000CC');
    g.fillStyle = shade;
    g.fillRect(0, 900, c.width, 380);
    g.fillStyle = color.chalk;
    g.font = `120px ${font.heavy}`;
    g.fillText(clock(frames[i].t), 44, 1150);
    g.font = `44px ${font.bold}`;
    g.fillText(info.workout, 82, 1220);
    g.textAlign = 'right';
    g.fillText('Kairo', 676, 1220);
    g.textAlign = 'left';
    g.fillStyle = colorOf(info.workout);
    g.beginPath();
    g.arc(60, 1205, 13, 0, 7);
    g.fill();
  };
  draw(0);

  const recorder = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 5_000_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  const stopped = new Promise((r) => (recorder.onstop = r));
  recorder.start();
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
  await stopped;
  images.forEach((i) => i.close());

  const plain = type.split(';')[0];
  const file = new File(parts, `kairo-${info.workout.toLowerCase().replace(/\W+/g, '-')}.${plain.split('/')[1]}`, { type: plain });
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
