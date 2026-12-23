import type { Frame } from './pack';

export type ClipInfo = { workout: string; username: string };
export type Exported = { file: File; share(): Promise<void> };

/** Saving a clip as a video works in the browser version for now. */
export const canExport = () => false;
export async function exportClip(_frames: Frame[], _info: ClipInfo): Promise<Exported> {
  throw new Error('Saving videos is not in the app yet');
}
