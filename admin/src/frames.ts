/** Pictures sit this tall at most. Enough to see lace up close without slowing phones. */
const HEIGHT = 1200;
export const VIDEO_FRAMES = 36;

function toJpeg(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const scale = Math.min(1, HEIGHT / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('video_unreadable'))), 'image/jpeg', 0.84));
}

const once = (target: EventTarget, name: string, ms = 15_000) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('video_unreadable')), ms);
  target.addEventListener(name, () => {
    clearTimeout(timer);
    resolve();
  }, { once: true });
  target.addEventListener('error', () => {
    clearTimeout(timer);
    reject(new Error('video_unreadable'));
  }, { once: true });
});

/**
 * Cuts a video of one circle round the piece into evenly spaced pictures, on the
 * staff member's own device. Nothing is sent until they save.
 */
export async function framesFromVideo(file: File, onStep: (done: number, total: number) => void, count = VIDEO_FRAMES): Promise<Blob[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await once(video, 'loadeddata');
    // Some phone recordings report no length until asked to jump to the end.
    if (!Number.isFinite(video.duration)) {
      video.currentTime = 1e7;
      await once(video, 'seeked');
    }
    const length = video.duration;
    if (!Number.isFinite(length) || length <= 0 || !video.videoWidth) throw new Error('video_unreadable');
    const frames: Blob[] = [];
    for (let i = 0; i < count; i++) {
      video.currentTime = ((i + 0.5) / count) * length;
      await once(video, 'seeked');
      frames.push(await toJpeg(video, video.videoWidth, video.videoHeight));
      onStep(i + 1, count);
    }
    return frames;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Photos taken around the piece, in the order the camera named them. */
export async function framesFromPhotos(files: File[], onStep: (done: number, total: number) => void): Promise<Blob[]> {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.lastModified - b.lastModified);
  const frames: Blob[] = [];
  for (const [i, file] of sorted.entries()) {
    const image = await createImageBitmap(file).catch(() => {
      throw new Error('not_a_jpeg');
    });
    frames.push(await toJpeg(image, image.width, image.height));
    image.close();
    onStep(i + 1, sorted.length);
  }
  return frames;
}
