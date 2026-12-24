const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_ENCODED_CHARACTERS = 4_500_000;
const MAX_DIMENSION_PX = 896;
const MIN_DIMENSION_PX = 64;

const EXPLICIT_NON_IMAGE_PREFIXES = ["video/", "audio/", "text/", "font/", "model/"];
const EXPLICIT_NON_IMAGE_MIMES = new Set([
  "application/pdf",
  "application/zip",
  "application/json",
  "application/xml",
  "application/msword",
]);

export function validateCropImageFile(file: File): "empty" | "too_large" | "unsupported" | null {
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
    const qualities = [0.78, 0.72, 0.66, 0.6];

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
      if (
        dataUrl.startsWith("data:image/jpeg;base64,") &&
        dataUrl.length <= MAX_ENCODED_CHARACTERS
      ) {
        return dataUrl;
      }
      scale *= 0.8;
    }

    throw new Error("IMAGE_TOO_LARGE");
  } finally {
    decoded.cleanup();
  }
}

export type PhotoQualityIssue = "dark" | "blurry" | "small";

export type PhotoQualityReport = {
  ok: boolean;
  issues: PhotoQualityIssue[];
  meanLuminance: number;
  laplacianVariance: number;
  width: number;
  height: number;
};

/**
 * Pure pixel-buffer photo quality analyzer (0 API tokens, safe to unit-test in Node).
 * Detects dark frames (low luminance), blurry/flat frames (low Laplacian variance),
 * and undersized captures (< 240px on shortest side).
 */
export function analyzeRgbaPhotoQuality(
  rgba: Uint8ClampedArray | number[],
  sampleWidth: number,
  sampleHeight: number,
  originalWidth = sampleWidth,
  originalHeight = sampleHeight,
): PhotoQualityReport {
  const issues: PhotoQualityIssue[] = [];
  const count = sampleWidth * sampleHeight;

  if (originalWidth < 240 || originalHeight < 240) {
    issues.push("small");
  }

  if (count <= 0 || rgba.length < count * 4) {
    return {
      ok: issues.length === 0,
      issues,
      meanLuminance: 0,
      laplacianVariance: 0,
      width: originalWidth,
      height: originalHeight,
    };
  }

  const gray = new Float32Array(count);
  let lumSum = 0;
  for (let i = 0; i < count; i += 1) {
    const p = i * 4;
    const r = rgba[p] ?? 0;
    const g = rgba[p + 1] ?? 0;
    const b = rgba[p + 2] ?? 0;
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = y;
    lumSum += y;
  }

  const meanLuminance = lumSum / count;
  if (meanLuminance < 42) {
    issues.push("dark");
  }

  // 3x3 discrete Laplacian variance on interior pixels
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < sampleHeight - 1; y += 1) {
    for (let x = 1; x < sampleWidth - 1; x += 1) {
      const idx = y * sampleWidth + x;
      const lap =
        gray[idx - sampleWidth]! +
        gray[idx + sampleWidth]! +
        gray[idx - 1]! +
        gray[idx + 1]! -
        4 * gray[idx]!;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount += 1;
    }
  }

  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const laplacianVariance = lapCount > 0 ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 0;

  if (lapCount > 0 && laplacianVariance < 55) {
    issues.push("blurry");
  }

  return {
    ok: issues.length === 0,
    issues,
    meanLuminance: Math.round(meanLuminance * 10) / 10,
    laplacianVariance: Math.round(laplacianVariance * 10) / 10,
    width: originalWidth,
    height: originalHeight,
  };
}

/**
 * Lightweight client-side canvas quality check (< 150ms, 0 API tokens).
 * Fails open gracefully if canvas decoding is unavailable in a given environment.
 */
export async function checkCropPhotoQuality(dataUrl: string): Promise<PhotoQualityReport> {
  if (typeof document === "undefined") {
    return {
      ok: true,
      issues: [],
      meanLuminance: 128,
      laplacianVariance: 200,
      width: 1024,
      height: 1024,
    };
  }

  try {
    const img = await loadHtmlImage(dataUrl);
    const maxSample = 160;
    const scale = Math.min(1, maxSample / Math.max(img.naturalWidth, img.naturalHeight));
    const sw = Math.max(16, Math.round(img.naturalWidth * scale));
    const sh = Math.max(16, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return {
        ok: true,
        issues: [],
        meanLuminance: 128,
        laplacianVariance: 200,
        width: img.naturalWidth,
        height: img.naturalHeight,
      };
    }

    ctx.drawImage(img, 0, 0, sw, sh);
    const pixels = ctx.getImageData(0, 0, sw, sh).data;
    return analyzeRgbaPhotoQuality(pixels, sw, sh, img.naturalWidth, img.naturalHeight);
  } catch {
    return {
      ok: true,
      issues: [],
      meanLuminance: 128,
      laplacianVariance: 200,
      width: 0,
      height: 0,
    };
  }
}
