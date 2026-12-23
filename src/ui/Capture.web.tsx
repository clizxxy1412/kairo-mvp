import { useEffect, useImperativeHandle, useRef } from 'react';
import type { CaptureProps } from './Capture';

const RATIO = 16 / 9;

function reason(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError') return 'Camera access is off for this site. Allow it in your browser settings, then reload.';
  if (name === 'NotFoundError') return 'No camera found on this device.';
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it and try again.';
  return 'The camera did not start. Reload and try again.';
}

export function Capture({ ref, facing, onReady, onError }: CaptureProps) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let stopped = false;
    const start = async () => {
      stream?.getTracks().forEach((t) => t.stop());
      try {
        if (!navigator.mediaDevices) throw new Error('insecure page');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: facing === 'front' ? 'user' : 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (stopped || !video.current) return stream.getTracks().forEach((t) => t.stop());
        video.current.srcObject = stream;
        await video.current.play();
        onReady();
      } catch (e) {
        if (!stopped) onError(reason(e));
      }
    };
    // Phones cut the camera when the app goes to the background; reopen it on return.
    const back = () => {
      if (document.visibilityState === 'visible' && stream?.getTracks().some((t) => t.readyState === 'ended')) start();
      else if (document.visibilityState === 'visible') video.current?.play().catch(() => {});
    };
    start();
    document.addEventListener('visibilitychange', back);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', back);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  useImperativeHandle(ref, () => ({
    async grab({ width, quality }) {
      const v = video.current;
      if (!v?.videoWidth || v.paused || v.ended) return null;
      // Centre-crop whatever the camera gives us to a phone-shaped 9:16.
      const vw = v.videoWidth;
      const vh = v.videoHeight;
      const cw = Math.min(vw, vh / RATIO);
      const ch = cw * RATIO;
      const c = (canvas.current ??= document.createElement('canvas'));
      c.width = Math.round(Math.min(width, cw));
      c.height = Math.round(c.width * RATIO);
      const g = c.getContext('2d')!;
      if (facing === 'front') {
        g.translate(c.width, 0);
        g.scale(-1, 1);
      }
      g.drawImage(v, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality));
      return blob && new Uint8Array(await blob.arrayBuffer());
    },
  }));

  return (
    <video
      ref={video}
      playsInline
      muted
      style={{
        position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover',
        transform: facing === 'front' ? 'scaleX(-1)' : undefined,
      }}
    />
  );
}
