package app.marketmitra.android;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.google.firebase.messaging.FirebaseMessaging;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "MarketMitraFCM";
    private static final String PREFS_NAME = "market_mitra_native";
    private static final String PREF_FCM_TOKEN = "fcm_token";
    private static final int LIGHT_BG = Color.parseColor("#FFFFFF");
    private static final int DARK_BG = Color.parseColor("#0A0A0A");

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile String cachedFcmToken = "";
    private volatile String lastFcmError = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Create all 11 MarketMitra notification channels upfront (signature, soft, silent)
        // mirroring legacy NotificationChannels.kt so background pushes always have a valid channel.
        createAllNotificationChannels();

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        cachedFcmToken = prefs.getString(PREF_FCM_TOKEN, "");

        Window window = getWindow();
        // Always receive raw systemBars + displayCutout insets directly on android.R.id.content
        // so Samsung One UI / Android 15/16 edge-to-edge can NEVER push headers under the status bar.
        WindowCompat.setDecorFitsSystemWindows(window, false);

        boolean isNight =
            (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES;
        applySystemSurfaceTheme(isNight);

        View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                return new WindowInsetsCompat.Builder(windowInsets)
                    .setInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
                        Insets.NONE
                    )
                    .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                    .build();
            });
            ViewCompat.requestApplyInsets(content);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new SystemSurfaceBridge(), "MarketMitraSystemSurface");
            getBridge().getWebView().addJavascriptInterface(new NativeFcmBridge(), "MarketMitraNativeFcm");
        }

        // Fetch FCM token natively right at boot (matching legacy LauncherActivity.kt) so it's always ready.
        mainHandler.post(() -> fetchNativeFcmToken(0));
    }

    private void createAllNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = ContextCompat.getSystemService(this, NotificationManager.class);
        if (manager == null) return;

        String[] categories = new String[] { "general", "market", "weather", "schemes", "updates" };
        String[] variants = new String[] { "signature", "soft" };

        for (String variant : variants) {
            Uri soundUri = Uri.parse(
                "android.resource://" + getPackageName() + "/raw/" +
                ("soft".equals(variant) ? "market_mitra_soft" : "market_mitra_signature")
            );
            AudioAttributes audioAttrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                .build();

            for (String cat : categories) {
                String id = "market_mitra_" + cat + "_" + variant + "_v3";
                NotificationChannel channel = new NotificationChannel(
                    id,
                    channelDisplayName(cat),
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription(channelDescription(cat));
                channel.enableLights(true);
                channel.setLightColor(0xFF0B5D3A);
                channel.enableVibration(true);
                channel.setSound(soundUri, audioAttrs);
                manager.createNotificationChannel(channel);
            }
        }

        NotificationChannel silent = new NotificationChannel(
            "market_mitra_silent_v3",
            "Silent notifications",
            NotificationManager.IMPORTANCE_LOW
        );
        silent.setDescription("Notifications without sound");
        silent.enableLights(true);
        silent.setLightColor(0xFF0B5D3A);
        silent.enableVibration(false);
        silent.setSound(null, null);
        manager.createNotificationChannel(silent);
    }

    private String channelDisplayName(String cat) {
        switch (cat) {
            case "market":
                return "Market updates";
            case "weather":
                return "Weather alerts";
            case "schemes":
                return "Government schemes";
            case "updates":
                return "Market Mitra updates";
            default:
                return "General notifications";
        }
    }

    private String channelDescription(String cat) {
        switch (cat) {
            case "market":
                return "Crop prices and verified market movement";
            case "weather":
                return "Relevant weather and severe weather alerts";
            case "schemes":
                return "Verified schemes and deadline reminders";
            case "updates":
                return "Account security and application announcements";
            default:
                return "Other Market Mitra notifications";
        }
    }

    private void fetchNativeFcmToken(int retryCount) {
        try {
            FirebaseMessaging.getInstance().getToken()
                .addOnSuccessListener(token -> {
                    if (token == null || token.trim().isEmpty()) return;
                    String clean = token.trim();
                    cachedFcmToken = clean;
                    lastFcmError = "";
                    getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                        .edit()
                        .putString(PREF_FCM_TOKEN, clean)
                        .apply();
                    dispatchTokenToWebView(clean);
                })
                .addOnFailureListener(error -> {
                    String msg = error.getClass().getSimpleName() + ": " +
                        (error.getMessage() != null ? error.getMessage() : "unknown");
                    lastFcmError = msg;
                    Log.w(TAG, "Native FCM token fetch failed (attempt=" + (retryCount + 1) + "): " + msg);
                    if (retryCount < 2) {
                        mainHandler.postDelayed(() -> fetchNativeFcmToken(retryCount + 1), 3000L * (retryCount + 1));
                    }
                });
        } catch (Throwable err) {
            lastFcmError = err.getClass().getSimpleName() + ": " +
                (err.getMessage() != null ? err.getMessage() : "firebase_init_error");
            Log.e(TAG, "FirebaseMessaging.getInstance() threw: " + lastFcmError);
        }
    }

    private void dispatchTokenToWebView(String token) {
        String escaped = token
            .replace("\\", "\\\\")
            .replace("\"", "\\\"")
            .replace("\n", "")
            .replace("\r", "");
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('marketmitra:fcm-token',{detail:{token:\"" + escaped + "\"}}));",
                    null
                );
            }
        });
    }

    private void applySystemSurfaceTheme(boolean isDark) {
        int bgColor = isDark ? DARK_BG : LIGHT_BG;
        Window window = getWindow();
        View decorView = window.getDecorView();
        decorView.setBackgroundColor(bgColor);

        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(bgColor);
        }

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isDark);
            controller.setAppearanceLightNavigationBars(!isDark);
        }
    }

    private void openNativeAppSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", getPackageName(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Throwable err) {
            Log.w(TAG, "Unable to open Android App Info settings: " + err.getMessage());
        }
    }

    private void openExternalAuthUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String scheme = uri.getScheme();
            if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return;
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Throwable err) {
            Log.w(TAG, "Unable to open external OAuth URL: " + err.getMessage());
        }
    }

    private final class SystemSurfaceBridge {
        @JavascriptInterface
        public void setTheme(boolean isDark) {
            runOnUiThread(() -> applySystemSurfaceTheme(isDark));
        }

        @JavascriptInterface
        public void openAppSettings() {
            runOnUiThread(() -> openNativeAppSettings());
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            runOnUiThread(() -> openExternalAuthUrl(url));
        }
    }

    private final class NativeFcmBridge {
        @JavascriptInterface
        public String getToken() {
            if (cachedFcmToken != null && !cachedFcmToken.isEmpty()) {
                return cachedFcmToken;
            }
            return getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(PREF_FCM_TOKEN, "");
        }

        @JavascriptInterface
        public String getLastError() {
            return lastFcmError != null ? lastFcmError : "";
        }

        @JavascriptInterface
        public void refreshToken() {
            runOnUiThread(() -> fetchNativeFcmToken(0));
        }
    }
}
