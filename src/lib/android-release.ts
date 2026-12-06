import { useEffect, useState } from "react";

export type AndroidRelease = {
  available: boolean;
  versionName: string;
  versionCode: number;
  packageId: string;
  fileSize?: string;
  fileSizeBytes?: number;
  buildType?: "release" | "debug";
  builtAt?: string;
  buildId?: string;
  download: string;
};

export function getCacheBustedDownloadUrl(release: AndroidRelease): string {
  const baseUrl = release.download || "/downloads/marketmitra-android.apk";
  if (/[?&]v=/.test(baseUrl)) {
    return baseUrl;
  }
  const token = encodeURIComponent(
    release.buildId ? `${release.versionName}-${release.buildId}` : `${release.versionName}-${release.versionCode}`,
  );
  const separator = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${separator}v=${token}`;
}

export function useAndroidRelease() {
  const [release, setRelease] = useState<AndroidRelease | null>(null);

  useEffect(() => {
    let active = true;

    void fetch(`/android-release.json?t=${Date.now()}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        const value: unknown = await response.json();
        if (!value || typeof value !== "object") return null;

        const candidate = value as Partial<AndroidRelease>;
        if (
          candidate.available !== true ||
          typeof candidate.versionName !== "string" ||
          typeof candidate.versionCode !== "number" ||
          typeof candidate.download !== "string"
        ) {
          return null;
        }
        return candidate as AndroidRelease;
      })
      .then((value) => {
        if (active) setRelease(value);
      })
      .catch(() => {
        if (active) setRelease(null);
      });

    return () => {
      active = false;
    };
  }, []);

  return release;
}
