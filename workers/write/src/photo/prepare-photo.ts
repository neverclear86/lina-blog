import { isAnimated } from "./animated";

/** The longest side of a photo in an article. */
const LONGEST_SIDE = 1600;
/** An image that moves is kept as it is up to this size, since it cannot be made smaller here. */
const MOVING_LIMIT = 5 * 1024 * 1024;

/** A photo that cannot be put into an article, with the reason for the author. */
export class PhotoError extends Error {}

type Drawable = {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
};

/**
 * Decodes an image the right way up. `<img>` reads some formats that `createImageBitmap` does not:
 * HEIC on Safari.
 */
async function decode(file: Blob): Promise<Drawable> {
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const { width, height } = bitmap;
    return { source: bitmap, width, height, close: () => bitmap.close() };
  } catch {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    const close = () => URL.revokeObjectURL(url);
    try {
      await image.decode();
    } catch (error) {
      close();
      throw error;
    }
    const { naturalWidth: width, naturalHeight: height } = image;
    return { source: image, width, height, close };
  }
}

function toBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Makes a photo ready for an article: upright, at most {@link LONGEST_SIDE} pixels long, and WebP,
 * or JPEG where the browser cannot write WebP. It is drawn anew, so nothing of its EXIF remains,
 * such as the place where it was taken.
 *
 * @throws {PhotoError} When the browser cannot read the photo, or a moving image is too large.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isAnimated(bytes)) {
    if (file.size > MOVING_LIMIT) {
      throw new PhotoError(
        `「${file.name}」は大きすぎます。動く画像は 5 MB までです。`,
      );
    }
    return file;
  }

  let drawable: Drawable;
  try {
    drawable = await decode(file);
  } catch {
    const kind = file.type || file.name.split(".").at(-1) || "不明";
    throw new PhotoError(
      `「${file.name}」は、このブラウザでは読めない形式です（${kind}）。`,
    );
  }
  try {
    const { source, width, height } = drawable;
    const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (context === null) throw new PhotoError("写真を縮められませんでした。");
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);

    const webp = await toBlob(canvas, "image/webp", 0.8);
    // Safari cannot write WebP and gives a PNG instead.
    if (webp?.type === "image/webp") return webp;
    // JPEG has no transparency, and what is transparent would turn black.
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    const jpeg = await toBlob(canvas, "image/jpeg", 0.82);
    if (jpeg === null) throw new PhotoError("写真を縮められませんでした。");
    return jpeg;
  } finally {
    drawable.close();
  }
}
