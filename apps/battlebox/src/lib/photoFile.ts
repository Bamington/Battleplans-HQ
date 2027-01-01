/**
 * photoFile.ts — A photo from someone's camera, made ready to read and keep:
 * shrunk, turned the right way up, and saved as a JPEG. Redrawing it also
 * drops what a phone hides in a photo, like where it was taken.
 */

/** Big enough for the small print on a box, small enough to send from a phone. */
const LONG_EDGE = 2000;
const THUMB_EDGE = 320;

/** Carries a message fit to show the user. */
export class PhotoFileError extends Error {}

export interface PreparedPhoto {
  id: string;
  /** What's read, and what's kept if it becomes a cover. */
  file: File;
  /** A small copy for the screen. Revoke it when done. */
  preview: string;
}

const draw = (img: HTMLImageElement, edge: number, quality: number): Promise<Blob | null> => {
  const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  // JPEG has no see-through, and would make it black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
};

/** The same photo picked twice has the same id. */
export const photoId = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new PhotoFileError(`We couldn’t open “${file.name}”. Save it as a JPEG or PNG and try again.`);
    });
    const [full, thumb] = [await draw(img, LONG_EDGE, 0.85), await draw(img, THUMB_EDGE, 0.8)];
    if (!full || !thumb) throw new PhotoFileError(`We couldn’t open “${file.name}”. Try a smaller copy of it.`);
    return { id: photoId(file), file: new File([full], 'photo.jpg', { type: 'image/jpeg' }), preview: URL.createObjectURL(thumb) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
