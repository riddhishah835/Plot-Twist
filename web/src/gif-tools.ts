/**
 * Gets a player's picture or GIF ready to send. Everything is redrawn on the
 * phone: that shrinks it, removes hidden details such as where a photo was
 * taken, and lets the frames be checked for flashing.
 */
import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import { decompressFrames, parseGIF } from 'gifuct-js';

const SIZE = 220;
const MAX_FRAMES = 40;
const MAX_FILE = 12_000_000;

export type GifProblem = 'unreadable' | 'flashes' | 'too-big';

interface Frame {
  pixels: Uint8ClampedArray;
  /** Milliseconds on screen. */
  delay: number;
}

export async function prepareGif(file: File, maxKb: number): Promise<ArrayBuffer | { problem: GifProblem }> {
  if (file.size > MAX_FILE) return { problem: 'too-big' };
  let frames: Frame[];
  try {
    frames = file.type === 'image/gif' ? readGif(await file.arrayBuffer()) : await readPicture(file);
  } catch {
    return { problem: 'unreadable' };
  }
  if (frames.length === 0) return { problem: 'unreadable' };
  if (tooFlashy(frames)) return { problem: 'flashes' };
  // Drop every other frame until it fits.
  for (let kept = thin(frames, MAX_FRAMES); ; kept = thin(kept, Math.floor(kept.length / 2))) {
    const data = write(kept);
    if (data.byteLength <= maxKb * 1024) return data;
    if (kept.length <= 2) return { problem: 'too-big' };
  }
}

function canvas(width: number, height: number): CanvasRenderingContext2D {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element.getContext('2d', { willReadFrequently: true })!;
}

/** Fits a picture inside the square, on white. */
function shrink(source: CanvasImageSource, width: number, height: number): Uint8ClampedArray {
  const small = canvas(SIZE, SIZE);
  small.fillStyle = '#fff';
  small.fillRect(0, 0, SIZE, SIZE);
  const scale = Math.min(SIZE / width, SIZE / height);
  small.drawImage(source, (SIZE - width * scale) / 2, (SIZE - height * scale) / 2, width * scale, height * scale);
  return small.getImageData(0, 0, SIZE, SIZE).data;
}

async function readPicture(file: File): Promise<Frame[]> {
  const image = await createImageBitmap(file);
  return [{ pixels: shrink(image, image.width, image.height), delay: 100 }];
}

function readGif(data: ArrayBuffer): Frame[] {
  const gif = parseGIF(data);
  const { width, height } = gif.lsd;
  if (width * height > 4_000_000) throw new Error('too large');
  const full = canvas(width, height);
  return decompressFrames(gif, true).slice(0, 300).map((frame) => {
    const { dims, patch, disposalType } = frame;
    const before = disposalType === 3 ? full.getImageData(0, 0, width, height) : null;
    const part = canvas(dims.width, dims.height);
    part.putImageData(new ImageData(new Uint8ClampedArray(patch), dims.width, dims.height), 0, 0);
    full.drawImage(part.canvas, dims.left, dims.top);
    const pixels = shrink(full.canvas, width, height);
    if (disposalType === 2) full.clearRect(dims.left, dims.top, dims.width, dims.height);
    if (before) full.putImageData(before, 0, 0);
    // Browsers treat very short delays as a tenth of a second.
    return { pixels, delay: frame.delay < 20 ? 100 : frame.delay };
  });
}

function thin(frames: Frame[], most: number): Frame[] {
  const step = Math.ceil(frames.length / Math.max(1, most));
  return frames.filter((_, i) => i % step === 0).map((frame, i) => ({
    ...frame, delay: frames.slice(i * step, (i + 1) * step).reduce((sum, f) => sum + f.delay, 0),
  }));
}

function write(frames: Frame[]): ArrayBuffer {
  const gif = GIFEncoder();
  for (const { pixels, delay } of frames) {
    const palette = quantize(pixels, 64);
    gif.writeFrame(applyPalette(pixels, palette), SIZE, SIZE, { palette, delay });
  }
  gif.finish();
  return gif.bytes().slice().buffer as ArrayBuffer;
}

const CELLS = 10;

/** Brightness (0 to 1) and strong redness of each part of a frame. */
function measure({ pixels }: Frame): { light: number; red: number }[] {
  const cells = Array.from({ length: CELLS * CELLS }, () => ({ light: 0, red: 0, n: 0 }));
  const linear = (v: number) => (v / 255) ** 2.2;
  for (let y = 0; y < SIZE; y += 4) {
    for (let x = 0; x < SIZE; x += 4) {
      const at = (y * SIZE + x) * 4;
      const [r, g, b] = [linear(pixels[at]!), linear(pixels[at + 1]!), linear(pixels[at + 2]!)];
      const cell = cells[Math.floor((y * CELLS) / SIZE) * CELLS + Math.floor((x * CELLS) / SIZE)]!;
      cell.light += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      cell.red += Math.max(0, r - g - b);
      cell.n++;
    }
  }
  return cells.map(({ light, red, n }) => ({ light: light / n, red: red / n }));
}

/**
 * Follows the web's seizure guidance: no more than three flashes in any second
 * over a quarter of the picture. A flash is a pair of opposite jumps in
 * brightness, or in strong red.
 */
export function tooFlashy(frames: Frame[]): boolean {
  if (frames.length < 2) return false;
  const measured = frames.map(measure);
  // Play it twice, because GIFs loop and the jump back to the start counts too.
  const jumps: number[][] = Array.from({ length: CELLS * CELLS }, () => []);
  for (const kind of ['light', 'red'] as const) {
    const threshold = kind === 'light' ? 0.1 : 0.2;
    for (let cell = 0; cell < CELLS * CELLS; cell++) {
      let extreme = measured[0]![cell]![kind];
      let direction = 0;
      let time = 0;
      const times: number[] = [];
      for (let i = 1; i <= frames.length * 2; i++) {
        time += frames[(i - 1) % frames.length]!.delay;
        const value = measured[i % frames.length]![cell]![kind];
        const change = value - extreme;
        if (Math.abs(change) >= threshold && Math.sign(change) !== direction) {
          times.push(time);
          direction = Math.sign(change);
          extreme = value;
        } else if (direction !== 0 && Math.sign(change) === direction) extreme = value;
      }
      if (times.length > jumps[cell]!.length) jumps[cell] = times;
    }
  }
  // Seven jumps inside a second is more than three flashes.
  const flashing = jumps.filter((times) => times.some((t, i) => i >= 6 && t - times[i - 6]! < 1000));
  return flashing.length >= (CELLS * CELLS) / 4;
}
