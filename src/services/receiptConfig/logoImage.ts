// Prepares a logo for an 80 mm thermal head (203 dpi, about 480 dots for the
// largest size): trimmed, white background, greyscale, light PNG.
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const MAX_WIDTH = 480;
const MAX_HEIGHT = 256;
export const ACCEPTED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

const toPng = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) =>
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Image illisible."))), "image/png"));

export async function prepareLogo(file: File): Promise<Blob> {
  if (!ACCEPTED_LOGO_TYPES.includes(file.type)) throw new Error("Choisissez une image PNG, JPEG ou WebP.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("Image trop lourde : 8 Mo au maximum.");
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("Image illisible ou endommagée."); });
  try {
    if (bitmap.width < 16 || bitmap.height < 16) throw new Error("Image trop petite.");
    // First pass at a modest size to find the drawing inside its margins.
    const probe = document.createElement("canvas");
    const probeScale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
    probe.width = Math.max(1, Math.round(bitmap.width * probeScale));
    probe.height = Math.max(1, Math.round(bitmap.height * probeScale));
    const probeContext = probe.getContext("2d", { willReadFrequently: true })!;
    probeContext.fillStyle = "#fff";
    probeContext.fillRect(0, 0, probe.width, probe.height);
    probeContext.drawImage(bitmap, 0, 0, probe.width, probe.height);
    const { data } = probeContext.getImageData(0, 0, probe.width, probe.height);
    let [left, top, right, bottom] = [probe.width, probe.height, -1, -1];
    for (let y = 0; y < probe.height; y += 1) {
      for (let x = 0; x < probe.width; x += 1) {
        const i = (y * probe.width + x) * 4;
        if (Math.min(data[i], data[i + 1], data[i + 2]) > 244) continue;
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
    if (right < 0) throw new Error("L'image est entièrement blanche : rien ne serait imprimé.");
    const box = { x: Math.max(0, left - 1) / probeScale, y: Math.max(0, top - 1) / probeScale, w: 0, h: 0 };
    box.w = Math.min(bitmap.width - box.x, (right - left + 3) / probeScale);
    box.h = Math.min(bitmap.height - box.y, (bottom - top + 3) / probeScale);

    for (let scale = Math.min(1, MAX_WIDTH / box.w, MAX_HEIGHT / box.h); ; scale *= .7) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(16, Math.round(box.w * scale));
      canvas.height = Math.max(16, Math.round(box.h * scale));
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      const pixels = image.data;
      for (let i = 0; i < pixels.length; i += 4) {
        const grey = .299 * pixels[i] + .587 * pixels[i + 1] + .114 * pixels[i + 2];
        // 16 grey levels: indistinguishable on thermal paper, far lighter.
        pixels[i] = pixels[i + 1] = pixels[i + 2] = grey > 244 ? 255 : Math.round(grey / 17) * 17;
      }
      context.putImageData(image, 0, 0);
      const blob = await toPng(canvas);
      if (blob.size <= 140 * 1024 || canvas.width < 120) return blob;
    }
  } finally {
    bitmap.close();
  }
}
