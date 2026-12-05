const MARKET_MITRA_ANDROID_REFERRER = "android-app://app.marketmitra.android";

export function shouldShowAndroidAppDownload({
  isMobileViewport,
  hasNativeBridge,
  referrer,
  isStandalone = false,
}: {
  isMobileViewport: boolean;
  hasNativeBridge: boolean;
  referrer: string;
  isStandalone?: boolean;
}) {
  const launchedFromMarketMitraTwa =
    referrer === MARKET_MITRA_ANDROID_REFERRER ||
    referrer.startsWith(`${MARKET_MITRA_ANDROID_REFERRER}/`);

  return (
    isMobileViewport &&
    !hasNativeBridge &&
    !launchedFromMarketMitraTwa &&
    !isStandalone
  );
}
