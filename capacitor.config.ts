import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.marketmitra.android",
  appName: "MarketMitra",
  webDir: "dist-mobile",
  server: {
    androidScheme: "https",
  },
  android: {
    // Kept separate from the legacy `android/` TWA scripts folder so `npx cap add android`
    // succeeds cleanly without colliding with existing files.
    path: "capacitor-android",
    backgroundColor: "#ffffff",
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      launchFadeOutDuration: 220,
      backgroundColor: "#ffffff",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: false,
      splashImmersive: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: "LIGHT",
      backgroundColor: "#ffffff",
    },
    SystemBars: {
      insetsHandling: "native",
      initialViewportFitValueHint: "contain",
      style: "LIGHT",
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
    CapacitorUpdater: {
      // 100% free self-hosted manual OTA mode — checks https://www.marketmitra.app/ota/version.json
      autoUpdate: false,
    },
  },
};

export default config;
