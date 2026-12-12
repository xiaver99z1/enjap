import {
  ALLOWED_AVATAR_MIME_TYPES,
  AVATAR_LIMITS,
  isSafeAvatarImage,
} from "@/lib/validation/profile";

export interface ProcessedAvatarResult {
  dataUrl: string;
  width: number;
  height: number;
  approxBytes: number;
}

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_AVATAR_MIME_TYPES);

async function hasSupportedImageSignature(file: File): Promise<boolean> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (header.length < 4) {
    return false;
  }

  // PNG: 89 50 4E 47
  const isPng =
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47;
  // JPEG: FF D8 FF
  const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  // GIF: GIF8
  const isGif =
    header[0] === 0x47 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x38;
  // WebP: RIFF....WEBP
  const isWebp =
    header.length >= 12 &&
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50;

  return isPng || isJpeg || isGif || isWebp;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error("Selected file could not be decoded as a valid image."));
    img.src = src;
  });
}

function encodeSquareCanvas(
  img: HTMLImageElement,
  targetSize: number,
  mimeType: "image/webp" | "image/jpeg",
  quality: number,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize image processor in this browser.");
  }

  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = Math.floor((img.naturalWidth - side) / 2);
  const sy = Math.floor((img.naturalHeight - side) / 2);

  if (mimeType === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetSize, targetSize);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

  return canvas.toDataURL(mimeType, quality);
}

/**
 * Validates that a selected File is a real raster image, center-crops it 1:1,
 * and resizes/compresses it to fit cleanly as a user avatar data URL.
 */
export async function processAvatarFile(
  file: File,
): Promise<ProcessedAvatarResult> {
  if (!ALLOWED_MIME_SET.has(file.type)) {
    throw new Error(
      "Only image files are allowed (PNG, JPG, WebP, or GIF).",
    );
  }

  if (file.size <= 0) {
    throw new Error("Selected image file is empty.");
  }

  if (file.size > AVATAR_LIMITS.MAX_RAW_FILE_BYTES) {
    throw new Error("Image file must be 10 MB or smaller before compression.");
  }

  const validSignature = await hasSupportedImageSignature(file);
  if (!validSignature) {
    throw new Error(
      "File contents do not match a supported image format (PNG, JPG, WebP, or GIF).",
    );
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    if (img.naturalWidth < 1 || img.naturalHeight < 1) {
      throw new Error("Image dimensions are invalid.");
    }

    const mimeCandidates: Array<"image/webp" | "image/jpeg"> = [
      "image/webp",
      "image/jpeg",
    ];
    const qualitySteps = [0.88, 0.78, 0.68, 0.56];

    for (const targetSize of AVATAR_LIMITS.FALLBACK_PX_STEPS) {
      for (const mime of mimeCandidates) {
        for (const quality of qualitySteps) {
          const dataUrl = encodeSquareCanvas(img, targetSize, mime, quality);
          if (dataUrl.startsWith(`data:${mime}`) && isSafeAvatarImage(dataUrl)) {
            const base64Part = dataUrl.split(",")[1] ?? "";
            const approxBytes = Math.ceil((base64Part.length * 3) / 4);
            return {
              dataUrl,
              width: targetSize,
              height: targetSize,
              approxBytes,
            };
          }
        }
      }
    }

    throw new Error(
      "Image could not be reduced enough for an avatar. Try a simpler image.",
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
