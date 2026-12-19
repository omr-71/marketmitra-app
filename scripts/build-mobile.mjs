import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "dist-mobile");
const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
const candidateStaticDirs = [
  path.join(root, ".vercel", "output", "static"),
  path.join(root, "dist", "client"),
  path.join(root, ".output", "public"),
];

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
          const hasHtml = candidateStaticDirs.some((dir) =>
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

// Strip desktop-only APK binary downloads so the bundled APK stays lean
const downloadsDir = path.join(outDir, "downloads");
if (fs.existsSync(downloadsDir)) {
  fs.rmSync(downloadsDir, { recursive: true, force: true });
}

const assetCount = fs.existsSync(path.join(outDir, "assets"))
  ? fs.readdirSync(path.join(outDir, "assets")).length
  : 0;

console.log(
  `[build:mobile] Ready -> dist-mobile/ (index.html + ${assetCount} static assets from ${path.relative(root, sourceDir)})`,
);
