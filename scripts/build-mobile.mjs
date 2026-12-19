import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const root = process.cwd();
const outDir = path.join(root, "dist-mobile");
const otaDir = path.join(root, "public", "ota");
const downloadsDirPublic = path.join(root, "public", "downloads");
const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
const candidateStaticDirs = [
  path.join(root, ".vercel", "output", "static"),
  path.join(root, "dist", "client"),
  path.join(root, ".output", "public"),
];

// Ensure public/downloads exists so MarketMitra.apk can be dropped in cleanly
fs.mkdirSync(downloadsDirPublic, { recursive: true });

// Clear any stale index.html so we only accept freshly generated SPA output
for (const dir of candidateStaticDirs) {
  const staleIndex = path.join(dir, "index.html");
  if (fs.existsSync(staleIndex)) {
    fs.rmSync(staleIndex, { force: true });
  }
}

console.log("[build:mobile] Building local SPA bundle for Capacitor Android...");

async function runViteMobileBuild() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [viteBin, "build"], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        MOBILE_BUILD: "true",
      },
    });

    let prerenderDone = false;
    let forceCloseTimer = null;

    const checkPrerenderComplete = (chunk) => {
      const text = chunk.toString();
      if (!prerenderDone && text.includes("[prerender] Prerendered")) {
        prerenderDone = true;
        // Nitro's prerender server can leave a keep-alive handle open after writing index.html;
        // give Vite 1.5s to exit cleanly, then close the lingering handle once index.html is on disk.
        forceCloseTimer = setTimeout(() => {
          const hasHtml = candidateStaticDirs.some(
            (dir) =>
              fs.existsSync(path.join(dir, "index.html")) ||
              fs.existsSync(path.join(dir, "_shell.html")),
          );
          if (hasHtml) {
            child.kill();
            resolve(0);
          }
        }, 1500);
      }
    };

    child.stdout.on("data", (chunk) => {
      process.stdout.write(chunk);
      checkPrerenderComplete(chunk);
    });

    child.stderr.on("data", (chunk) => {
      process.stderr.write(chunk);
      checkPrerenderComplete(chunk);
    });

    child.on("error", (err) => {
      if (forceCloseTimer) clearTimeout(forceCloseTimer);
      reject(err);
    });

    child.on("close", (code) => {
      if (forceCloseTimer) clearTimeout(forceCloseTimer);
      if (code === 0 || prerenderDone) {
        resolve(0);
      } else {
        reject(new Error(`vite build exited with code ${code}`));
      }
    });
  });
}

// Pure-Node zero-dependency ZIP writer (cross-platform: Windows, macOS, Linux)
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let j = 0; j < 8; j += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(baseDir, currentDir = baseDir, list = []) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(baseDir, fullPath, list);
    } else if (entry.isFile()) {
      const relPath = path.relative(baseDir, fullPath).split(path.sep).join("/");
      list.push({ fullPath, relPath });
    }
  }
  return list;
}

function createZipBuffer(sourceDirectory) {
  const files = collectFiles(sourceDirectory);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const raw = fs.readFileSync(file.fullPath);
    const compressed = zlib.deflateRawSync(raw, { level: 6 });
    const nameBuf = Buffer.from(file.relPath, "utf8");
    const checksum = crc32(raw);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    localParts.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0, 8); // flags
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12); // mod time
    centralHeader.writeUInt16LE(0, 14); // mod date
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0); // end of central dir signature
  endRecord.writeUInt16LE(0, 4); // disk number
  endRecord.writeUInt16LE(0, 6); // start disk
  endRecord.writeUInt16LE(files.length, 8);
  endRecord.writeUInt16LE(files.length, 10);
  endRecord.writeUInt32LE(centralDirSize, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, ...centralParts, endRecord]);
}

function buildOtaVersionTag() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getUTCFullYear()}.${pad(now.getUTCMonth() + 1)}.${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
}

await runViteMobileBuild();

const sourceDir = candidateStaticDirs.find(
  (dir) =>
    fs.existsSync(path.join(dir, "index.html")) ||
    fs.existsSync(path.join(dir, "_shell.html")),
);

if (!sourceDir) {
  console.error(
    "[build:mobile] Could not find generated SPA output in:",
    candidateStaticDirs,
  );
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.cpSync(sourceDir, outDir, { recursive: true });

const indexHtmlPath = path.join(outDir, "index.html");
const shellHtmlPath = path.join(outDir, "_shell.html");
if (!fs.existsSync(indexHtmlPath) && fs.existsSync(shellHtmlPath)) {
  fs.copyFileSync(shellHtmlPath, indexHtmlPath);
}

if (!fs.existsSync(indexHtmlPath)) {
  console.error(`[build:mobile] Expected SPA entry HTML at ${indexHtmlPath}.`);
  process.exit(1);
}

// Replace viewport-fit=cover with viewport-fit=contain in the native Android bundle
// so Capacitor's SystemBars plugin ALWAYS insets the WebView cleanly below the
// Android status bar / camera cutout on Android 15/16+ (Chromium >= 140).
const rawHtml = fs.readFileSync(indexHtmlPath, "utf8");
const patchedHtml = rawHtml.replace(/viewport-fit\s*=\s*cover/gi, "viewport-fit=contain");
if (patchedHtml !== rawHtml) {
  fs.writeFileSync(indexHtmlPath, patchedHtml, "utf8");
}

// Strip desktop-only APK downloads & prior OTA folder so bundle.zip never includes itself or APKs
for (const stripDir of ["downloads", "ota"]) {
  const fullStrip = path.join(outDir, stripDir);
  if (fs.existsSync(fullStrip)) {
    fs.rmSync(fullStrip, { recursive: true, force: true });
  }
}

// Package self-hosted OTA bundle into public/ota/bundle.zip + public/ota/version.json
fs.mkdirSync(otaDir, { recursive: true });
const zipBuffer = createZipBuffer(outDir);
const bundleZipPath = path.join(otaDir, "bundle.zip");
fs.writeFileSync(bundleZipPath, zipBuffer);

// @capgo/capacitor-updater v9 mandates a 64-char SHA-256 hex checksum for every zip download.
const checksum = crypto.createHash("sha256").update(zipBuffer).digest("hex");
const version = buildOtaVersionTag();
const versionJson = {
  version,
  url: `https://www.marketmitra.app/ota/bundle.zip?v=${encodeURIComponent(version)}`,
  checksum,
};
fs.writeFileSync(
  path.join(otaDir, "version.json"),
  `${JSON.stringify(versionJson, null, 2)}\n`,
  "utf8",
);

const assetCount = fs.existsSync(path.join(outDir, "assets"))
  ? fs.readdirSync(path.join(outDir, "assets")).length
  : 0;
const zipMb = (zipBuffer.length / (1024 * 1024)).toFixed(2);

console.log(
  `[build:mobile] Ready -> dist-mobile/ (index.html + ${assetCount} assets) & public/ota/bundle.zip (${zipMb} MB, v${version}, sha256:${checksum.slice(0, 12)}...)`,
);
