const MARKET_MITRA_ANDROID_REFERRER = "android-app://app.marketmitra.android";

export function shouldShowAndroidAppDownload({
  isMobileViewport,
  hasNativeBridge,
  referrer,
  isStandalone = false,
  isWebView = false,
}: {
  isMobileViewport: boolean;
  hasNativeBridge: boolean;
  referrer: string;
  isStandalone?: boolean;
  isWebView?: boolean;
}) {
  const launchedFromMarketMitraTwa =
    referrer === MARKET_MITRA_ANDROID_REFERRER ||
    referrer.startsWith(`${MARKET_MITRA_ANDROID_REFERRER}/`);

  return (
    isMobileViewport &&
    !hasNativeBridge &&
    !launchedFromMarketMitraTwa &&
    !isStandalone &&
    !isWebView
  );
}

type UaDataBrand = { brand: string; version: string };
type UaDataNavigator = Navigator & {
  standalone?: boolean;
  userAgentData?: {
    mobile?: boolean;
    platform?: string;
    brands?: readonly UaDataBrand[];
  };
};
type CapacitorWindow = Window & {
  Capacitor?: { isNativePlatform?: () => boolean };
  MarketMitraAndroidNotifications?: object;
};

/**
 * Pure check for whether the current browser context is Android WebView.
 */
export function isAndroidWebViewUA(ua: string): boolean {
  return /;\s*wv\)|\bwv\b/i.test(ua);
}

/**
 * Pure strict gate for showing the compact APK install banner on /home:
 * ONLY mobile Android Chrome browser — never native Capacitor, WebView,
 * installed PWA/standalone, desktop, iOS, or non-Chrome Android browsers.
 */
export function shouldShowMobileChromeApkBanner(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;

  const win = window as CapacitorWindow;
  const nav = navigator as UaDataNavigator;
  const ua = nav.userAgent || "";

  // 1. Exclude native Capacitor app / Android bridge / WebView
  if (typeof win.Capacitor?.isNativePlatform === "function" && win.Capacitor.isNativePlatform()) {
    return false;
  }
  if (win.MarketMitraAndroidNotifications) return false;
  if (isAndroidWebViewUA(ua)) return false;

  // 2. Exclude installed PWA / standalone / TWA referrer
  const referrer = typeof document !== "undefined" ? document.referrer || "" : "";
  if (
    referrer === MARKET_MITRA_ANDROID_REFERRER ||
    referrer.startsWith(`${MARKET_MITRA_ANDROID_REFERRER}/`)
  ) {
    return false;
  }
  if (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    window.matchMedia?.("(display-mode: minimal-ui)").matches ||
    Boolean(nav.standalone)
  ) {
    return false;
  }

  // 3. Require Mobile Android
  const isAndroidMobile = /\bAndroid\b/i.test(ua) && /\bMobile\b/i.test(ua);
  if (!isAndroidMobile) return false;

  // 4. Require Chrome and explicitly exclude other Android browsers / WebView
  if (!/\bChrome\/\d+/i.test(ua)) return false;
  if (
    /\b(EdgA|Edg|OPR|Opera|SamsungBrowser|Firefox|FxiOS|Brave|UCBrowser|MiuiBrowser|XiaoMi)\b/i.test(
      ua,
    )
  ) {
    return false;
  }

  // 5. Cross-check navigator.userAgentData.brands when available
  const brands = nav.userAgentData?.brands;
  if (Array.isArray(brands) && brands.length > 0) {
    const hasWebViewBrand = brands.some((b) => /webview/i.test(b.brand));
    if (hasWebViewBrand) return false;
    const hasGoogleChrome = brands.some((b) => /^google chrome$/i.test(b.brand));
    if (!hasGoogleChrome) return false;
  }

  return true;
}
