// Camera for the iOS and Android app. The browser version is Capture.web.tsx.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { APP_NAME } from '@/lib/brand';
import { fromBase64 } from '@/lib/bytes';

export type Shot = { width: number; quality: number };
export type CaptureHandle = { grab(shot: Shot): Promise<Uint8Array | null> };
export type CaptureProps = {
  ref: React.Ref<CaptureHandle>;
  facing: 'front' | 'back';
  onReady(): void;
  onError(message: string): void;
};

export function Capture({ ref, facing, onReady, onError }: CaptureProps) {
  const [permission, ask] = useCameraPermissions();
  const camera = useRef<CameraView>(null);

  useEffect(() => {
    if (!permission || permission.granted) return;
    if (permission.canAskAgain) ask();
    else onError(`${APP_NAME} cannot use the camera. Turn it on in Settings > ${APP_NAME} > Camera.`);
  }, [permission]);

  useImperativeHandle(ref, () => ({
    async grab({ width, quality }) {
      const photo = await camera.current?.takePictureAsync({ quality: 0.6, shutterSound: false });
      if (!photo) return null;
      const image = await ImageManipulator.manipulate(photo.uri).resize({ width }).renderAsync();
      const { base64 } = await image.saveAsync({ base64: true, compress: quality, format: SaveFormat.JPEG });
      return base64 ? fromBase64(base64) : null;
    },
  }));

  if (!permission?.granted) return null;
  return (
    <CameraView
      ref={camera}
      style={StyleSheet.absoluteFill}
      facing={facing}
      mirror={facing === 'front'}
      animateShutter={false}
      onCameraReady={onReady}
      onMountError={(e) => onError(e.message)}
    />
  );
}
