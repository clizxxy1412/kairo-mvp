import type { Frame } from './pack';
import type { Music } from './types';

export type ClipInfo = { workout: string; music?: Music | null };
/** plain leaves the app's name off, and sharp saves in 1080p. Both come with Premium. */
export type ExportLook = { plain?: boolean; sharp?: boolean };
export type Exported = { file: File; share(): Promise<void> };

/** Saving a clip as a video works in the browser version for now. */
export const canExport = () => false;
export async function exportClip(_frames: Frame[], _info: ClipInfo, _look?: ExportLook): Promise<Exported> {
  throw new Error('Saving videos is not in the app yet');
}
