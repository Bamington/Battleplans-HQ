/**
 * TexturePicker.tsx — Chooses an image that will be TILED as a background
 *
 * The sibling of BannerPicker for images that repeat rather than sit once:
 * BattlePack's event-theme textures, set in the Theme Editor.
 *
 * NOTHING IS CROPPED. A tile's edges are what meet the next tile, so cutting
 * any of it off is the surest way to make a seamless texture seam. The image
 * keeps its shape and is only scaled down, its longer side to OUTPUT_MAX px,
 * and re-saved as a JPEG — a 4096px source lands at a few hundred KB.
 *
 * THE FRAME SHOWS IT TILED, at full strength: 3×3 repeats, so a seam or a
 * baked-in shadow at the edges shows up as a grid here, before it shows up on
 * every event that uses it.
 *
 * Like BannerPicker it does NOT upload. The Blob goes to `onChange` and the
 * parent uploads on save, so abandoning the form leaves nothing in storage.
 *
 * USAGE:
 *   const [pending, setPending] = useState<Blob | null | undefined>(undefined);
 *
 *   <TexturePicker label="Background" currentUrl={theme.texture} onChange={setPending} />
 *
 *   // undefined → untouched, Blob → upload it, null → clear it
 */

import { useEffect, useRef, useState } from 'react';
import Button from './Button';
import Gallery from '../icons/Gallery';
import { friendlyError } from '../lib/errors';

// ── Constants ────────────────────────────────────────────────────────────────

const ACCEPTED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
/** Guard on the *input* file. Texture sources are big: 4096px PNGs run ~26 MB. */
const MAX_FILE_SIZE = 40 * 1024 * 1024;
/** The longer side after scaling. A tile is shown at 400px, or 1600px at most. */
const OUTPUT_MAX = 1024;
const JPEG_QUALITY = 0.8;

// ── Image helpers ────────────────────────────────────────────────────────────

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image.'));
    img.src = src;
  });
}

/** The whole image, scaled so its longer side is at most OUTPUT_MAX, as a JPEG. */
function scaleToBlob(img: HTMLImageElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const k = Math.min(1, OUTPUT_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width  = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    const ctx = canvas.getContext('2d');
    if (!ctx) { reject(new Error('Canvas context unavailable')); return; }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Could not process that image.'))),
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

// ── Types ────────────────────────────────────────────────────────────────────

export interface TexturePickerProps {
  /** Field label above the frame. */
  label?: string;
  /** Public URL of the already-saved texture, if any. */
  currentUrl?: string | null;
  /** Shown under the frame — say what makes a good tile. */
  hint?: string;
  /**
   * Fires when the selection changes:
   *   Blob → a new texture awaiting upload
   *   null → the user removed the texture
   */
  onChange: (value: Blob | null) => void;
  /** Greys out the controls (e.g. while the parent form is saving). */
  disabled?: boolean;
}

// ── Component ────────────────────────────────────────────────────────────────

export default function TexturePicker({
  label = 'Background texture',
  currentUrl,
  hint,
  onChange,
  disabled = false,
}: TexturePickerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removed,    setRemoved]    = useState(false);
  const [busy,       setBusy]       = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  // A different saved texture (another theme opened) resets what is shown.
  useEffect(() => { setPreviewUrl(null); setRemoved(false); setError(null); }, [currentUrl]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const shownUrl = previewUrl ?? (removed ? null : currentUrl) ?? null;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset immediately so re-picking the same file still fires onChange.
    e.target.value = '';
    if (!file) return;

    setError(null);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError('Please choose a JPEG, PNG or WebP image.');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError('That image is over 40 MB. Please choose a smaller one.');
      return;
    }

    const src = URL.createObjectURL(file);
    setBusy(true);
    try {
      const blob = await scaleToBlob(await loadImage(src));
      setPreviewUrl(URL.createObjectURL(blob));
      setRemoved(false);
      onChange(blob);
    } catch (err) {
      setError(friendlyError(err, 'Could not read that image.'));
    } finally {
      URL.revokeObjectURL(src);
      setBusy(false);
    }
  }

  function handleRemove() {
    setPreviewUrl(null);
    setRemoved(true);
    setError(null);
    onChange(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="font-body text-sm font-medium text-gray-300">{label}</label>

      {/* Three repeats each way, at full strength: seams show as a grid. */}
      <div
        className="relative w-full aspect-square rounded-lg overflow-hidden bg-gray-950 border border-gray-700"
        style={shownUrl ? {
          backgroundImage: `url("${shownUrl}")`,
          backgroundSize: '33.333% 33.333%',
          backgroundRepeat: 'repeat',
        } : undefined}
      >
        {!shownUrl && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-gray-600">
            <Gallery className="w-6 h-6" />
            <span className="font-body text-xs">{busy ? 'Working…' : 'No texture yet'}</span>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(',')}
        className="hidden"
        onChange={handleFile}
      />

      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="xs"
          variant="outline"
          color="secondary"
          disabled={disabled || busy}
          onClick={() => fileInputRef.current?.click()}
        >
          {busy ? 'Working…' : shownUrl ? 'Change' : 'Upload'}
        </Button>
        {shownUrl && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            color="secondary"
            disabled={disabled || busy}
            onClick={handleRemove}
          >
            Remove
          </Button>
        )}
      </div>

      {hint && !error && <p className="font-body text-xs text-gray-500">{hint}</p>}
      {error && <p className="font-body text-sm text-red-400">{error}</p>}
    </div>
  );
}
