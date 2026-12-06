import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = resolve(__dirname, "..", "..");
const androidProjectDir = join(repoRoot, "android", "project");
const appGradlePath = join(androidProjectDir, "app", "build.gradle");
const publicDir = join(repoRoot, "public");
const publicDownloadsDir = join(publicDir, "downloads");
const publicApkPath = join(publicDownloadsDir, "marketmitra-android.apk");
const publicReleaseJsonPath = join(publicDir, "android-release.json");

function detectAndroidSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "Android", "Sdk") : null,
    join(homedir(), "AppData", "Local", "Android", "Sdk"),
    join(homedir(), "Library", "Android", "sdk"),
    join(homedir(), "Android", "Sdk"),
    join(homedir(), ".bubblewrap", "android_sdk"),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function readGradleMetadata() {
  const gradleText = readFileSync(appGradlePath, "utf8");
  const packageMatch = gradleText.match(/applicationId\s+["']([^"']+)["']/);
  const versionNameMatch = gradleText.match(/versionName\s+["']([^"']+)["']/);
  const versionCodeMatch = gradleText.match(/versionCode\s+(\d+)/);

  const packageId = packageMatch?.[1] ?? "app.marketmitra.android";
  const versionName = versionNameMatch?.[1] ?? "2.0.2";
  const versionCode = versionCodeMatch ? Number.parseInt(versionCodeMatch[1], 10) : 4;

  return { packageId, versionName, versionCode };
}

function hasReleaseSigningEnv() {
  const keystore = process.env.MARKETMITRA_ANDROID_KEYSTORE;
  const keyAlias = process.env.MARKETMITRA_ANDROID_KEY_ALIAS;
  const storePassword = process.env.MARKETMITRA_ANDROID_KEYSTORE_PASSWORD;
  const keyPassword = process.env.MARKETMITRA_ANDROID_KEY_PASSWORD;

  return Boolean(
    keystore &&
      keyAlias &&
      storePassword &&
      keyPassword &&
      existsSync(resolve(keystore)),
  );
}

function formatBuildId(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join("");
}

function main() {
  if (!existsSync(appGradlePath)) {
    console.error(`Android project not found at ${androidProjectDir}`);
    process.exit(1);
  }

  const forceDebug = process.argv.includes("--debug");
  const useClean = process.argv.includes("--clean");
  const useRelease = !forceDebug && hasReleaseSigningEnv();
  const buildType = useRelease ? "release" : "debug";
  const gradleTask = useRelease ? "assembleRelease" : "assembleDebug";

  const androidSdk = detectAndroidSdk();
  if (!androidSdk) {
    console.error(
      "Android SDK not found. Set ANDROID_HOME or ANDROID_SDK_ROOT to your Android SDK directory.",
    );
    process.exit(1);
  }

  const isWindows = process.platform === "win32";
  const gradleWrapper = join(androidProjectDir, isWindows ? "gradlew.bat" : "gradlew");
  if (!existsSync(gradleWrapper)) {
    console.error(`Gradle wrapper not found at ${gradleWrapper}`);
    process.exit(1);
  }

  const gradleArgs = useClean ? ["clean", gradleTask] : [gradleTask];
  console.log(
    `[android:release] Building ${buildType} APK via Gradle (${gradleArgs.join(" ")})...`,
  );
  if (!useRelease) {
    console.log(
      "[android:release] Release signing env vars (MARKETMITRA_ANDROID_KEYSTORE*) not set; using assembleDebug fallback.",
    );
  }

  const spawnCmd = isWindows ? process.env.ComSpec || "cmd.exe" : gradleWrapper;
  const spawnArgs = isWindows ? ["/d", "/s", "/c", gradleWrapper, ...gradleArgs] : gradleArgs;

  const result = spawnSync(spawnCmd, spawnArgs, {
    cwd: androidProjectDir,
    stdio: "inherit",
    shell: false,
    env: {
      ...process.env,
      ANDROID_HOME: androidSdk,
      ANDROID_SDK_ROOT: androidSdk,
    },
  });

  if (result.error) {
    console.error(`[android:release] Failed to launch Gradle: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`[android:release] Gradle exited with code ${result.status ?? 1}.`);
    process.exit(result.status ?? 1);
  }

  const apkOutputPath = useRelease
    ? join(androidProjectDir, "app", "build", "outputs", "apk", "release", "app-release.apk")
    : join(androidProjectDir, "app", "build", "outputs", "apk", "debug", "app-debug.apk");

  if (!existsSync(apkOutputPath)) {
    console.error(`[android:release] Expected APK not found at ${apkOutputPath}`);
    process.exit(1);
  }

  mkdirSync(publicDownloadsDir, { recursive: true });
  copyFileSync(apkOutputPath, publicApkPath);

  const apkStats = statSync(publicApkPath);
  const fileSizeBytes = apkStats.size;
  const fileSize = `${(fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`;
  const { packageId, versionName, versionCode } = readGradleMetadata();
  const now = new Date();
  const builtAt = now.toISOString();
  const buildId = formatBuildId(now);
  const cacheVersion = `${versionName}-${buildId}`;

  const releaseManifest = {
    available: true,
    versionName,
    versionCode,
    packageId,
    fileSize,
    fileSizeBytes,
    buildType,
    builtAt,
    buildId,
    download: `/downloads/marketmitra-android.apk?v=${cacheVersion}`,
  };

  writeFileSync(publicReleaseJsonPath, `${JSON.stringify(releaseManifest, null, 2)}\n`, "utf8");

  console.log("[android:release] Published APK & metadata:");
  console.log(`  APK:      ${publicApkPath} (${fileSize}, ${fileSizeBytes} bytes)`);
  console.log(`  Manifest: ${publicReleaseJsonPath}`);
  console.log(`  Version:  ${versionName} (code ${versionCode}, ${buildType})`);
  console.log(`  URL:      ${releaseManifest.download}`);
}

main();
