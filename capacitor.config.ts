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
    backgroundColor: "#f9fafb",
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      launchFadeOutDuration: 220,
      backgroundColor: "#f9fafb",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: false,
      splashImmersive: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: "LIGHT",
      backgroundColor: "#f9fafb",
    },
  },
};

export default config;
