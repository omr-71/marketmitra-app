const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_ENCODED_CHARACTERS = 4_500_000;
const MAX_DIMENSION_PX = 1280;
const MIN_DIMENSION_PX = 64;

const EXPLICIT_NON_IMAGE_PREFIXES = ["video/", "audio/", "text/", "font/", "model/"];
const EXPLICIT_NON_IMAGE_MIMES = new Set([
  "application/pdf",
  "application/zip",
  "application/json",
  "application/xml",
  "application/msword",
]);

export function validateCropImageFile(
  file: File,
): "empty" | "too_large" | "unsupported" | null {
  if (!file || file.size === 0) return "empty";
  if (file.size > MAX_UPLOAD_BYTES) return "too_large";

  // Android Photo Picker / Capacitor WebView frequently returns empty file.type ("")
  // or "application/octet-stream" for valid gallery images. Only reject explicitly
  // non-image MIME types upfront; validate everything else by real image decoding.
  const mime = (file.type || "").trim().toLowerCase();
  if (mime) {
    if (
      EXPLICIT_NON_IMAGE_MIMES.has(mime) ||
      EXPLICIT_NON_IMAGE_PREFIXES.some((prefix) => mime.startsWith(prefix))
    ) {
      return "unsupported";
    }
    if (!mime.startsWith("image/") && mime !== "application/octet-stream") {
      return "unsupported";
    }
  }

  return null;
}

type DecodedImageSource = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error("IMAGE_DECODE_FAILED"));
      }
    };
    img.onerror = () => reject(new Error("IMAGE_DECODE_FAILED"));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string" && reader.result.length > 0) {
        resolve(reader.result);
      } else {
        reject(new Error("IMAGE_DECODE_FAILED"));
      }
    };
    reader.onerror = () => reject(new Error("IMAGE_DECODE_FAILED"));
    reader.readAsDataURL(file);
  });
}

async function decodeCropImageFile(file: File): Promise<DecodedImageSource> {
  // Tier 1: createImageBitmap with EXIF orientation
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fall through to options-free createImageBitmap
    }

    // Tier 2: createImageBitmap without options (older Android WebViews)
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fall through to HTMLImageElement decoders
    }
  }

  // Tier 3a: HTMLImageElement via Object URL
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadHtmlImage(objectUrl);
      return {
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      };
    } catch {
      URL.revokeObjectURL(objectUrl);
    }
  }

  // Tier 3b: HTMLImageElement via FileReader data URL (handles Android content:// quirks)
  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadHtmlImage(rawDataUrl);
  return {
    source: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    cleanup: () => {},
  };
}

export async function toCompactCropImageDataUrl(file: File): Promise<string> {
  const validationError = validateCropImageFile(file);
  if (validationError === "empty") throw new Error("IMAGE_EMPTY");
  if (validationError === "too_large") throw new Error("IMAGE_TOO_LARGE");
  if (validationError === "unsupported") throw new Error("UNSUPPORTED_IMAGE");

  const decoded = await decodeCropImageFile(file);
  try {
    if (decoded.width < MIN_DIMENSION_PX || decoded.height < MIN_DIMENSION_PX) {
      throw new Error("IMAGE_TOO_SMALL");
    }
    if (decoded.width * decoded.height > 60_000_000) {
      throw new Error("IMAGE_TOO_LARGE");
    }

    let scale = Math.min(1, MAX_DIMENSION_PX / Math.max(decoded.width, decoded.height));
    const qualities = [0.88, 0.82, 0.76, 0.7, 0.64];

    for (let attempt = 0; attempt < qualities.length; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(MIN_DIMENSION_PX, Math.round(decoded.width * scale));
      canvas.height = Math.max(MIN_DIMENSION_PX, Math.round(decoded.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("IMAGE_DECODE_FAILED");

      // Paint white background first so transparent PNG/WebP images convert cleanly to JPEG
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);

      const quality = qualities[attempt] ?? 0.64;
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.startsWith("data:image/jpeg;base64,") && dataUrl.length <= MAX_ENCODED_CHARACTERS) {
        return dataUrl;
      }
      scale *= 0.8;
    }

    throw new Error("IMAGE_TOO_LARGE");
  } finally {
    decoded.cleanup();
  }
}
